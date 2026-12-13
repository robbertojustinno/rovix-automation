import { createHash, createHmac } from 'node:crypto';
import { authorizationUrl, createState, decryptToken, encryptToken, exchangeCode, verifyState } from './oauth.mjs';

const sessionTime = 7 * 86400;
const sessionCookie = '__Host-lite-session';
const stateCookie = '__Host-lite-oauth';
const pendingCookie = '__Host-lite-selection';
const pendingTime = 600;

export const epoch = () => Math.floor(Date.now() / 1000);
const instagramBase = 'https://graph.instagram.com/v27.0';
const facebookBase = 'https://graph.facebook.com/v27.0';
const unifiedPrefix = 'unified:';

function usesUnifiedLogin(env) {
  return Boolean(env.META_APP_ID && env.META_APP_SECRET && env.META_CONFIG_ID);
}

function usesInstagramLogin(env) {
  return Boolean(env.META_IG_APP_ID && env.META_IG_APP_SECRET);
}

export function selfServiceEnabled(env) {
  return env.LITE_SELF_SERVICE === 'true' && usesUnifiedLogin(env);
}

export function isConfigured(env) {
  return Boolean(env.LITE_DATA_KEY && (selfServiceEnabled(env) ||
    (env.LITE_PILOT_USERNAME && (usesUnifiedLogin(env) || usesInstagramLogin(env)))));
}

function callbackUrl(env) {
  return new URL('/api/instagram/callback', env.PUBLIC_ORIGIN).href;
}

function digest(token) {
  return createHash('sha256').update(token).digest('hex');
}

function cookieValue(request, name) {
  return (request.headers.get('Cookie') ?? '').split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(name + '='))?.slice(name.length + 1) ?? '';
}

function cookie(name, token, ttl) {
  return `${name}=${token}; Path=/; Max-Age=${ttl}; Secure; HttpOnly; SameSite=Lax`;
}

function redirect(url, cookies) {
  const headers = new Headers({ Location: url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 303, headers });
}

export function startInstagram(env) {
  const state = createState();
  if (!usesUnifiedLogin(env)) {
    const location = authorizationUrl({ clientId: env.META_IG_APP_ID, redirectUri: callbackUrl(env), state });
    return redirect(location, [cookie(stateCookie, state, 600)]);
  }
  const location = new URL('https://www.facebook.com/dialog/oauth');
  location.search = new URLSearchParams({
    client_id: env.META_APP_ID,
    config_id: env.META_CONFIG_ID,
    redirect_uri: callbackUrl(env),
    response_type: 'code',
    prompt: 'login',
    state,
  });
  return redirect(location.href, [cookie(stateCookie, state, 600)]);
}

export function readProviderToken(account, key) {
  const token = decryptToken(account.encrypted_token, key, account.user_id);
  return token.startsWith(unifiedPrefix) ? JSON.parse(token.slice(unifiedPrefix.length)) : { token, provider: 'instagram' };
}

export async function instagramRequest(path, accessToken, body, provider = 'instagram') {
  const base = provider === 'unified' ? facebookBase : instagramBase;
  const headers = accessToken ? { Authorization: 'Bearer ' + accessToken } : {};
  const timeout = path.startsWith('/oauth/access_token?') ? 15000 : 8000;
  let response;
  try {
    response = await fetch(base + path, {
      headers,
      ...(body ? { method: 'POST', body: new URLSearchParams(body) } : {}),
      signal: AbortSignal.timeout(timeout),
      redirect: 'manual',
    });
  } catch (error) {
    throw new ConnectionError(error?.name === 'TimeoutError' || error?.name === 'AbortError' ?
      'meta-tempo' : 'meta-rede');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.error || !result) {
    const error = new Error('Instagram rejeitou a solicitação');
    error.status = response.status;
    error.metaResponse = !result || response.status >= 500 || response.status === 429;
    error.code = Number(result?.error?.code);
    const description = typeof result?.error?.message === 'string' ? result.error.message : '';
    error.rejectedAppCredentials = /client[_ ]secret|app(?:lication)?[_ ]secret|invalid (?:client|app(?:lication)?)(?:[_ ]id)?\b/i.test(description);
    error.redirectMismatch = /redirect_uri|redirect uri/i.test(description);
    throw error;
  }
  return result;
}

