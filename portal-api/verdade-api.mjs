import {createCipheriv,createDecipheriv,randomBytes,randomUUID,timingSafeEqual,createHash} from 'node:crypto';
import {S3Client,GetObjectCommand,PutObjectCommand,DeleteObjectCommand,ListObjectsV2Command} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
const bucket=process.env.R2_BUCKET||'rovix-drive';
const root='verdade-ativa/v1/';
const client=new S3Client({region:'auto',endpoint:process.env.R2_ENDPOINT,credentials:{accessKeyId:process.env.R2_ACCESS_KEY_ID,secretAccessKey:process.env.R2_SECRET_ACCESS_KEY}});
const sessions=new Map(),attempts=new Map();
const tiktokConnectionKey = root + 'oauth/tiktok.json';
let tiktokTransferActive = false;

async function readStoredJson(key) {
  try {
    const object = await client.send(new GetObjectCommand({Bucket:bucket,Key:key}));
    return {value:JSON.parse(await object.Body.transformToString()),etag:object.ETag};
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

async function saveTikTokConnection(credentials, secret, condition = {}) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',digest(secret),iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify({...credentials,received_at:Date.now()}),'utf8'),cipher.final()]);
  const value = {iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')};
  await client.send(new PutObjectCommand({Bucket:bucket,Key:tiktokConnectionKey,Body:JSON.stringify(value),ContentType:'application/json',...condition}));
}

async function getTikTokCredentials(key, secret) {
  const stored = await readStoredJson(tiktokConnectionKey);
  if (!stored) return null;
  const {iv,tag,data} = stored.value;
  let credentials;
  try {
    const decipher = createDecipheriv('aes-256-gcm',digest(secret),Buffer.from(iv,'base64'));
    decipher.setAuthTag(Buffer.from(tag,'base64'));
    credentials = JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,'base64')),decipher.final()]).toString('utf8'));
  } catch {
    return null;
  }
  if (Date.now() + 60000 < credentials.received_at + credentials.expires_in * 1000) return credentials;
  const response = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_key:key,client_secret:secret,grant_type:'refresh_token',refresh_token:credentials.refresh_token}),
    signal:AbortSignal.timeout(15000)
  });
  if (response.status === 400 || response.status === 401) return null;
  if (!response.ok) throw Error('Falha ao renovar a autorização TikTok');
  const renewed = await response.json();
  if (!renewed.access_token || renewed.open_id !== credentials.open_id) return null;
  await saveTikTokConnection(renewed,secret,{IfMatch:stored.etag});
  return renewed;
}

