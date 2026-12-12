import { epoch, instagramRequest, readProviderToken, temporaryMediaUrl } from './pilot-auth.mjs';

const maxAttempts = 20;

async function claim(env, now) {
  return env.DB.prepare(`UPDATE lite_posts SET status='publishing',attempts=attempts+1,lease_until=?
    WHERE id=(SELECT id FROM lite_posts WHERE status='scheduled' AND scheduled_at<=?
      AND (retry_at IS NULL OR retry_at<=?) ORDER BY scheduled_at,id LIMIT 1)
    RETURNING id,user_id,account_id,media_id,caption,provider_container_id,attempts`)
    .bind(now + 180, now, now).first();
}

async function finish(env, post, { status, retry = null, container = post.provider_container_id, published = null, message = null }) {
  await env.DB.prepare(`UPDATE lite_posts SET status=?,retry_at=?,provider_container_id=?,provider_media_id=?,
    last_error=?,lease_until=NULL WHERE id=? AND user_id=? AND status='publishing' AND attempts=?`)
    .bind(status, retry, container, published, message, post.id, post.user_id, post.attempts).run();
}

function waitForInstagram(post, now, container) {
  return post.attempts < maxAttempts ? { status: 'scheduled', retry: now + 60, container } :
    { status: 'failed', container, message: 'O Instagram não concluiu o processamento dentro do prazo.' };
}

function validId(value) {
  return /^\d+$/.test(String(value ?? ''));
}

async function publish(env, post, now) {
  const row = await env.DB.prepare(`SELECT a.external_id,a.encrypted_token,a.expires_at,m.mime_type,m.object_key
    FROM lite_accounts a JOIN lite_media m ON m.user_id=a.user_id
    WHERE a.id=? AND a.user_id=? AND m.id=?`).bind(post.account_id, post.user_id, post.media_id).first();
  if (!row?.encrypted_token || row.expires_at <= now || !validId(row.external_id)) {
    return { status: 'failed', message: 'Reconecte o Instagram e agende novamente.' };
  }

  const { token, provider } = readProviderToken({ ...row, user_id: post.user_id }, env.LITE_DATA_KEY);
  const profile = '/' + row.external_id;
  if (!post.provider_container_id) {
    const url = temporaryMediaUrl(env, row.object_key);
    const payload = row.mime_type === 'video/mp4' ? { media_type: 'REELS', video_url: url } : { image_url: url };
    const result = await instagramRequest(profile + '/media', token, { ...payload, caption: post.caption }, provider);
    if (!validId(result.id)) throw new Error('Container inválido');
    return waitForInstagram(post, now, String(result.id));
  }

  const container = post.provider_container_id;
  if (!validId(container)) throw new Error('Container inválido');
  const current = await instagramRequest('/' + container + '?fields=status_code', token, null, provider);
  if (current.status_code === 'PUBLISHED') return { status: 'published' };
  if (current.status_code === 'ERROR' || current.status_code === 'EXPIRED') {
    return { status: 'failed', message: 'O Instagram recusou a mídia ou encerrou o processamento.' };
  }
  if (current.status_code !== 'FINISHED') return waitForInstagram(post, now, container);

  try {
    const result = await instagramRequest(profile + '/media_publish', token, { creation_id: container }, provider);
    if (!validId(result.id)) throw new Error('Publicação sem confirmação');
    return { status: 'published', published: String(result.id) };
  } catch {
    return { status: 'uncertain', message: 'Confirme no Instagram antes de agendar novamente.' };
  }
}

export async function processDue(env) {
  if (!env.LITE_DATA_KEY) return;
  const now = epoch();
  await env.DB.prepare(`UPDATE lite_posts SET status='uncertain',lease_until=NULL,
    last_error='Publicação interrompida. Confirme no Instagram antes de agendar novamente.'
    WHERE status='publishing' AND lease_until<=?`).bind(now).run();
  const post = await claim(env, now);
  if (!post) return;
  let result;
  try {
    result = await publish(env, post, now);
  } catch (error) {
    if (error.code === 190) result = { status: 'failed', message: 'O Instagram encerrou a autorização. Reconecte a conta.' };
    else if (error.status >= 400 && error.status < 429) result = { status: 'failed', message: 'O Instagram recusou a solicitação. Confira o formato da mídia e a conexão.' };
    else result = waitForInstagram(post, now, post.provider_container_id);
  }
  await finish(env, post, result);
}
