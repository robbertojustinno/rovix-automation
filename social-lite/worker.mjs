import { chooseInstagramAccount, epoch, expireConnectionSelections, finishInstagram, getConnectionSelection, getSession, isConfigured, logout, refreshPilotAuthorization, selfServiceEnabled, startInstagram } from './pilot-auth.mjs';
import { cancelPost, createPost, disconnect, editPost, json, listPosts, serveMedia } from './pilot-posts.mjs';
import { processDue } from './pilot-queue.mjs';

async function health(env) {
  const [database, storage] = await Promise.allSettled([
    env.DB.prepare("SELECT 1 AS ready FROM sqlite_master WHERE name = 'lite_posts' AND type = 'table'").first("ready"),
    env.MEDIA.head(".social-lite-health"),
  ]);
  const ready = database.status === "fulfilled" && database.value === 1 && storage.status === "fulfilled";
  return json({ status: ready ? 'ok' : 'unavailable' }, ready ? 200 : 503);
}

async function api(request, env, pathname) {
  const { method } = request;
  if (pathname === '/api/health') {
    return method === 'GET' ? health(env) : new Response(null, { status: 405, headers: { Allow: 'GET' } });
  }
  if (pathname.startsWith('/api/media/')) return serveMedia(request, env, pathname.slice('/api/media/'.length));
  if (method === 'POST' && request.headers.get('Origin') !== new URL(request.url).origin) {
    return json({ error: 'Origem inválida.' }, 403);
  }
  if (method === 'GET' && pathname === '/api/instagram/callback') return finishInstagram(request, env);
  if (method === 'GET' && pathname === '/api/instagram/login') {
    return isConfigured(env) ? startInstagram(env) : json({ error: 'A configuração do app Instagram está pendente.' }, 503);
  }
  if (method === 'GET' && pathname === '/api/instagram/selection') {
    const pending = await getConnectionSelection(request, env);
    return json(pending?.profiles ?? []);
  }
  if (method === 'POST' && pathname === '/api/instagram/selection') return chooseInstagramAccount(request, env);
  if (method === 'POST' && pathname === '/api/logout') return logout(request, env);

  const session = await getSession(request, env);
  if (method === 'GET' && pathname === '/api/session') {
    return json({
      configured: isConfigured(env),
      authenticated: Boolean(session),
      connected: Boolean(session && session.expires_at > epoch()),
      username: session?.username ?? null,
      selfService: selfServiceEnabled(env),
    });
  }
  if (!session) return json({ error: 'Conecte sua conta do Instagram para continuar.' }, 401);
  if (method === 'GET' && pathname === '/api/posts') return listPosts(env, session);
  if (method === 'POST' && pathname === '/api/posts') return createPost(request, env, session);
  if (method === 'POST' && pathname === '/api/instagram/disconnect') return disconnect(env, session);
  const cancel = /^\/api\/posts\/([^/]+)\/cancel$/.exec(pathname);
  if (method === 'POST' && cancel) return cancelPost(env, session, cancel[1]);
  const edit = /^\/api\/posts\/([^/]+)$/.exec(pathname);
  if (method === 'POST' && edit) return editPost(request, env, session, edit[1]);
  return json({ error: 'Rota indisponível.' }, 404);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, pathname);
    } catch {
      return json({ error: 'O serviço está indisponível. Tente novamente em instantes.' }, 503);
    }
  },
  async scheduled(event, env) {
    if (event.cron === '0 10 * * *') {
      await Promise.all([expireConnectionSelections(env), refreshPilotAuthorization(env)]);
      return;
    }
    await processDue(env);
  },
};
