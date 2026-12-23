
const FOLDER = 'PalavraViva_Social_Agent';
const OWNER = 'c926b386-69e0-4fbb-be99-6aa1a7872d86';
const HOURS = [11,16,22]; // 08h, 13h e 19h em Brasília.
const MAX_PENDING = 10;

export function nextSlots(now, queued, count) {
  const local = new Date(now - 3 * 3600000);
  const slots = [];
  const perDay = new Map();
  for (const dueAt of queued) {
    const day = new Date(Date.parse(dueAt)-3*3600000).toISOString().slice(0,10);
    perDay.set(day,(perDay.get(day)||0)+1);
  }
  for (let offset=0; offset<10 && slots.length<count; offset++) {
    const day = new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()+offset)).toISOString().slice(0,10);
    for (const hour of HOURS) {
      const at = new Date(day+'T'+String(hour).padStart(2,'0')+':00:00Z');
      if (slots.length===count || (perDay.get(day)||0)>=3) break;
      if (+at<=now+15*60000 || queued.some(value=>Date.parse(value)===+at)) continue;
      slots.push(at.toISOString());
      perDay.set(day,(perDay.get(day)||0)+1);
    }
  }
  return slots;
}

export function startVerdadeQueue({readFiles, signVideo, readState, writeState}) {
  const apiKey = process.env.VERDADE_BUFFER_API_KEY?.trim();
  if (!apiKey || !readFiles) return;
  const headers = {Authorization:'Bearer '+apiKey,'Content-Type':'application/json'};

  function bufferHttpError(response, operation) {
    const error = new Error(operation + ' HTTP ' + response.status);
    error.status = response.status;
    if (response.status === 429) {
      const header = response.headers.get('Retry-After');
      const seconds = Number(header);
      error.retryAt = header && Number.isFinite(seconds)
        ? Date.now() + Math.max(0, seconds) * 1000
        : Date.parse(header || '');
    }
    return error;
  }

  async function graph(query, variables) {
    const response = await fetch('https://api.buffer.com',{
      method:'POST',headers,body:JSON.stringify({query,variables}),signal:AbortSignal.timeout(20000)
    });
    if (!response.ok) throw bufferHttpError(response, 'Buffer');
    const {data,errors} = await response.json();
    if (errors?.length || !data) {
      const error = new Error('Buffer GraphQL: '+(errors?.[0]?.extensions?.code || 'sem dados'));
      error.rejected = errors?.every(item=>item.extensions?.code==='GRAPHQL_VALIDATION_FAILED');
      throw error;
    }
    return data;
  }

  async function channelForVerdade() {
    const {account} = await graph('query { account { organizations { id } } }');
    for (const org of account.organizations) {
      const {channels} = await graph('query { channels(input:{organizationId:'+JSON.stringify(org.id)+'}) { id name service isQueuePaused } }');
      const channel = channels.find(entry=>entry.service==='tiktok' && entry.name.toLowerCase().replace(/^@/,'')==='verdadeativa');
      if (channel) return {channel,organizationId:org.id};
    }
    throw Error('Canal TikTok @verdadeativa indisponível no Buffer.');
  }

  async function videos() {
    const owner = 'owner_id=eq.'+OWNER;
    const [folder] = await readFiles('rovix_files?'+owner+'&kind=eq.folder&parent_id=is.null&name=eq.'+FOLDER+'&select=id&limit=1');
    if (!folder) {console.info('Palavra Viva: pasta não localizada na conta configurada');return [];}
    const files = [];
    for (let offset=0;;offset+=500) {
      const page = await readFiles('rovix_files?'+owner+'&kind=eq.file&parent_id=eq.'+encodeURIComponent(folder.id)+'&select=id,name,object_key&order=name.asc,id.asc&limit=500&offset='+offset);
      files.push(...page.filter(item=>/\.(mp4|mov|webm)$/i.test(item.name) && item.object_key?.startsWith(OWNER+'/')));
      if (page.length<500) return files;
    }
  }

  async function assetFor(file, organizationId, previous) {
    if (previous?.assetId) {
      const data = await graph('query { assets(input:{organizationId:'+JSON.stringify(organizationId)+',ids:['+JSON.stringify(previous.assetId)+']}) { edges { node { id status type } } } }');
      return data.assets.edges[0]?.node;
    }
    const response = await fetch('https://uploads.buffer.com/uploads/url',{
      method:'POST',headers:{...headers,Prefer:'wait=20'},
      body:JSON.stringify({url:await signVideo(file.object_key),metadata:{name:file.name,organizationId}}),
      signal:AbortSignal.timeout(28000)
    });
    if (!response.ok) throw bufferHttpError(response, 'Upload no Buffer');
    return response.json();
  }

  let running = false;
  async function fillQueue() {
    if (running) return;
    running = true;
    let lease, stockFiles, scheduledIds, previousOverview;
    const overview = {status:"checking",eligible:null,queue:[],capacity:MAX_PENDING};
    try {
      const started = Date.now();
      previousOverview = await readState('overview');
      const coolingDown = Date.parse(previousOverview?.value.retryAt || '') > started;
      if (coolingDown && previousOverview.value.inventory) return;
      const files = await videos();
      stockFiles = files;
      console.info('Palavra Viva: vídeos elegíveis na pasta:',files.length);
      overview.eligible = files.length;
      if (!files.length) overview.status = 'empty';
      const lock = await readState('lease');
      if (lock?.value.until > Date.now()) {
        setTimeout(fillQueue,lock.value.until-Date.now()+1000).unref();
        return;
      }
      lease = await writeState('lease',{until:Date.now()+5*60000},lock?.etag || null);
      if (!lease) return;
      if (coolingDown) {
        overview.status = 'error';
        overview.retryAt = previousOverview.value.retryAt;
        overview.throttles = previousOverview.value.throttles;
        return;
      }
      const {channel,organizationId} = await channelForVerdade();
      overview.status = channel.isQueuePaused ? 'paused' : files.length ? 'active' : 'empty';
      const {posts} = await graph('query { posts(input:{organizationId:'+JSON.stringify(organizationId)+',filter:{channelIds:['+JSON.stringify(channel.id)+'],status:[scheduled]}},first:20) { edges { node { id dueAt text } } } }');
      const pending = posts.edges.map(edge=>edge.node.dueAt).filter(value=>Number.isFinite(Date.parse(value)));
      overview.queue = posts.edges.map(({node})=>({dueAt:node.dueAt,title:String(node.text||'').slice(0,150)})).filter(item=>Number.isFinite(Date.parse(item.dueAt)));
      scheduledIds=new Set(posts.edges.map(({node})=>node.id));
      if (channel.isQueuePaused) return;
      const slots = nextSlots(Date.now(),pending,Math.max(0,MAX_PENDING-posts.edges.length));
      console.info('Palavra Viva: vídeos na fila e vagas calculadas:',posts.edges.length,slots.length);
      let scheduled = 0;
      for (const file of files) {
        if (!slots.length || Date.now()-started>2*60000) break;
        let record = await readState(file.id);
        if (record?.value.scheduling || record?.value.postId) continue;
        const asset = await assetFor(file,organizationId,record?.value);
        if (!asset?.id) continue;
        if (!record) record = await writeState(file.id,{assetId:asset.id},null);
        if (!record || asset.status!=='ready' || asset.type!=='video') continue;
        const dueAt = slots[0];
        const reserved = await writeState(file.id,{assetId:asset.id,dueAt,scheduling:true},record.etag);
        if (!reserved) continue;
        const input = {
          channelId:channel.id,schedulingType:'automatic',mode:'customScheduled',dueAt,
          text:file.name.replace(/\.[^.]+$/,'').replace(/_/g,' ').trim().slice(0,150),
          assets:[{video:{id:asset.id}}]
        };
        let result;
        try {
          ({createPost:result} = await graph('mutation CreatePost($input:CreatePostInput!){createPost(input:$input){... on PostActionSuccess{post{id}} ... on MutationError{message}}}',{input}));
        } catch (error) {
          if (error.rejected) await writeState(file.id,{assetId:asset.id},reserved.etag);
          throw error;
        }
        if (!result?.post?.id) {
          if (result?.message) await writeState(file.id,{assetId:asset.id},reserved.etag);
          throw Error('Buffer recusou o agendamento ou não confirmou o ID.');
        }
        await writeState(file.id,{assetId:asset.id,dueAt,postId:result.post.id},reserved.etag);
        overview.queue.push({dueAt,title:input.text});
        slots.shift();
        scheduled++;
      }
      if (scheduled) console.info('Palavra Viva: vídeos agendados no Buffer:',scheduled);
    } catch (error) {
      overview.status = 'error';
      if (error.status === 429) {
        const throttles = Math.min(4, (previousOverview?.value.throttles || 0) + 1);
        const delay = 10 * 60000 * 2 ** throttles;
        overview.throttles = throttles;
        overview.retryAt = new Date(Math.max(Date.now() + delay, error.retryAt || 0)).toISOString();
      }
      console.warn('Palavra Viva: fila Buffer:',error.message);
    } finally {
      if (lease?.etag) {
        try {
          if(stockFiles){
            try{
              const deadline=Date.now()+25000;
              overview.inventory=await videoInventory(stockFiles,id=>{
                if(Date.now()>deadline)throw Error('inventory timeout');
                return readState(id);
              },scheduledIds || new Set(),Date.now());
            }catch{ console.warn('Contagem de vídeos indisponível'); }
          }
          const prior = await readState('overview');
          if (overview.status === 'error' && !overview.queue.length) overview.queue = prior?.value.queue || [];
          if (!overview.inventory && prior?.value.inventory) overview.inventory = prior.value.inventory;
          await writeState('overview',{...overview,checkedAt:new Date().toISOString()},prior?.etag || null);
        } catch (error) {console.warn('Palavra Viva: resumo da fila:',error.name);}
        try {await writeState('lease',{until:0},lease.etag);}
        catch (error) {console.warn('Palavra Viva: liberação da fila:',error.name);}
      }
      running=false;
    }
  }

  void fillQueue();
  setInterval(fillQueue,10*60*1000).unref();
}

async function videoInventory(files,readState,scheduled,now){
  let used=0,reserved=0;
  const ids=[...new Set(files.map(f=>f.id))];
  for(let i=0;i<ids.length;i+=8){
    const batch=await Promise.all(ids.slice(i,i+8).map(id=>readState(id)));
    for(const item of batch){
      const row=item?.value;
      if(!row)continue;
      if(row.scheduling||scheduled.has(row.postId))reserved++;
      else if(row.postId){
        if(Date.parse(row.dueAt)<=now)used++;
        else reserved++;
      }
    }
  }
  return {total:ids.length,used,reserved,remaining:ids.length-used-reserved};
}
