import { epoch, verifyMediaUrl } from './pilot-auth.mjs';

export const maxMediaBytes = 25 * 1024 * 1024;
const idFormat = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const jpeg = 'image/jpeg';
const mp4 = 'video/mp4';

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function listPosts(env, session) {
  const { results } = await env.DB.prepare(`SELECT id,caption,scheduled_at,status,last_error,provider_media_id,attempts
    FROM lite_posts WHERE user_id=? ORDER BY scheduled_at DESC LIMIT 100`).bind(session.user_id).all();
  return json(results);
}

function isMediaHeader(file, bytes) {
  if (file.type === jpeg) return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === mp4) return String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp';
  return false;
}

export async function createPost(request, env, session) {
  if (Number(request.headers.get('Content-Length')) > maxMediaBytes + 65536) {
    return json({ error: 'A mídia pode ter até 25 MB.' }, 413);
  }
  let bytesRead = 0;
  const limiter = new TransformStream({
    transform(chunk, controller) {
      bytesRead += chunk.byteLength;
      if (bytesRead > maxMediaBytes + 65536) throw new Error('Tamanho excedido');
      controller.enqueue(chunk);
    },
  });
  const form = request.body && await new Response(request.body.pipeThrough(limiter),
    { headers: { 'Content-Type': request.headers.get('Content-Type') ?? '' } }).formData().catch(() => null);
  if (bytesRead > maxMediaBytes + 65536) return json({ error: 'A mídia pode ter até 25 MB.' }, 413);
  const file = form?.get('media');
  const id = form?.get('id');
  const time = Number(form?.get('scheduled_at'));
  const caption = form?.get('caption');
  if (!(file instanceof File) || !file.size || file.size > maxMediaBytes || !idFormat.test(id ?? '') ||
      typeof caption !== 'string' || [...caption].length > 2200 ||
      !Number.isSafeInteger(time) || time <= epoch() || time >= session.expires_at) {
    return json({ error: 'Use mídia de até 25 MB, legenda de até 2.200 caracteres e um horário futuro antes de expirar a conexão.' }, 400);
  }
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!isMediaHeader(file, header)) return json({ error: 'Escolha uma foto JPEG ou um vídeo MP4.' }, 400);

  const existing = env.DB.prepare('SELECT id FROM lite_posts WHERE id=? AND user_id=?').bind(id, session.user_id);
  if (await existing.first()) return json({ id }, 200);

  const mediaId = crypto.randomUUID();
  await env.MEDIA.put(mediaId, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO lite_media(id,user_id,object_key,mime_type,byte_size) VALUES(?,?,?,?,?)')
        .bind(mediaId, session.user_id, mediaId, file.type, file.size),
      env.DB.prepare(`INSERT INTO lite_posts(id,user_id,account_id,media_id,caption,scheduled_at,status)
        SELECT ?,a.user_id,a.id,?,?,?,'scheduled' FROM lite_accounts a
        WHERE a.id=? AND a.user_id=? AND a.expires_at>?`)
        .bind(id, mediaId, caption, time, session.account_id, session.user_id, time),
    ]);
  } catch (error) {
    // An ambiguous D1 response can follow a successful write. Check before removing the object.
    const persisted = await env.DB.prepare('SELECT id FROM lite_media WHERE id=?').bind(mediaId).first();
    if (!persisted) await env.MEDIA.delete(mediaId);
    if (await existing.first()) return json({ id }, 200);
    throw error;
  }

  if (!await existing.first()) {
    await env.DB.prepare('DELETE FROM lite_media WHERE id=? AND user_id=?').bind(mediaId, session.user_id).run();
    await env.MEDIA.delete(mediaId);
    return json({ error: 'Reconecte o Instagram antes de agendar.' }, 409);
  }
  return json({ id }, 201);
}

export async function editPost(request, env, session, id) {
  if (!idFormat.test(id)) return json({ error: 'Publicação inválida.' }, 400);
  const input = await request.json().catch(() => null);
  const { scheduled_at: time, caption } = input ?? {};
  if (typeof caption !== 'string' || [...caption].length > 2200 ||
      !Number.isSafeInteger(time) || time <= epoch() || time >= session.expires_at) {
    return json({ error: 'Escolha um horário futuro dentro da validade da conexão e use até 2.200 caracteres.' }, 400);
  }
  const result = await env.DB.prepare(`UPDATE lite_posts SET caption=?,scheduled_at=?
    WHERE id=? AND user_id=? AND status='scheduled' AND attempts=0`)
    .bind(caption, time, id, session.user_id).run();
  return result.meta.changes ? json({ status: 'scheduled' }) :
    json({ error: 'A publicação já entrou em processamento ou foi cancelada.' }, 409);
}

export async function cancelPost(env, session, id) {
  if (!idFormat.test(id)) return json({ error: 'Publicação inválida.' }, 400);
  const result = await env.DB.prepare(`UPDATE lite_posts SET status='cancelled'
    WHERE id=? AND user_id=? AND status='scheduled'`).bind(id, session.user_id).run();
  return result.meta.changes ? json({ status: 'cancelled' }) :
    json({ error: 'A publicação já saiu da fila ou não está disponível.' }, 409);
}

export async function disconnect(env, session) {
  const [result] = await env.DB.batch([
    env.DB.prepare(`UPDATE lite_accounts SET encrypted_token='',expires_at=0
      WHERE id=? AND user_id=? AND NOT EXISTS (
        SELECT 1 FROM lite_posts WHERE account_id=? AND status='publishing')`)
      .bind(session.account_id, session.user_id, session.account_id),
    env.DB.prepare(`UPDATE lite_posts SET status='cancelled'
      WHERE account_id=? AND user_id=? AND status='scheduled' AND EXISTS (
        SELECT 1 FROM lite_accounts WHERE id=? AND expires_at=0)`)
      .bind(session.account_id, session.user_id, session.account_id),
  ]);
  return result.meta.changes ? json({ status: 'disconnected' }) :
    json({ error: 'Uma publicação está em andamento. Aguarde antes de desconectar.' }, 409);
}

function readRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end && Number.isSafeInteger(start) ? { offset: start, length: end - start + 1 } : null;
}

export async function serveMedia(request, env, id) {
  const url = new URL(request.url);
  if (!idFormat.test(id) || !verifyMediaUrl(env, id, url.searchParams) || !['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, { status: 404 });
  }
  const metadata = await env.MEDIA.head(id);
  if (!metadata) return new Response(null, { status: 404 });
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'Content-Type': metadata.httpMetadata.contentType,
    'Content-Length': metadata.size,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  if (request.method === 'HEAD') return new Response(null, { headers });
  const rangeHeader = request.headers.get('Range');
  const range = rangeHeader && readRange(rangeHeader, metadata.size);
  if (rangeHeader && !range) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + metadata.size } });

  const object = await env.MEDIA.get(id, range ? { range } : undefined);
  if (!object) return new Response(null, { status: 404 });
  if (range) {
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${metadata.size}`);
    headers.set('Content-Length', range.length);
  }
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
