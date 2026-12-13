import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from './worker.mjs';

const origin = 'https://lite.example';
const schema = readFileSync(new URL('./d1.sql', import.meta.url), 'utf8');

function makeEnv() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schema);
  sqlite.exec(readFileSync(new URL('./onboarding.sql', import.meta.url), 'utf8'));
  const statements = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      function wrap(values = []) {
        return {
          bind: (...params) => wrap(params),
          first: async column => {
            const result = statement.get(...values);
            return (column ? result?.[column] : result) ?? null;
          },
          all: async () => ({ results: statement.all(...values) }),
          run: async () => ({ meta: { changes: statement.run(...values).changes } }),
        };
      }
      return wrap();
    },
    async batch(queries) {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const query of queries) results.push(await query.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const bucket = new Map();
  return {
    sqlite,
    MEDIA: {
      head: async id => bucket.get(id),
      get: async (id, options) => {
        const object = bucket.get(id);
        if (!object) return null;
        const range = options?.range;
        return { body: range ? object.body.slice(range.offset, range.offset + range.length) : object.body };
      },
      put: async (id, body, { httpMetadata }) => bucket.set(id, { body, httpMetadata, size: body.byteLength }),
      delete: async id => bucket.delete(id),
    },
    DB: statements,
    PUBLIC_ORIGIN: origin,
    LITE_DATA_KEY: Buffer.alloc(32, 5).toString('base64'),
    META_IG_APP_ID: 'test-app',
    META_IG_APP_SECRET: 'test-secret',
    LITE_PILOT_USERNAME: 'test_account',
  };
}

test('authorized pilot can schedule once and an uncertain send is never repeated', async t => {
  const env = makeEnv();
  t.after(() => env.sqlite.close());
  let sends = 0;
  let fetchedMedia;
  const client = (path, init) => worker.fetch(new Request(origin + path, init), env);
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target);
    if (url.hostname === 'api.instagram.com') return Response.json({ data: [{ access_token: 'short', user_id: '123' }] });
    if (url.pathname === '/access_token') return Response.json({ access_token: 'long', expires_in: 86400 });
    if (url.pathname.endsWith('/me')) return Response.json({ user_id: '123', username: 'test_account' });
    if (url.pathname.endsWith('/media')) {
      fetchedMedia = options.body.get('image_url');
      return Response.json({ id: '456' });
    }
    if (url.pathname.endsWith('/456')) return Response.json({ status_code: 'FINISHED' });
    if (url.pathname.endsWith('/media_publish')) {
      sends++;
      throw new Error('Connection dropped');
    }
    throw new Error('Unexpected provider request');
  });

  const start = await client('/api/instagram/login');
  assert.equal(start.status, 303);
  const login = new URL(start.headers.get('Location'));
  assert.equal(login.searchParams.get('redirect_uri'), origin + '/api/instagram/callback');
  const state = login.searchParams.get('state');
  const authCookie = start.headers.getSetCookie()[0].split(';')[0];
  const invalid = await client('/api/instagram/callback?code=code&state=wrong', { headers: { Cookie: authCookie } });
  assert.equal(invalid.headers.get('Location'), '/?instagram=sessao');
  const accepted = await client('/api/instagram/callback?code=code&state=' + state, { headers: { Cookie: authCookie } });
  const sessionCookie = accepted.headers.getSetCookie().find(value => value.startsWith('__Host-lite-session=')).split(';')[0];
  const headers = { Cookie: sessionCookie, Origin: origin };
  const session = await client('/api/session', { headers });
  assert.equal((await session.json()).connected, true);

  const postId = crypto.randomUUID();
  function form() {
    const data = new FormData();
    data.set('id', postId);
    data.set('caption', 'Foto de teste');
    data.set('scheduled_at', String(Math.floor(Date.now() / 1000) + 60));
    data.set('media', new Blob([Uint8Array.of(255, 216, 255, 4, 5)], { type: 'image/jpeg' }), 'test.jpg');
    return data;
  }
  assert.equal((await client('/api/posts', { method: 'POST', headers: { ...headers, Origin: 'https://other.example' }, body: form() })).status, 403);
  assert.equal((await client('/api/posts', { method: 'POST', headers, body: form() })).status, 201);
  assert.equal((await client('/api/posts', { method: 'POST', headers, body: form() })).status, 200);

  const changed = await client('/api/posts/' + postId, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ caption: 'Legenda revisada', scheduled_at: Math.floor(Date.now() / 1000) + 120 }),
  });
  assert.equal(changed.status, 200);

  env.sqlite.exec('UPDATE lite_posts SET scheduled_at=unixepoch()-1');
  await worker.scheduled({}, env);
  assert.equal(sends, 0);
  const download = await worker.fetch(new Request(fetchedMedia, { headers: { Range: 'bytes=1-2' } }), env);
  assert.equal(download.status, 206);
  assert.equal(download.headers.get('Content-Range'), 'bytes 1-2/5');
  assert.equal((await worker.fetch(new Request(fetchedMedia.split('?')[0]), env)).status, 404);

  env.sqlite.exec('UPDATE lite_posts SET retry_at=unixepoch()-1');
  await worker.scheduled({}, env);
  await worker.scheduled({}, env);
  assert.equal(sends, 1);
  const result = await client('/api/posts', { headers });
  const [post] = await result.json();
  assert.equal(post.status, 'uncertain');
  assert.equal(post.caption, 'Legenda revisada');
  assert.equal(env.sqlite.prepare('SELECT count(*) AS n FROM lite_posts').get().n, 1);
});

