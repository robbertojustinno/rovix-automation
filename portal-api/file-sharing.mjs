import {randomBytes} from "node:crypto";
import {pipeline} from "node:stream/promises";

const tokenPattern=/^[a-f0-9]{64}$/;
const shareKey=token=>"file-shares/"+token+".json";
const missing=error=>error?.name==="NoSuchKey"||error?.$metadata?.httpStatusCode===404;

async function readShare(client,options,token){
  const object=await client.send(new options.GetObjectCommand({Bucket:options.bucket,Key:shareKey(token)}));
  return JSON.parse(await object.Body.transformToString());
}

export async function createFileShare(file,user,options){
  const token=randomBytes(32).toString("hex");
  await options.s3().send(new options.PutObjectCommand({
    Bucket:options.bucket,Key:shareKey(token),ContentType:"application/json",
    Body:JSON.stringify({ownerId:user.id,fileId:file.id})
  }));
  return {share_url:"/shared/files/"+token,expires_at:null,expires_in:null,file_name:file.name};
}

export async function revokeFileShare(res,{user,body,reply,origin,...options}){
  const token=String(body.share_token||"");
  if(!tokenPattern.test(token))return reply(res,400,{error:"invalid_file_share"},origin);
  const client=options.s3();
  let share;
  try{share=await readShare(client,options,token)}
  catch(error){if(missing(error))return reply(res,404,{error:"file_share_not_found"},origin);throw error}
  if(share.ownerId!==user.id||share.fileId!==body.file_id)return reply(res,404,{error:"file_share_not_found"},origin);
  await client.send(new options.DeleteObjectCommand({Bucket:options.bucket,Key:shareKey(token)}));
  return reply(res,200,{ok:true},origin);
}

export async function serveFileShare(req,res,options){
  const match=/^\/shared\/files\/([a-f0-9]{64})$/.exec(req.url||"");
  const headers={
    "Cache-Control":"private, no-store",
    "Referrer-Policy":"no-referrer",
    "X-Robots-Tag":"noindex, nofollow",
    "X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"sandbox"
  };
  const fail=status=>{res.writeHead(status,headers);res.end()};
  if(!match||!["GET","HEAD"].includes(req.method))return fail(404);
  if(!options.readLiveFiles)return fail(503);
  const range=req.method==="GET"?req.headers.range:undefined;
  if(range&&!/^bytes=(?:\d+-\d*|-\d+)$/.test(range))return fail(416);
  try{
    const client=options.s3();
    const share=await readShare(client,options,match[1]);
    const rows=await options.readLiveFiles("rovix_files?id=eq."+encodeURIComponent(share.fileId)
      +"&owner_id=eq."+encodeURIComponent(share.ownerId)+"&kind=eq.file&select=name,object_key,mime_type");
    const file=rows?.[0];
    if(!file?.object_key)return fail(404);
    const Command=req.method==="HEAD"?options.HeadObjectCommand:options.GetObjectCommand;
    const object=await client.send(new Command({Bucket:options.bucket,Key:file.object_key,...(range?{Range:range}:{})}));
    const type=/\.mp4$/i.test(file.name)?"video/mp4":file.mime_type||object.ContentType;
    const inline=/^(?:video\/(?:mp4|webm|quicktime)|audio\/(?:mpeg|mp4|ogg|wav)|image\/(?:jpeg|png|webp|gif))$/i.test(type||"");
    const filename=encodeURIComponent(file.name).replace(/['()*]/g,char=>"%"+char.charCodeAt(0).toString(16));
    res.writeHead(object.ContentRange?206:200,{
      ...headers,
      "Content-Type":inline?type:"application/octet-stream",
      "Content-Disposition":(inline?"inline":"attachment")+"; filename*=UTF-8''"+filename,
      "Accept-Ranges":"bytes",
      ...(object.ContentLength!=null?{"Content-Length":object.ContentLength}:{}),
      ...(object.ContentRange?{"Content-Range":object.ContentRange}:{})
    });
    if(req.method==="HEAD")return res.end();
    await pipeline(object.Body,res);
  }catch(error){
    if(res.headersSent){res.destroy();return}
    if(missing(error))return fail(404);
    if(error?.$metadata?.httpStatusCode===416)return fail(416);
    return fail(502);
  }
}
