import http from 'node:http';
import fs from 'node:fs/promises';
const assets=new Map([
 ['/', ['index.html','text/html; charset=utf-8']],
 ['/agent.js',['agent.js','text/javascript']],
 ['/styles.css',['../portal-api/orpheus-agent-public/styles.css','text/css']],
 ['/supabase.js',['node_modules/@supabase/supabase-js/dist/umd/supabase.js','text/javascript']]
]);
http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/health'){res.writeHead(200);return res.end('ok')}
 if(pathname==='/config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY}))}
 const entry=assets.get(pathname);
 if(!entry){res.writeHead(404);return res.end()}
 try{const data=await fs.readFile(new URL(entry[0],import.meta.url));res.writeHead(200,{'Content-Type':entry[1],'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(data)}catch{res.writeHead(503);res.end('Recurso indisponível')}
}).listen(process.env.PORT||10000,'0.0.0.0');