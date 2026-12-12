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
  assert.equal(invalid.headers.get('Location'), '/?instagram=falha');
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