async function extendToken(accessToken, clientSecret) {
  const url = new URL('https://graph.instagram.com/access_token');
  url.search = new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: clientSecret, access_token: accessToken });
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' });
  const result = await response.json();
  if (!response.ok || typeof result.access_token !== 'string' || !Number.isFinite(result.expires_in)) {
    throw new Error('Não foi possível renovar a autorização');
  }
  return { token: result.access_token, expiry: epoch() + result.expires_in };
}

class ConnectionError extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

async function connectionStep(reason, action) {
  try {
    return await action();
  } catch {
    throw new ConnectionError(reason);
  }
}

async function exchangeUnifiedCode(env, code) {
  const app = { client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET.trim() };
  const exchange = new URLSearchParams({ ...app, code, redirect_uri: callbackUrl(env) });
  try {
    const result = await instagramRequest('/oauth/access_token?' + exchange, null, null, 'unified');
    if (typeof result.access_token === 'string' && result.access_token) return result.access_token;
    throw new ConnectionError('meta-codigo');
  } catch (error) {
    if (error instanceof ConnectionError) throw error;
    if (error.rejectedAppCredentials || error.code === 101) throw new ConnectionError('meta-credencial');
    if (error.redirectMismatch) throw new ConnectionError('meta-redirecionamento');
    if (error.status >= 400 && error.status < 500 && error.status !== 429) {
      // This server-side call distinguishes an invalid app secret from an invalid one-time code.
      // The app access token is discarded and never returned, logged or stored.
      const check = new URLSearchParams({ ...app, grant_type: 'client_credentials' });
      let appToken;
      try {
        ({ access_token: appToken } = await instagramRequest('/oauth/access_token?' + check, null, null, 'unified'));
      } catch (checkError) {
        if (checkError instanceof ConnectionError) throw checkError;
        if (checkError.rejectedAppCredentials || checkError.code === 101) throw new ConnectionError('meta-credencial');
      }
      if (typeof appToken === 'string' && appToken) throw new ConnectionError('meta-codigo-rejeitado');
    }
    throw new ConnectionError(error.metaResponse ? 'meta-resposta' : 'meta-codigo');
  }
}

async function authorizeUnified(env, code) {
  const accessToken = await exchangeUnifiedCode(env, code);

  const [debug, business, accounts] = await Promise.all([
    connectionStep('meta-token', () => instagramRequest('/debug_token?' + new URLSearchParams({ input_token: accessToken }),
      env.META_APP_ID + '|' + env.META_APP_SECRET.trim(), null, 'unified')),
    connectionStep('meta-portfolio', () => instagramRequest('/me?fields=client_business_id', accessToken, null, 'unified')),
    connectionStep('meta-contas', () => instagramRequest(
      '/me/assigned_instagram_accounts?fields=id,username&limit=100', accessToken, null, 'unified')),
  ]);
  const info = debug.data;
  const expiry = minimumExpiry(info?.expires_at, info?.data_access_expires_at);
  if (info?.is_valid !== true || String(info.app_id) !== env.META_APP_ID) throw new ConnectionError('meta-token');
  if (expiry <= epoch()) throw new ConnectionError('meta-validade');
  const granular = Array.isArray(info.granular_scopes) ? info.granular_scopes : [];
  const businessId = String(business.client_business_id);
  const permissions = new Set([
    ...(Array.isArray(info.scopes) ? info.scopes : []),
    ...granular.map(item => item.scope),
  ]);
  if (!permissions.has('instagram_basic') || !permissions.has('instagram_content_publish')) {
    throw new ConnectionError('meta-permissoes');
  }
  if (!/^\d+$/.test(businessId)) throw new ConnectionError('meta-portfolio');
  if (!Array.isArray(accounts.data)) throw new ConnectionError('meta-contas');
  const profiles = new Map();
  const required = ['instagram_basic', 'instagram_content_publish'];
  for (const profile of accounts.data) {
    const id = String(profile.id ?? '');
    if (!/^\d+$/.test(id) || typeof profile.username !== 'string' || !profile.username) continue;
    const denied = required.some(scope => {
      const targets = granular.filter(item => item.scope === scope)
        .flatMap(item => Array.isArray(item.target_ids) ? item.target_ids.map(String) : []);
      return targets.length > 0 && !targets.includes(id) && !targets.includes(businessId);
    });
    if (!denied) profiles.set(id, { externalId: id, username: profile.username });
  }
  return {
    profiles: [...profiles.values()],
    expiry,
    authorization: {
      provider: 'unified',
      token: accessToken,
      businessId,
      configId: env.META_CONFIG_ID,
    },
  };
}