test('Unified Login uses the authorized Instagram asset and publishes on the Meta Graph host', async t => {
  const env = makeEnv();
  Object.assign(env, { META_APP_ID: '100', META_APP_SECRET: 'meta-secret', META_CONFIG_ID: '200' });
  t.after(() => env.sqlite.close());
  let publishingAllowed = false;
  let sends = 0;
  const expires = Math.floor(Date.now() / 1000) + 86400;
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target);
    assert.equal(url.hostname, 'graph.facebook.com');
    if (url.pathname.endsWith('/oauth/access_token')) {
      assert.equal(url.searchParams.get('redirect_uri'), origin + '/api/instagram/callback');
      return Response.json({ access_token: 'unified-test-token' });
    }
    if (url.pathname.endsWith('/debug_token')) {
      assert.equal(options.headers.Authorization, 'Bearer 100|meta-secret');
      const scopes = ['instagram_basic'];
      if (publishingAllowed) scopes.push('instagram_content_publish');
      return Response.json({ data: { is_valid: true, app_id: '100', expires_at: expires, scopes } });
    }
    if (url.pathname.endsWith('/me')) return Response.json({ client_business_id: '300' });
    if (url.pathname.endsWith('/assigned_instagram_accounts')) {
      return Response.json({ data: [{ id: '400', username: 'another_account' }, { id: '500', username: 'test_account' }] });
    }
    if (url.pathname.endsWith('/500/media')) return Response.json({ id: '600' });
    if (url.pathname.endsWith('/600')) return Response.json({ status_code: 'FINISHED' });
    if (url.pathname.endsWith('/500/media_publish')) {
      assert.equal(options.body.get('creation_id'), '600');
      sends++;
      return Response.json({ id: '700' });
    }
    throw new Error('Unexpected provider request');
  });
  async function login() {
    const start = await worker.fetch(new Request(origin + '/api/instagram/login'), env);
    const location = new URL(start.headers.get('Location'));
    assert.equal(location.hostname, 'www.facebook.com');
    assert.equal(location.searchParams.get('config_id'), '200');
    const cookie = start.headers.getSetCookie()[0].split(';')[0];
    const callback = origin + '/api/instagram/callback?code=code&state=' + location.searchParams.get('state');
    return worker.fetch(new Request(callback, { headers: { Cookie: cookie } }), env);
  }
  assert.equal((await login()).headers.get('Location'), '/?instagram=meta-permissoes');
  publishingAllowed = true;
  const result = await login();
  assert.equal(result.headers.get('Location'), '/');
  const account = env.sqlite.prepare('SELECT * FROM lite_accounts').get();
  assert.equal(account.external_id, '500');
  assert.equal(account.expires_at, expires);
  assert.equal(account.encrypted_token.includes('unified-test-token'), false);

  const media = crypto.randomUUID();
  env.sqlite.prepare("INSERT INTO lite_media VALUES (?,?,?,'image/jpeg',6)").run(media, account.user_id, media);
  env.sqlite.prepare(`INSERT INTO lite_posts(id,user_id,account_id,media_id,scheduled_at,status)
    VALUES (?,?,?,?,unixepoch()-1,'scheduled')`).run(crypto.randomUUID(), account.user_id, account.id, media);
  await worker.scheduled({}, env);
  env.sqlite.exec('UPDATE lite_posts SET retry_at=unixepoch()-1');
  await worker.scheduled({}, env);
  await worker.scheduled({}, env);
  assert.equal(sends, 1);
  const post = env.sqlite.prepare('SELECT status,provider_media_id FROM lite_posts').get();
  assert.equal(post.status, 'published');
  assert.equal(post.provider_media_id, '700');
});

