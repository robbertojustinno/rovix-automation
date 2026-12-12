import { createHash, createHmac } from 'node:crypto';
import { authorizationUrl, createState, decryptToken, encryptToken, exchangeCode, verifyState } from './oauth.mjs';

const sessionTime = 7 * 86400;
const sessionCookie = '__Host-lite-session';
const stateCookie = '__Host-lite-oauth';

export const epoch = () => Math.floor(Date.now() / 1000);
export const instagramBase = 'https://graph.instagram.com/v27.0';

export function isConfigured(env) {
  return Boolean(env.LITE_DATA_KEY && env.META_IG_APP_ID && env.META_IG_APP_SECRET && env.LITE_PILOT_USERNAME);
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
  const location = authorizationUrl({ clientId: env.META_IG_APP_ID, redirectUri: callbackUrl(env), state });
  return redirect(location, [cookie(stateCookie, state, 600)]);
}

export async function instagramRequest(path, accessToken, body) {
  const headers = { Authorization: 'Bearer ' + accessToken };
  const response = await fetch(instagramBase + path, {
    headers,
    method: body ? 'POST' : 'GET',
    body: body && new URLSearchParams(body),
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  });
  const result = await response.json();
  if (!response.ok || result.error) {
    const error = new Error('Instagram rejeitou a solicitação');
    error.status = response.status;
    error.code = Number(result.error?.code);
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

export async function refreshPilotAuthorization(env) {
  if (!isConfigured(env)) return;
  const now = epoch();
  const account = await env.DB.prepare(`SELECT id,user_id,encrypted_token FROM lite_accounts
    WHERE expires_at>? AND expires_at<=? AND encrypted_token<>'' ORDER BY expires_at LIMIT 1`)
    .bind(now, now + 7 * 86400).first();
  if (!account) return;

  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.search = new URLSearchParams({
    grant_type: 'ig_refresh_token',
    access_token: decryptToken(account.encrypted_token, env.LITE_DATA_KEY, account.user_id),
  });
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
  try {
    if (!isConfigured(env) || !verifyState(cookieValue(request, stateCookie), credentials.get('state'))) {
      throw new Error('Sessão OAuth inválida');
    }
    const short = await exchangeCode({
      clientId: env.META_IG_APP_ID,
      clientSecret: env.META_IG_APP_SECRET,
      redirectUri: callbackUrl(env),
      code: credentials.get('code'),
    });
    const { token, expiry } = await extendToken(short.accessToken, env.META_IG_APP_SECRET);
    const profile = await instagramRequest('/me?fields=user_id,username', token);
    const externalId = String(profile.user_id ?? short.userId);
    if (!/^\d+$/.test(externalId) || profile.username?.toLowerCase() !== env.LITE_PILOT_USERNAME.toLowerCase()) {
      return redirect('/?instagram=conta-fora-do-piloto', [clear]);
    }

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
    return redirect('/', [clear, cookie(sessionCookie, session, sessionTime)]);
  } catch {
    return redirect('/?instagram=falha', [clear]);
  }
}

export async function getSession(request, env) {
  const token = cookieValue(request, sessionCookie);
  if (!/^[\w-]{43}$/.test(token)) return null;
  return env.DB.prepare(`SELECT s.user_id,a.id AS account_id,a.expires_at
    FROM lite_sessions s JOIN lite_accounts a ON a.user_id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>?`).bind(digest(token), epoch()).first();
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