function minimumExpiry(...values) {
  const deadlines = values.filter(value => Number.isSafeInteger(value) && value > 0);
  return deadlines.length ? Math.min(...deadlines) : 0;
}

async function authorizeInstagram(env, code) {
  const short = await exchangeCode({
    clientId: env.META_IG_APP_ID,
    clientSecret: env.META_IG_APP_SECRET,
    redirectUri: callbackUrl(env),
    code,
  });
  const result = await extendToken(short.accessToken, env.META_IG_APP_SECRET);
  const profile = await instagramRequest('/me?fields=user_id,username', result.token);
  return { ...result, username: profile.username, externalId: String(profile.user_id ?? short.userId) };
}

export async function refreshPilotAuthorization(env) {
  if (!isConfigured(env)) return;
  const now = epoch();
  const account = await env.DB.prepare(`SELECT id,user_id,encrypted_token FROM lite_accounts
    WHERE expires_at>? AND expires_at<=? AND encrypted_token<>'' ORDER BY expires_at LIMIT 1`)
    .bind(now, now + 7 * 86400).first();
  if (!account) return;

  const url = new URL('https://graph.instagram.com/refresh_access_token');
  const authorization = readProviderToken(account, env.LITE_DATA_KEY);
  if (authorization.provider !== 'instagram') return;
  url.search = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: authorization.token });
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' });
  const result = await response.json();
  if (!response.ok || typeof result.access_token !== 'string' || !Number.isFinite(result.expires_in)) return;
  const encrypted = encryptToken(result.access_token, env.LITE_DATA_KEY, account.user_id);
  await env.DB.prepare('UPDATE lite_accounts SET encrypted_token=?,expires_at=? WHERE id=? AND encrypted_token=?')
    .bind(encrypted, now + result.expires_in, account.id, account.encrypted_token).run();
}

export async function finishInstagram(request, env) {
  const credentials = new URL(request.url).searchParams;
  const clear = cookie(stateCookie, '', 0);
  const fail = reason => redirect('/?instagram=' + reason, [clear]);
  try {
    if (!verifyState(cookieValue(request, stateCookie), credentials.get('state'))) return fail('sessao');
    if (!isConfigured(env)) return fail('configuracao');
    if (credentials.has('error')) return fail(credentials.get('error') === 'access_denied' ? 'negado' : 'meta-retorno');
    const code = credentials.get('code');
    if (!code) return fail('meta-retorno');
    if (usesUnifiedLogin(env)) {
      const { authorization, expiry, profiles } = await authorizeUnified(env, code);
      if (!selfServiceEnabled(env)) {
        const profile = profiles.find(profile => pilotMatch(env, profile.username));
        if (!profile) return fail('conta-fora-do-piloto');
        return await completeConnection(request, env, profile, expiry, authorization);
      }
      if (!profiles.length) return fail('nenhuma-conta');
      if (profiles.length === 1) return await completeConnection(request, env, profiles[0], expiry, authorization);
      const handle = createState();
      const hash = digest(handle);
      const payload = encryptToken(JSON.stringify({ authorization, expiry, profiles }), env.LITE_DATA_KEY, hash);
      await env.DB.prepare('INSERT INTO lite_pending_connections(token_hash,encrypted_payload,expires_at) VALUES(?,?,?)')
        .bind(hash, payload, epoch() + pendingTime).run();
      return redirect('/', [clear, cookie(pendingCookie, handle, pendingTime)]);
    }

    const legacy = await connectionStep('meta-codigo', () => authorizeInstagram(env, code));
    if (!/^\d+$/.test(legacy.externalId) || !pilotMatch(env, legacy.username)) return fail('conta-fora-do-piloto');
    return await completeConnection(request, env, legacy, legacy.expiry, legacy.token);
  } catch (error) {
    return fail(error instanceof ConnectionError ? error.reason : 'sessao-local');
  }
}

function pilotMatch(env, username) {
  return typeof username === 'string' && username.toLowerCase() === env.LITE_PILOT_USERNAME?.toLowerCase();
}