test('failed code exchange checks the app credential without exposing provider data', async t => {
  const env = makeEnv();
  Object.assign(env, { META_APP_ID: '100', META_APP_SECRET: '  meta-secret  ', META_CONFIG_ID: '200' });
  t.after(() => env.sqlite.close());
  let validSecret = false;
  t.mock.method(globalThis, 'fetch', async target => {
    const url = new URL(target);
    assert.equal(url.hostname, 'graph.facebook.com');
    assert.equal(url.searchParams.get('client_secret'), 'meta-secret');
    if (url.searchParams.has('code')) {
      return Response.json({ error: { code: 100, message: 'Invalid verification code format' } }, { status: 400 });
    }
    assert.equal(url.searchParams.get('grant_type'), 'client_credentials');
    return validSecret ? Response.json({ access_token: 'private-app-token' }) :
      Response.json({ error: { code: 1, message: 'Error validating client secret' } }, { status: 400 });
  });
  for (const [secretAccepted, reason] of [[false, 'meta-credencial'], [true, 'meta-codigo-rejeitado']]) {
    validSecret = secretAccepted;
    const start = await worker.fetch(new Request(origin + '/api/instagram/login'), env);
    const state = new URL(start.headers.get('Location')).searchParams.get('state');
    const cookie = start.headers.getSetCookie()[0].split(';')[0];
    const request = new Request(origin + '/api/instagram/callback?code=invalid&state=' + state, { headers: { Cookie: cookie } });
    const result = await worker.fetch(request, env);
    assert.equal(result.headers.get('Location'), '/?instagram=' + reason);
    assert.equal(result.headers.getSetCookie().some(value => value.includes('private-app-token')), false);
  }
});

test('self-service connects new profiles and isolates scheduled posts per Instagram account', async t => {
  const env = makeEnv();
  delete env.LITE_PILOT_USERNAME;
  Object.assign(env, { META_APP_ID: '100', META_APP_SECRET: 'meta-secret', META_CONFIG_ID: '200', LITE_SELF_SERVICE: 'true' });
  t.after(() => env.sqlite.close());
  const expiry = Math.floor(Date.now() / 1000) + 86400;
  const profile = (id, username) => ({ id, username });
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target);
    if (url.pathname.endsWith('/oauth/access_token')) return Response.json({ access_token: url.searchParams.get('code') });
    if (url.pathname.endsWith('/debug_token')) {
      return Response.json({ data: { app_id: '100', is_valid: true, expires_at: expiry,
        scopes: ['instagram_basic', 'instagram_content_publish'] } });
    }
    if (url.pathname.endsWith('/me')) return Response.json({ client_business_id: '300' });
    assert.ok(url.pathname.endsWith('/assigned_instagram_accounts'));
    const accounts = options.headers.Authorization === 'Bearer first-authorization' ?
      [profile('401', 'first_shop')] : [profile('502', 'second_shop'), profile('503', 'third_shop')];
    return Response.json({ data: accounts });
  });
  const client = (path, init) => worker.fetch(new Request(origin + path, init), env);
  const value = (response, name) => response.headers.getSetCookie()
    .find(cookie => cookie.startsWith(name + '='))?.split(';')[0];
  async function connect(code) {
    const start = await client('/api/instagram/login');
    const state = new URL(start.headers.get('Location')).searchParams.get('state');
    const headers = { Cookie: value(start, '__Host-lite-oauth') };
    return client('/api/instagram/callback?code=' + code + '&state=' + state, { headers });
  }
  const first = await connect('first-authorization');
  const firstCookie = value(first, '__Host-lite-session');
  const second = await connect('second-authorization');
  const pending = value(second, '__Host-lite-selection');
  assert.ok(pending);
  assert.equal((await (await client('/api/instagram/selection')).json()).length, 0);
  const selection = await (await client('/api/instagram/selection', { headers: { Cookie: pending } })).json();
  assert.deepEqual(selection, [{ externalId: '502', username: 'second_shop' }, { externalId: '503', username: 'third_shop' }]);

  const select = id => client('/api/instagram/selection', {
    method: 'POST',
    headers: { Cookie: pending, Origin: origin },
    body: new URLSearchParams({ account: id }),
  });
  const confirmed = await select('502');
  const secondCookie = value(confirmed, '__Host-lite-session');
  assert.ok(secondCookie);
  assert.equal((await select('503')).headers.get('Location'), '/?instagram=selecao-expirada');

  const session = async cookie => (await client('/api/session', { headers: { Cookie: cookie } })).json();
  assert.equal((await session(firstCookie)).username, 'first_shop');
  assert.equal((await session(secondCookie)).username, 'second_shop');

  const media = crypto.randomUUID();
  const post = crypto.randomUUID();
  const form = new FormData();
  form.set('id', post);
  form.set('caption', 'Agendamento da primeira conta');
  form.set('scheduled_at', String(Math.floor(Date.now() / 1000) + 120));
  form.set('media', new Blob([Uint8Array.of(255, 216, 255, 4, 5)], { type: 'image/jpeg' }), media + '.jpg');
  const created = await client('/api/posts', { method: 'POST', headers: { Origin: origin, Cookie: firstCookie }, body: form });
  assert.equal(created.status, 201);
  assert.deepEqual(await (await client('/api/posts', { headers: { Cookie: secondCookie } })).json(), []);
  const rejected = await client('/api/posts/' + post + '/cancel', {
    method: 'POST', headers: { Origin: origin, Cookie: secondCookie },
  });
  assert.equal(rejected.status, 409);
  assert.equal(env.sqlite.prepare('SELECT status FROM lite_posts WHERE id=?').get(post).status, 'scheduled');
});