async function tiktokPost(path, accessToken, payload) {
  const response = await fetch('https://open.tiktokapis.com/v2/post/publish/' + path, {
    method:'POST',
    headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
    body:JSON.stringify(payload),
    signal:AbortSignal.timeout(15000)
  });
  const result = await response.json();
  const code = result.error?.code;
  if (!response.ok || code !== 'ok' || !result.data) {
    const reason = /^[a-z_]{1,80}$/.test(code || '') ? code : 'resposta_inesperada';
    return {error:'TikTok: '+reason};
  }
  return {data:result.data};
}
const timer=setInterval(()=>{for(const m of [sessions,attempts])for(const [k,v] of m)if(v.until<Date.now())m.delete(k)},60000);timer.unref();
async function list(prefix){let token,items=[];do{const page=await client.send(new ListObjectsV2Command({Bucket:bucket,Prefix:root+prefix,ContinuationToken:token}));items.push(...(page.Contents||[]));token=page.NextContinuationToken}while(token);return items}
const day = 24 * 60 * 60 * 1000;
let cleaning = false;
async function cleanup() {
  if (cleaning) return;
  cleaning = true;
  const removed = { videos: 0, drafts: 0 };
  try {
    const cutoff = Date.now() - day;
    for (const prefix of ['videos/', 'posts/']) {
      for (const item of await list(prefix)) {
        try {
          let etag = item.ETag;
          let created = Number(item.LastModified);
          if (prefix === 'posts/') {
            const current = await client.send(new GetObjectCommand({Bucket: bucket, Key: item.Key}));
            const post = JSON.parse(await current.Body.transformToString());
            if (post.status !== 'draft') continue;
            created = post.created_at ? Date.parse(post.created_at) : Number(current.LastModified);
            etag = current.ETag;
          }
          if (!Number.isFinite(created) || created > cutoff || !etag) continue;
          await client.send(new DeleteObjectCommand({Bucket: bucket, Key: item.Key, IfMatch: etag}));
          removed[prefix === 'posts/' ? 'drafts' : 'videos']++;
        } catch (error) {
          if (![404,412].includes(error.$metadata?.httpStatusCode)) console.error('verdade-retention item', error.name);
        }
      }
    }
    console.info('verdade-retention completed', JSON.stringify(removed));
  } catch (error) {
    console.error('verdade-retention failed', error.name);
  } finally {
    cleaning = false;
  }
}
if (process.env.VERDADE_ADMIN_PASSWORD && process.env.R2_ENDPOINT) {
  void cleanup();
  setInterval(cleanup, 5 * 60 * 1000).unref();
}
async function body(req,max){let chunks=[],n=0;for await(const c of req){n+=c.length;if(n>max)throw Error('Tamanho excedido');chunks.push(c)}return Buffer.concat(chunks)}
const digest=s=>createHash('sha256').update(s).digest();
export async function verdade(req,res){
const url=new URL(req.url,'http://localhost');if(!url.pathname.startsWith('/verdade-api/'))return false;
const origin=req.headers.origin;if(origin&&['https://rovixautomation.com.br','https://www.rovixautomation.com.br'].includes(origin)){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin')}
res.setHeader('Cache-Control','no-store');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
function send(code,data){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data));return true}
if(req.method==='OPTIONS')return send(204,null);
const op=url.pathname.slice('/verdade-api/'.length);
try{
if(op==='login'&&req.method==='POST'){
const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
const limit=attempts.get(ip);if(limit?.count>=8&&limit.until>Date.now())return send(429,{error:'Aguarde alguns minutos.'});
const {username,password}=JSON.parse(await body(req,2048));
const secret=process.env.VERDADE_ADMIN_PASSWORD;
if(!secret)return send(503,{error:'Login indisponível'});
if(username!=='admin'||typeof password!=='string'||!timingSafeEqual(digest(password),digest(secret))){attempts.set(ip,{count:limit?.until>Date.now()?limit.count+1:1,until:Date.now()+300000});return send(401,{error:'Usuário ou senha incorretos'})}
attempts.delete(ip);const token=randomBytes(32).toString('hex');sessions.set(token,{until:Date.now()+8*3600000});return send(200,{token})}
const token=(req.headers.authorization||'').replace(/^Bearer /,'');if(!(sessions.get(token)?.until>Date.now()))return send(401,{error:'Entre novamente.'});
if (op.startsWith('tiktok/') && req.method === 'POST') {
  const key = process.env.VERDADE_TIKTOK_CLIENT_KEY;
  const secret = process.env.VERDADE_TIKTOK_CLIENT_SECRET?.trim();
  if (!key || !secret) return send(503, {error:'Configure as credenciais do aplicativo TikTok no Render.'});
  const redirect = 'https://rovixautomation.com.br/verdade-ativa/tiktok-retorno.html';
  const session = sessions.get(token);
  if (op === 'tiktok/draft') {
    const {videoId} = JSON.parse(await body(req,2048));
    if (typeof videoId !== 'string' || !/^[a-f0-9-]{36}$/.test(videoId)) return send(400,{error:'Selecione um vídeo da biblioteca.'});
    if (tiktokTransferActive) return send(409,{error:'Aguarde o término do envio atual.'});
    tiktokTransferActive = true;
    try {
      const credentials = await getTikTokCredentials(key,secret);
      if (!credentials || !credentials.scope?.split(/[ ,]+/).includes('video.upload')) {
        return send(409,{error:'Abra Conexão e autorize o envio de rascunhos no TikTok.'});
      }
      const uploadKey = root + 'oauth/uploads/' + digest(credentials.open_id).toString('hex') + '/' + videoId + '.json';
      const previous = await readStoredJson(uploadKey);
      if (previous) {
        const status = await tiktokPost('status/fetch/',credentials.access_token,{publish_id:previous.value.publishId});
        if (status.error) return send(502,status);
        if (status.data.status !== 'FAILED') return send(200,{status:status.data.status});
      }

      const [item] = await list('videos/'+videoId+'-');
      if (!item) return send(404,{error:'Vídeo indisponível na biblioteca.'});
      if (!item.Size || item.Size > 50 * 1024 * 1024) return send(400,{error:'O vídeo deve ter até 50 MB.'});
      const media = await client.send(new GetObjectCommand({Bucket:bucket,Key:item.Key}));
      const bytes = Buffer.from(await media.Body.transformToByteArray());
      if (bytes.length !== item.Size || !['video/mp4','video/webm','video/quicktime'].includes(media.ContentType)) {
        return send(400,{error:'Formato de vídeo não aceito pelo TikTok.'});
      }
      const init = await tiktokPost('inbox/video/init/',credentials.access_token,{
        source_info:{source:'FILE_UPLOAD',video_size:bytes.length,chunk_size:bytes.length,total_chunk_count:1}
      });
      if (init.error) return send(502,init);
      const {upload_url,publish_id} = init.data;
      const uploadUrl = new URL(upload_url);
      if (uploadUrl.origin !== 'https://open-upload.tiktokapis.com' || !publish_id) return send(502,{error:'O TikTok forneceu um endereço de envio inválido.'});
      const condition = previous ? {IfMatch:previous.etag} : {IfNoneMatch:'*'};
      await client.send(new PutObjectCommand({Bucket:bucket,Key:uploadKey,Body:JSON.stringify({publishId:publish_id}),ContentType:'application/json',...condition}));
      const upload = await fetch(uploadUrl,{
        method:'PUT',redirect:'error',body:bytes,
        headers:{'Content-Type':media.ContentType,'Content-Length':String(bytes.length),'Content-Range':`bytes 0-${bytes.length-1}/${bytes.length}`},
        signal:AbortSignal.timeout(45000)
      });
      if (!upload.ok) return send(502,{error:'O TikTok recusou o arquivo (HTTP '+upload.status+').'});
      return send(200,{status:'PROCESSING_UPLOAD'});
    } finally {
      tiktokTransferActive = false;
    }
  }
  if (op === 'tiktok/start') {
    const state = randomBytes(32).toString('hex');
    session.oauth = {state, until:Date.now()+600000};
    const params = new URLSearchParams({client_key:key, response_type:'code', scope:'user.info.basic,video.upload', redirect_uri:redirect, state});
    return send(200, {url:'https://www.tiktok.com/v2/auth/authorize/?'+params});
  }
  if (op === 'tiktok/finish') {
    const {code,state} = JSON.parse(await body(req,8192));
    if (!session.oauth || session.oauth.until <= Date.now() || session.oauth.state !== state || typeof code !== 'string' || !code) return send(400,{error:'Autorização inválida ou expirada. Inicie novamente pelo painel.'});
    delete session.oauth;
    const response = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams({client_key:key,client_secret:secret,grant_type:'authorization_code',code,redirect_uri:redirect}),signal:AbortSignal.timeout(15000)});
    const credentials = await response.json();
    if (!response.ok || !credentials.access_token || !credentials.open_id) {
      const known = ['invalid_client','invalid_grant','invalid_request','invalid_scope','unauthorized_client','access_denied','server_error','temporarily_unavailable'];
      const reason = known.includes(credentials.error) ? credentials.error : 'resposta_inesperada';
      const reference = typeof credentials.log_id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(credentials.log_id) ? credentials.log_id : '';
      const description = String(credentials.error_description || '').toLowerCase();
      const fields = ['client_secret','client_key','redirect_uri','content-type','grant_type','code_verifier','authorization code','code challenge'];
      const field = fields.find(name => description.includes(name));
      console.warn('verdade-tiktok token', response.status, reason, field || 'sem campo indicado', reference);
      return send(400,{error:'Falha ao concluir a conexão com o TikTok (' + reason + (field ? ', campo: ' + field : '') + ').' + (reference ? ' Referência: ' + reference : '')});
    }
    await saveTikTokConnection(credentials,secret);
    return send(200,{ok:true});
  }
}
if (op==='buffer/overview' && req.method==='GET') {
  const overview = await readStoredJson('verdade-ativa/buffer/overview.json');
  return send(200,overview?.value || null);
}
if (op==='posts/delete' && req.method==='POST') {
  const {id,updated_at} = JSON.parse(await body(req,2048));
  if (typeof id!=='string' || !/^[a-f0-9-]{36}$/.test(id)) return send(400,{error:'Post inválido.'});
  const key=root+'posts/'+id+'.json';
  const saved=await readStoredJson(key);
  if (!saved) return send(200,{ok:true});
  if (saved.value.updated_at!==updated_at) return send(409,{error:'O post foi alterado. Atualize o painel antes de apagar.'});
  await client.send(new DeleteObjectCommand({Bucket:bucket,Key:key,IfMatch:saved.etag}));
  return send(200,{ok:true});
}
if (op==='videos/delete' && req.method==='POST') {
  const {id}=JSON.parse(await body(req,2048));
  if (typeof id!=='string' || !/^[a-f0-9-]{36}$/.test(id)) return send(400,{error:'Vídeo inválido.'});
  const [video]=await list('videos/'+id+'-');
  if (!video) return send(200,{ok:true});
  for (const post of await list('posts/')) {
    if ((await readStoredJson(post.Key))?.value.video_id===id) return send(409,{error:'Este vídeo está vinculado a um post. Remova o vínculo ou apague o post primeiro.'});
  }
  await client.send(new DeleteObjectCommand({Bucket:bucket,Key:video.Key,IfMatch:video.ETag}));
  return send(200,{ok:true});
}
if(op==='logout'){sessions.delete(token);return send(200,{ok:true})}
if(op==='state'&&req.method==='GET'){const [keys,media]=await Promise.all([list('posts/'),list('videos/')]);const posts=await Promise.all(keys.map(async o=>JSON.parse(await (await client.send(new GetObjectCommand({Bucket:bucket,Key:o.Key}))).Body.transformToString())));const videos=media.map(o=>{const base=o.Key.slice((root+'videos/').length);return {id:base.slice(0,36),name:base.slice(37),size_bytes:o.Size}});return send(200,{posts:posts.sort((a,b)=>a.publish_date.localeCompare(b.publish_date)),videos})}
if(op==='posts'&&req.method==='POST'){const row=JSON.parse(await body(req,150000));if(!row.title?.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(row.publish_date)||!/^\d{2}:\d{2}/.test(row.publish_time)||!['draft','approved'].includes(row.status))return send(400,{error:'Revise os campos do roteiro.'});if(row.status==='approved'&&(!row.caption?.trim()||!row.video_id))return send(400,{error:'Escolha vídeo e legenda.'});const {weekly_seed: weeklySeed, ...post} = row;
const seed = weeklySeed === true && !row.id && row.status === 'draft';
const id = seed ? digest('weekly-plan:'+row.publish_date).subarray(0,16).toString('hex').replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5') : row.id || randomUUID();if(!/^[a-f0-9-]{36}$/.test(id))return send(400,{error:'ID inválido'});const key=root+'posts/'+id+'.json';let createdAt=new Date().toISOString();let condition={IfNoneMatch:'*'};if(row.id){const prev=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}));const old=JSON.parse(await prev.Body.transformToString());createdAt=old.created_at||prev.LastModified.toISOString();if(row.updated_at!==old.updated_at)return send(409,{error:'Roteiro atualizado em outra sessão.'});condition={IfMatch:prev.ETag}}
try {
  await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:JSON.stringify({...post,id,created_at:createdAt,updated_at:new Date().toISOString()}),...condition}));
} catch (error) {
  if (seed && (error.name === 'PreconditionFailed' || error.$metadata?.httpStatusCode === 412)) return send(200,{id,skipped:true});
  throw error;
}
return send(200,{id})}
if(op==='upload'&&req.method==='POST'){const name=(url.searchParams.get('name')||'video').replace(/[^\p{L}\p{N}._ -]/gu,'_').slice(0,140);const type=req.headers['content-type'];if(!['video/mp4','video/webm','video/quicktime'].includes(type))return send(415,{error:'Formato inválido'});const bytes=await body(req,50*1024*1024);await client.send(new PutObjectCommand({Bucket:bucket,Key:root+'videos/'+randomUUID()+'-'+name,Body:bytes,ContentType:type}));return send(200,{ok:true})}
if(op==='preview'&&req.method==='GET'){const id=url.searchParams.get('id');if(!/^[a-f0-9-]{36}$/.test(id))return send(400,{});const [obj]=await list('videos/'+id+'-');if(!obj)return send(404,{});return send(200,{signedUrl:await getSignedUrl(client,new GetObjectCommand({Bucket:bucket,Key:obj.Key,...(url.searchParams.get('download')==='1'?{ResponseContentDisposition:"attachment; filename*=UTF-8''"+encodeURIComponent(obj.Key.slice((root+'videos/').length+37))}:{})}),{expiresIn:600})})}
return send(404,{error:'Rota inexistente'})
}catch(e){return send(e.name==='PreconditionFailed'?409:500,{error:'Não foi possível concluir a operação.'})}}