async function completeConnection(request, env, { externalId, username }, expiry, authorization) {
  const token = typeof authorization === 'string' ? authorization :
    unifiedPrefix + JSON.stringify({ ...authorization, username });
  const userId = 'instagram:' + externalId;
  const accountId = 'ig:' + externalId;
  const session = createState();
  const previous = cookieValue(request, sessionCookie);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO lite_users(id,email,password_hash) VALUES(?,?,'oauth-only') ON CONFLICT(id) DO NOTHING")
      .bind(userId, externalId + '@instagram.invalid'),
    env.DB.prepare(`INSERT INTO lite_accounts(id,user_id,external_id,encrypted_token,expires_at) VALUES(?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET encrypted_token=excluded.encrypted_token, expires_at=excluded.expires_at`)
      .bind(accountId, userId, externalId, encryptToken(token, env.LITE_DATA_KEY, userId), expiry),
    env.DB.prepare('DELETE FROM lite_sessions WHERE token_hash=? OR expires_at<=?').bind(digest(previous), epoch()),
    env.DB.prepare('INSERT INTO lite_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
      .bind(digest(session), userId, epoch() + sessionTime),
  ]);
  return redirect('/', [cookie(stateCookie, '', 0), cookie(pendingCookie, '', 0), cookie(sessionCookie, session, sessionTime)]);
}

export async function getConnectionSelection(request, env) {
  if (!selfServiceEnabled(env)) return null;
  const handle = cookieValue(request, pendingCookie);
  if (!/^[\w-]{43}$/.test(handle)) return null;
  const hash = digest(handle);
  const row = await env.DB.prepare('SELECT encrypted_payload FROM lite_pending_connections WHERE token_hash=? AND expires_at>?')
    .bind(hash, epoch()).first();
  if (!row) return null;
  return { hash, ...JSON.parse(decryptToken(row.encrypted_payload, env.LITE_DATA_KEY, hash)) };
}

export async function chooseInstagramAccount(request, env) {
  const clear = cookie(pendingCookie, '', 0);
  const fail = reason => redirect('/?instagram=' + reason, [clear]);
  try {
    const pending = await getConnectionSelection(request, env);
    if (!pending || pending.expiry <= epoch()) return fail('selecao-expirada');
    const fields = await request.formData();
    const profile = pending.profiles.find(profile => profile.externalId === fields.get('account'));
    if (!profile) return fail('nenhuma-conta');
    const consumed = await env.DB.prepare('DELETE FROM lite_pending_connections WHERE token_hash=? AND expires_at>? RETURNING token_hash')
      .bind(pending.hash, epoch()).first();
    if (!consumed) return fail('selecao-expirada');
    return await completeConnection(request, env, profile, pending.expiry, pending.authorization);
  } catch {
    return fail('sessao-local');
  }
}

export async function expireConnectionSelections(env) {
  await env.DB.prepare('DELETE FROM lite_pending_connections WHERE expires_at<=?').bind(epoch()).run();
}

export async function getSession(request, env) {
  const token = cookieValue(request, sessionCookie);
  if (!/^[\w-]{43}$/.test(token)) return null;
  const row = await env.DB.prepare(`SELECT s.user_id,a.id AS account_id,a.expires_at,a.encrypted_token
    FROM lite_sessions s JOIN lite_accounts a ON a.user_id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>?`).bind(digest(token), epoch()).first();
  if (!row) return null;
  const { encrypted_token, ...session } = row;
  if (!encrypted_token || row.expires_at <= epoch()) return { ...session, username: null };
  const authorization = readProviderToken(row, env.LITE_DATA_KEY);
  return { ...session, username: authorization.username ?? env.LITE_PILOT_USERNAME ?? null };
}

export async function logout(request, env) {
  const token = cookieValue(request, sessionCookie);
  if (token) await env.DB.prepare('DELETE FROM lite_sessions WHERE token_hash=?').bind(digest(token)).run();
  return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie(sessionCookie, '', 0) } });
}

function mediaSignature(env, id, deadline) {
  return createHmac('sha256', Buffer.from(env.LITE_DATA_KEY, 'base64'))
    .update(`lite-media:${id}:${deadline}`).digest('base64url');
}

export function temporaryMediaUrl(env, id) {
  const deadline = epoch() + 7200;
  const url = new URL('/api/media/' + id, env.PUBLIC_ORIGIN);
  url.search = new URLSearchParams({ until: deadline, sig: mediaSignature(env, id, deadline) });
  return url.href;
}

export function verifyMediaUrl(env, id, params) {
  const until = Number(params.get('until'));
  if (!env.LITE_DATA_KEY || !Number.isInteger(until) || until < epoch() || until > epoch() + 7200) return false;
  return verifyState(mediaSignature(env, id, until), params.get('sig'));
}
