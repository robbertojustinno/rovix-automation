// One explicit voice request creates and publishes exactly one Instagram post.
// Persist the request before calling Meta; retries never create a second post.
export async function publishVoicePost(deps, db, requestId) {
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(requestId || '')) throw new Error('Identificador de comando inválido');
  const existing = db.posts.find(p => p.voiceRequestId === requestId);
  if (existing) {
    if (existing.status === 'published') return existing;
    throw new Error(existing.lastError || 'Este comando já foi processado. Confira a postagem na fila antes de tentar novamente.');
  }
  await deps.preflight(db);
  const batch = await deps.generate(db);
  if (batch.entries?.length !== 1 || !batch.entries[0].imageKey || !batch.entries[0].caption) throw new Error('A postagem precisa de imagem final e legenda.');
  const post = {...batch.entries[0], id:deps.id('voice-post'), generatedBy:'voice', voiceRequestId:requestId, scheduledAt:'', status:'publishing', publishStartedAt:new Date().toISOString()};
  db.posts.unshift(post);
  await deps.saveDb(db);
  try {
    const result = await deps.publish(post);
    post.status = 'published'; post.metaMediaId = result.id; post.metaContainerId = result.containerId;
    post.publishedAt = new Date().toISOString(); post.lastError = '';
  } catch (e) {
    post.status = 'error'; post.lastError = e.message;
    deps.onError?.(db,e);
    await deps.saveDb(db);
    throw new Error('A postagem foi salva, mas a publicação não foi confirmada: ' + e.message);
  }
  await deps.saveDb(db);
  return post;
}

const affiliatePattern = /https:\/\/meli\.la\/[a-z0-9]+\b/gi;

function affiliateLink(post) {
  return String(post.caption || '').match(affiliatePattern)?.[0];
}

export async function publishAffiliateBatch(deps, db, requestId) {
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(requestId || '')) throw new Error('Identificador de comando inválido');
  const batches = db.meta.affiliateVoiceBatches ??= [];
  const previous = batches.find(batch => batch.requestId === requestId);
  if (previous) return previous;

  const usedLinks = new Set(db.posts.filter(post =>
    post.metaMediaId || post.status === 'published' || post.status === 'publishing' || post.affiliateAttempt
  ).map(affiliateLink));
  const selected = [];
  for (const post of [...db.posts].reverse()) {
    if (selected.length === 3) break;
    const link = affiliateLink(post);
    if (post.projectId !== 'rovix' || !['draft', 'approved'].includes(post.status) ||
        post.scheduledAt || !link || usedLinks.has(link)) continue;
    usedLinks.add(link);
    selected.push(post);
  }
  if (selected.length !== 3) throw new Error('São necessárias três ofertas inéditas do Mercado Livre na fila da ROVIX.');

  await deps.preflight(db);
  for (const post of selected) await deps.prepare(post, db);
  const batch = {requestId, postIds:selected.map(post => post.id), publishedIds:[], status:'publishing'};
  batches.push(batch);
  await deps.saveDb(db);

  for (const post of selected) {
    post.scheduledAt = '';
    post.status = 'publishing';
    post.affiliateAttempt = requestId;
    post.publishStartedAt = new Date().toISOString();
    await deps.saveDb(db);
    let result;
    try {
      result = await deps.publish(post);
    } catch (error) {
      post.status = 'error';
      post.lastError = error.message;
      batch.status = 'failed';
      batch.error = error.message;
      deps.onError?.(db, error);
      await deps.saveDb(db);
      return batch;
    }

    post.status = 'published';
    post.metaMediaId = result.id;
    post.metaContainerId = result.containerId;
    post.publishedAt = new Date().toISOString();
    post.lastError = '';
    batch.publishedIds.push(result.id);
    await deps.saveDb(db);
  }
  batch.status = 'published';
  await deps.saveDb(db);
  return batch;
}
