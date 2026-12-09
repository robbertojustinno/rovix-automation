import {randomBytes,randomUUID,timingSafeEqual,createHash} from 'node:crypto';
import {S3Client,GetObjectCommand,PutObjectCommand,ListObjectsV2Command} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
const bucket=process.env.R2_BUCKET||'rovix-drive';
const root='verdade-ativa/v1/';
const client=new S3Client({region:'auto',endpoint:process.env.R2_ENDPOINT,credentials:{accessKeyId:process.env.R2_ACCESS_KEY_ID,secretAccessKey:process.env.R2_SECRET_ACCESS_KEY}});
const sessions=new Map(),attempts=new Map();
const timer=setInterval(()=>{for(const m of [sessions,attempts])for(const [k,v] of m)if(v.until<Date.now())m.delete(k)},60000);timer.unref();
async function list(prefix){let token,items=[];do{const page=await client.send(new ListObjectsV2Command({Bucket:bucket,Prefix:root+prefix,ContinuationToken:token}));items.push(...(page.Contents||[]));token=page.NextContinuationToken}while(token);return items}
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
if(op==='logout'){sessions.delete(token);return send(200,{ok:true})}
if(op==='state'&&req.method==='GET'){const [keys,media]=await Promise.all([list('posts/'),list('videos/')]);const posts=await Promise.all(keys.map(async o=>JSON.parse(await (await client.send(new GetObjectCommand({Bucket:bucket,Key:o.Key}))).Body.transformToString())));const videos=media.map(o=>{const base=o.Key.slice((root+'videos/').length);return {id:base.slice(0,36),name:base.slice(37),size_bytes:o.Size}});return send(200,{posts:posts.sort((a,b)=>a.publish_date.localeCompare(b.publish_date)),videos})}
if(op==='posts'&&req.method==='POST'){const row=JSON.parse(await body(req,150000));if(!row.title?.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(row.publish_date)||!/^\d{2}:\d{2}/.test(row.publish_time)||!['draft','approved'].includes(row.status))return send(400,{error:'Revise os campos do roteiro.'});if(row.status==='approved'&&(!row.caption?.trim()||!row.video_id))return send(400,{error:'Escolha vídeo e legenda.'});const id=row.id||randomUUID();if(!/^[a-f0-9-]{36}$/.test(id))return send(400,{error:'ID inválido'});const key=root+'posts/'+id+'.json';let condition={IfNoneMatch:'*'};if(row.id){const prev=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}));const old=JSON.parse(await prev.Body.transformToString());if(row.updated_at!==old.updated_at)return send(409,{error:'Roteiro atualizado em outra sessão.'});condition={IfMatch:prev.ETag}}
await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:JSON.stringify({...row,id,updated_at:new Date().toISOString()}),...condition}));return send(200,{id})}
if(op==='upload'&&req.method==='POST'){const name=(url.searchParams.get('name')||'video').replace(/[^\p{L}\p{N}._ -]/gu,'_').slice(0,140);const type=req.headers['content-type'];if(!['video/mp4','video/webm','video/quicktime'].includes(type))return send(415,{error:'Formato inválido'});const bytes=await body(req,50*1024*1024);await client.send(new PutObjectCommand({Bucket:bucket,Key:root+'videos/'+randomUUID()+'-'+name,Body:bytes,ContentType:type}));return send(200,{ok:true})}
if(op==='preview'&&req.method==='GET'){const id=url.searchParams.get('id');if(!/^[a-f0-9-]{36}$/.test(id))return send(400,{});const [obj]=await list('videos/'+id+'-');if(!obj)return send(404,{});return send(200,{signedUrl:await getSignedUrl(client,new GetObjectCommand({Bucket:bucket,Key:obj.Key,...(url.searchParams.get('download')==='1'?{ResponseContentDisposition:"attachment; filename*=UTF-8''"+encodeURIComponent(obj.Key.slice((root+'videos/').length+37))}:{})}),{expiresIn:600})})}
return send(404,{error:'Rota inexistente'})
}catch(e){return send(e.name==='PreconditionFailed'?409:500,{error:'Não foi possível concluir a operação.'})}}
