const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cfg={"url":"https://c--a9894e7c-3478-4260-b4ff-39170e3b9e28-prod.lovable.cloud","key":"sb_publishable_2iPHvjEatE2apD7LfLwSIg_18506Jaz"};
const db=window.supabase.createClient(cfg.url,cfg.key);
const tabs=['Visão geral','Estratégia de conteúdo','Prévias manuais','Criar post','Aprovações','Calendário','Biblioteca','Automação','Políticas','Conexão'];
let posts=[],videos=[],user,view,editing;
const checked=({data,error})=>{if(error)throw error;return data};
const notify=text=>{$('msg').hidden=!text;$('msg').textContent=text};
const action=fn=>async ev=>{ev?.preventDefault();const btn=ev?.submitter||ev?.currentTarget;if(btn?.tagName==='BUTTON')btn.disabled=true;try{await fn(ev)}catch(e){notify(e.message);$('error').textContent=e.message}finally{if(btn)btn.disabled=false}};
async function refresh(){const [p,v]=await Promise.all([db.from('posts').select('*').order('publish_date'),db.from('videos').select('*').order('created_at',{ascending:false})]);posts=checked(p);videos=checked(v)}
function list(items){return items.map(p=>'<article class="card"><button data-id="'+esc(p.id)+'">'+esc(p.title)+'</button><p>'+esc(p.publish_date)+' · '+esc(p.publish_time.slice(0,5))+' · '+esc(({draft:'Rascunho',approved:'Aprovado',published:'Publicado'})[p.status]||p.status)+'</p></article>').join('')||'<p>Nenhum conteúdo nesta lista.</p>'}
function show(tab){view=tab;editing=null;notify('');$('title').textContent=tab;$('nav').innerHTML=tabs.map(t=>'<button class="'+(tab===t?'on':'')+'" data-tab="'+t+'">'+t+'</button>').join('');
if(tab==='Estratégia de conteúdo'){$('app').innerHTML='<h2>Pautas do canal</h2>'+posts.map(p=>'<article class="card"><button data-id="'+esc(p.id)+'">'+esc(p.title)+'</button><p>'+esc(p.bible_reference)+'</p><p>'+esc(p.reflection)+'</p></article>').join('');return}
if(tab==='Prévias manuais'){$('app').innerHTML=posts.filter(p=>p.video_id).map(p=>'<article class="card"><h2>'+esc(p.title)+'</h2><p>'+esc(p.caption)+'</p><button data-preview="'+esc(p.video_id)+'">Reproduzir vídeo</button></article>').join('')||'<p>Vincule um vídeo ao roteiro para conferir a prévia com a legenda.</p>';$('app').insertAdjacentHTML('beforeend','<div id="player"></div>');return}
if(tab==='Políticas'){$('app').innerHTML='<article class="card"><h2>Regras de aprovação</h2><p>Escolha um vídeo e revise a legenda antes de aprovar. Salvar como rascunho retira a aprovação. As datas do calendário seguem o horário de Brasília.</p></article>';return}
if(tab==='Automação'){$('app').innerHTML='<article class="card"><h2>Publicação automática pendente</h2><p>O painel guarda os horários planejados. O envio pelo TikTok Studio é manual.</p><button data-tab="Conexão">Ver conexão</button></article>';$('app').querySelector('button').onclick=()=>show('Conexão');return}
if(tab==='Criar post')return editor(null);
if(tab==='Conexão'){$('app').innerHTML='<div class="card"><h2>TikTok · @VerdadeAtiva</h2><p>Publicação manual pelo TikTok Studio. A conexão automática pela API ainda está pendente.</p><a target="_blank" rel="noopener" href="https://www.tiktok.com/tiktokstudio/upload">Abrir TikTok Studio</a></div>';return}
if(tab==='Biblioteca'){$('app').innerHTML='<form class="card" id="upload"><label>Enviar vídeo (até 50 MB)<input id="videoFile" type="file" accept="video/mp4,video/webm,video/quicktime" required></label><button>Enviar para a biblioteca</button></form>'+videos.map(v=>'<article class="card"><button data-preview="'+esc(v.id)+'">'+esc(v.name)+'</button></article>').join('')+'<div id="player"></div>';$('upload').onsubmit=action(upload);return}
if(tab==='Calendário'){$('app').innerHTML='<label>Mês<input id="month" type="month"></label><div id="days"></div>';$('month').value=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}).slice(0,7);const render=()=>$('days').innerHTML=list(posts.filter(p=>p.publish_date.startsWith($('month').value)));$('month').onchange=render;render();return}
$('app').innerHTML=(tab==='Visão geral'?'<div class="grid">'+[['Rascunhos',posts.filter(p=>p.status==='draft').length],['Aprovados',posts.filter(p=>p.status==='approved').length],['Vídeos',videos.length]].map(([label,n])=>'<div class="card"><b>'+label+'</b><div class="n">'+n+'</div></div>').join('')+'</div>':'')+list(tab==='Aprovações'?posts.filter(p=>['approved','draft'].includes(p.status)):posts)}
async function upload(){let f=$('videoFile').files[0];if(!f||f.size>50*1024*1024)throw Error('Selecione um vídeo de até 50 MB.');let path=user.id+'/'+crypto.randomUUID()+'-'+f.name.replace(/[^A-Za-z0-9_.-]/g,'_');checked(await db.storage.from('videos').upload(path,f));try{checked(await db.from('videos').insert({user_id:user.id,name:f.name,storage_path:path,size_bytes:f.size}))}catch(e){await db.storage.from('videos').remove([path]);throw e}await refresh();show('Biblioteca');notify('Vídeo salvo.')}
function editor(p){editing=p;$('title').textContent=p?'Revisar publicação':'Criar post';const fields=[['title','Título'],['bible_reference','Referência bíblica'],['script','Roteiro'],['reflection','Reflexão'],['prayer','Oração'],['caption','Legenda']];$('app').innerHTML='<form id="edit" class="card">'+fields.map(([k,l])=>'<label>'+l+'<textarea name="'+k+'" '+(k==='title'?'required':'')+'>'+esc(p?.[k])+'</textarea></label>').join('')+'<label>Vídeo<select name="video_id"><option value="">Selecionar depois</option>'+videos.map(v=>'<option value="'+esc(v.id)+'" '+(v.id===p?.video_id?'selected':'')+'>'+esc(v.name)+'</option>').join('')+'</select></label><label>Data<input name="publish_date" type="date" required value="'+esc(p?.publish_date||'')+'"></label><label>Horário de Brasília<input name="publish_time" type="time" required value="'+esc(p?.publish_time?.slice(0,5)||'19:00')+'"></label><button>Salvar rascunho</button> <button value="approve">Salvar e aprovar</button></form>';if(p&&!['draft','approved'].includes(p.status)){for(const el of $('edit').elements)el.disabled=true;return}
$('edit').onsubmit=action(async ev=>{const row=Object.fromEntries(new FormData($('edit')));row.video_id ||= null;const approved=ev.submitter?.value==='approve';if(approved&&(!row.video_id||!row.caption.trim()))throw Error('Selecione o vídeo e revise a legenda antes de aprovar.');row.status=approved?'approved':'draft';row.approved_at=approved?new Date().toISOString():null;const q=p?db.from('posts').update(row).eq('id',p.id).eq('updated_at',p.updated_at):db.from('posts').insert({...row,user_id:user.id});checked(await q.select('id').single());await refresh();show('Aprovações');notify('Conteúdo salvo.')})}
$('nav').onclick=e=>{if(e.target.dataset.tab)show(e.target.dataset.tab)};
$('app').addEventListener('click',async e=>{if(e.target.dataset.id)editor(posts.find(p=>p.id===e.target.dataset.id));if(e.target.dataset.preview){const v=videos.find(v=>v.id===e.target.dataset.preview);const {signedUrl}=checked(await db.storage.from('videos').createSignedUrl(v.storage_path,600));const player=document.createElement('video');player.controls=true;player.src=signedUrl;$('player').replaceChildren(player)}});
async function enter(u){user=u;await refresh();document.body.className='logged-in';show('Visão geral')}
const aliasKey='verdade-ativa.admin.email';
function loginEmail(){
 const name=$('email').value.trim();
 if(name.toLowerCase()!=='admin') return name;
 const email=localStorage.getItem(aliasKey);
 if(!email) throw Error('Abra Configurar acesso admin neste navegador e confirme seu e-mail.');
 return email;
}
$('sendCode').onclick=action(async()=>{
 const email=$('setupEmail').value.trim();
 if(!$('setupEmail').reportValidity()) return;
 checked(await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname}));
 $('error').textContent='Confira o e-mail. Use o código recebido ou abra o link de recuperação neste navegador para definir sua senha.';
});
$('setupAdmin').onsubmit=action(async()=>{
 const email=$('setupEmail').value.trim();
 checked(await db.auth.verifyOtp({email,token:$('setupCode').value.trim(),type:'recovery'}));
 await finishRecovery();
});
async function finishRecovery(){
 const result=checked(await db.auth.updateUser({password:$('setupPass').value}));
 localStorage.setItem(aliasKey,result.user.email);
 $('setupPass').value=''; $('setupCode').value='';
 await enter(result.user);
}
let recovering=/(?:[#&?])type=recovery(?:&|$)/.test(location.href);
function recoveryView(){recovering=true;document.body.className='logged-out';$('setupAdmin').parentElement.open=true;$('loginForm').hidden=true;
 $('setupCode').required=false;$('setupEmail').required=false;
 $('setupAdmin').onsubmit=action(finishRecovery);$('error').textContent='Defina a nova senha e toque em Confirmar acesso.';}
db.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')recoveryView()});
if(recovering)recoveryView();
$('loginForm').onsubmit=action(async()=>{const data=checked(await db.auth.signInWithPassword({email:loginEmail(),password:$('pass').value}));$('pass').value='';await enter(data.user)});
$('logout').onclick=action(async()=>{checked(await db.auth.signOut());location.reload()});
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
if(Speech){const mic=document.createElement('button');mic.textContent='Comando de voz';mic.type='button';document.querySelector('header').append(mic);mic.onclick=()=>{const speech=new Speech();speech.lang='pt-BR';speech.onresult=e=>{const norm=x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const cmd=norm(e.results[0][0].transcript);const tab=tabs.find(t=>cmd.includes(norm(t)));if(tab)show(tab);else notify('Diga o nome de uma seção, por exemplo: abrir calendário.')};speech.onerror=()=>notify('Microfone indisponível. Use o menu para navegar.');speech.start()}}
const session=checked(await db.auth.getSession()).session;if(session&&!recovering)enter(session.user).catch(e=>$('error').textContent=e.message);
