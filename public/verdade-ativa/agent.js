const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base='https://orpheus-social-agent.onrender.com/verdade-api/';
const sessionKey='verdade-ativa.session';
async function api(path,options={}){
 const token=sessionStorage.getItem(sessionKey);
 const response=await fetch(base+path,{...options,headers:{...(token?{Authorization:'Bearer '+token}:{}),...options.headers}});
 const result=await response.json();if(!response.ok)throw Error(result.error||'Falha de conexão');return result;
}
const tabs=['Visão geral','Estratégia de conteúdo','Prévias manuais','Criar post','Aprovações','Calendário','Biblioteca','Automação','Políticas','Conexão'];
let posts=[],videos=[],user,view,editing,bufferOverview;
const checked=({data,error})=>{if(error)throw error;return data};
const notify=text=>{$('msg').hidden=!text;$('msg').textContent=text};
const action=fn=>async ev=>{ev?.preventDefault();const btn=ev?.submitter||ev?.currentTarget;if(btn?.tagName==='BUTTON')btn.disabled=true;try{await fn(ev)}catch(e){notify(e.message);$('error').textContent=e.message}finally{if(btn)btn.disabled=false}};
async function refresh(){
  const [state,overview] = await Promise.all([api('state'),api('buffer/overview').catch(()=>null)]);
  posts=state.posts;
  videos=state.videos;
  bufferOverview=overview;
}
const icons = ['▦','◈','▷','＋','✓','▤','▣','⚡','◇','↗'];
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const formatDay = day => new Date(day+'T12:00:00Z').toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
const states = {draft:'Rascunho',approved:'Aprovado',published:'Publicado'};
const hasVideo = post => videos.some(video => video.id === post.video_id);

function list(items) {
  return items.map(post => `<article class="content-row">
    <div><button class="text-button" data-id="${esc(post.id)}">${esc(post.title)}</button>
    <p>${esc(formatDay(post.publish_date))} · ${esc(post.publish_time.slice(0,5))}</p></div>
    <span class="pill status-${esc(post.status)}">${esc(states[post.status] || post.status)}</span>
  </article>`).join('') || '<p class="muted">Nenhum conteúdo nesta lista.</p>';
}

function taskRows(limit = Infinity) {
  const tasks = [];
  for (const post of posts) {
    if (!['draft','approved'].includes(post.status)) continue;
    if (!hasVideo(post)) tasks.push([post,'Vincular vídeo']);
    else if (post.status === 'draft') tasks.push([post,'Revisar e aprovar']);
  }
  return tasks.slice(0,limit).map(([post,task])=>`<article class="content-row">
    <div><strong>${esc(task)}</strong><p>${esc(post.title)} · ${esc(formatDay(post.publish_date))}</p></div>
    <button class="secondary" data-id="${esc(post.id)}">Abrir</button>
  </article>`).join('') || '<p class="muted">Tudo em dia na fila de revisão.</p>';
}

const topics = {
  0:['Descanso para a alma','Mateus 11:28'],
  1:['Coragem para começar','Josué 1:9'],
  2:['Sabedoria para decidir','Tiago 1:5'],
  3:['Paz em meio à ansiedade','Filipenses 4:6–7'],
  4:['Esperança na espera','Romanos 12:12'],
  5:['Gratidão no cotidiano','1 Tessalonicenses 5:18'],
  6:['Amor na prática','1 Coríntios 13:4–7']
};

async function prepareWeek() {
  await refresh();
  const firstDay = new Date(today()+'T12:00:00Z');
  const plannedDates = new Set(posts.map(post => post.publish_date));
  let created = 0;
  try {
    for (let offset = 0; offset < 7; offset++) {
      const day = new Date(firstDay);
      day.setUTCDate(firstDay.getUTCDate()+offset);
      const publish_date = day.toISOString().slice(0,10);
      if (plannedDates.has(publish_date)) continue;
      const [title,bible_reference] = topics[day.getUTCDay()];
      const result = await api('posts',{method:'POST',body:JSON.stringify({title,bible_reference,publish_date,publish_time:'19:00',weekly_seed:true,
        status:'draft',video_id:null,script:'Abra com uma pergunta sobre o tema. Apresente a referência bíblica e convide o público a refletir.',
        reflection:'Conte uma situação do cotidiano em que essa palavra pode orientar uma decisão.',
        prayer:'Escreva uma oração breve com base na reflexão.',caption:''})});
      if (!result.skipped) created++;
    }
  } catch (error) {
    await refresh();
    show('Automação');
    throw Error(`${created} pauta(s) criada(s). ${error.message}`);
  }
  await refresh();
  show('Automação');
  notify(created ? `${created} pauta(s) salva(s) como rascunho.` : 'Os próximos sete dias já têm pautas.');
}
const scheduleFormat = new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
function videoStock(overview){
  const stock=overview?.inventory;
  const local=new Set(videos.map(v=>v.id)),used=new Set(),reserved=new Set();
  for(const p of posts){
    if(local.has(p.video_id))(p.status==='published'?used:reserved).add(p.video_id);
  }
  for(const id of used)reserved.delete(id);
  function cards(data){
    return '<div class="buffer-metrics" style="grid-template-columns:repeat(auto-fit,minmax(125px,1fr))">'+
      ['Total','Já usados','Reservados','Restantes livres'].map((label,i)=>{
        const n=[data?.total,data?.used,data?.reserved,data?.remaining][i];
        return '<div><strong>'+(Number.isInteger(n)?n:'—')+'</strong><span>'+label+'</span></div>';
      }).join('')+'</div>';
  }
  return '<h3>Estoque de vídeos · Drive</h3>'+cards(stock)+
    '<p class="buffer-note">'+(stock?'Usados são vídeos enviados ao Buffer cujo horário já passou e que saíram da fila. A publicação no TikTok não foi verificada.':'Aguardando contagem do Drive.')+' Atualização automática a cada 10 minutos.</p>'+
    '<button type="button" class="secondary" data-buffer-refresh>Atualizar contador</button>'+
    (local.size?'<h3>Vídeos locais · separados do Drive</h3>'+cards({total:local.size,used:used.size,reserved:reserved.size,remaining:local.size-used.size-reserved.size}):'');
}
function bufferPanel(showAll=false) {
  const overview = bufferOverview;
  const label = {active:'Fila ativa',paused:'Pausada no Buffer',empty:'Pasta sem vídeos compatíveis',error:'Falha na última consulta'}[overview?.status] || 'Aguardando sincronização';
  const queue = (overview?.queue || []).filter(item=>Date.parse(item.dueAt)>Date.now()).sort((a,b)=>a.dueAt.localeCompare(b.dueAt));
  const lastUpdated = overview?.checkedAt ? scheduleFormat.format(new Date(overview.checkedAt)) : '';
  return `<section class="panel buffer-panel">
    <div class="buffer-header"><div><h2>Fila automática do TikTok</h2><p>@verdadeativa · 8h, 13h e 19h de Brasília</p></div><span class="pill ${overview?.status==='active'?'ok':'warn'}">${label}</span></div>
    <div class="buffer-metrics"><div><strong>${overview?.eligible ?? '—'}</strong><span>Vídeos compatíveis no Drive</span></div><div><strong>${overview ? queue.length+' / '+overview.capacity : '—'}</strong><span>Agendamentos futuros no Buffer</span></div></div>
    ${videoStock(overview)}
    <h3>Próximos envios</h3>
    <div class="buffer-list">${queue.slice(0,showAll?10:4).map(item=>`<div><time datetime="${esc(item.dueAt)}">${scheduleFormat.format(new Date(item.dueAt))}</time><strong>${esc(item.title||'Vídeo agendado')}</strong></div>`).join('') || '<p class="muted">Nenhum agendamento futuro confirmado nesta consulta.</p>'}</div>
    <div class="buffer-links"><a href="https://rovix-drive-preview.onrender.com/cloud" target="_blank" rel="noopener">Abrir ROVIX Drive</a><a href="https://publish.buffer.com/" target="_blank" rel="noopener">Abrir Buffer</a><button data-buffer-refresh class="secondary">Atualizar fila</button></div>
    <p class="buffer-note">Pasta PalavraViva_Social_Agent${lastUpdated ? ' · Consulta em '+lastUpdated : ''}</p>
  </section>`;
}
function show(tab){view=tab;editing=null;notify('');$('title').textContent=tab;$('nav').innerHTML=tabs.map((t,i)=>'<button class="'+(tab===t?'on':'')+'" '+(tab===t?'aria-current="page"':'')+' data-tab="'+t+'"><span aria-hidden="true">'+icons[i]+'</span>'+t+'</button>').join('');
if(tab==='Estratégia de conteúdo'){$('app').innerHTML='<h2>Pautas do canal</h2>'+posts.map(p=>'<article class="card"><button data-id="'+esc(p.id)+'">'+esc(p.title)+'</button><p>'+esc(p.bible_reference)+'</p><p>'+esc(p.reflection)+'</p></article>').join('');return}
if (tab==='Prévias manuais') {
  const playable = posts.filter(hasVideo);
  if (!playable.length) {
    $('app').innerHTML = '<section class="panel"><h2>Nenhum vídeo vinculado</h2><p>Abra um post em Aprovações e selecione um vídeo da biblioteca.</p><button class="primary" data-tab="Aprovações">Abrir aprovações</button></section>';
    return;
  }
  $('app').innerHTML = `<div class="preview-layout">
    <section class="panel preview-workspace" aria-label="Prévia do vídeo">
      <div class="preview-stage" id="previewStage"></div>
      <div class="preview-caption" id="previewCaption"></div>
    </section>
    <section class="panel preview-selector"><h2>Vídeos vinculados</h2>
      ${playable.map(post=>`<button class="preview-choice" data-select-preview="${esc(post.id)}"><strong>${esc(post.title)}</strong><span>${esc(states[post.status] || post.status)} · ${esc(formatDay(post.publish_date))}</span></button>`).join('')}
    </section>
  </div>`;
  void selectPreview(playable[0]);
  return;
}
if(tab==='Políticas'){$('app').innerHTML='<article class="card"><h2>Regras de aprovação</h2><p>Escolha um vídeo e revise a legenda antes de aprovar. Salvar como rascunho retira a aprovação. As datas do calendário seguem o horário de Brasília.</p></article>';return}
if (tab === 'Automação') {
  $('app').innerHTML = bufferPanel(true)+`<section class="panel workflow">
    <div><h2>Preparar a semana</h2><p>Cria pautas para os próximos sete dias a partir de hoje, às 19h de Brasília. Preenche os dias livres no calendário.</p></div>
    <button id="prepareWeek" class="primary">Gerar rascunhos</button>
  </section>
  <section class="panel"><h2>Pendências de produção</h2>${taskRows()}</section>
  `;
  $('prepareWeek').onclick = action(prepareWeek);
  return;
}
if(tab==='Criar post')return editor(null);
if(tab==='Conexão'){$('app').innerHTML='<div class="card"><h2>TikTok · @VerdadeAtiva</h2><button id="connectTikTok">Conectar conta TikTok</button><p>Confira o perfil na tela de autorização. Para publicar manualmente, use o TikTok Studio.</p><a target="_blank" rel="noopener" href="https://www.tiktok.com/tiktokstudio/upload">Abrir TikTok Studio</a></div>';$('connectTikTok').onclick=action(async()=>{const {url}=await api('tiktok/start',{method:'POST'});location.assign(url)});return}
if(tab==='Biblioteca'){$('app').innerHTML='<form class="card" id="upload"><label>Enviar vídeo (até 50 MB)<input id="videoFile" type="file" accept="video/mp4,video/webm,video/quicktime" required></label><button>Enviar para a biblioteca</button></form>'+videos.map(v=>'<article class="card"><button data-preview="'+esc(v.id)+'">'+esc(v.name)+'</button> <button class="danger" data-delete-video="'+esc(v.id)+'">Apagar vídeo</button></article>').join('')+'<div id="player"></div>';$('upload').onsubmit=action(upload);return}
if (tab === 'Calendário') {
  $('app').innerHTML = '<section class="panel"><label>Mês<input id="month" type="month"></label><div id="days"></div></section>';
  $('month').value = today().slice(0,7);
  const render = () => {
    const month = $('month').value;
    if (!month) { $('days').textContent = 'Selecione um mês.'; return; }
    const first = new Date(month+'-01T12:00:00Z');
    const days = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    const calendar = Array.from({length:days},(_,i)=>{
      const key = month+'-'+String(i+1).padStart(2,'0');
      return `<div class="calendar-day ${key===today()?'is-today':''}"><strong>${i+1}</strong>${posts.filter(post=>post.publish_date===key).map(post=>`<button data-id="${esc(post.id)}" title="${esc(post.title)}">${esc(post.title)}</button>`).join('')}</div>`;
    });
    $('days').innerHTML = '<div class="calendar">'+['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(day=>'<div class="weekday">'+day+'</div>').join('')+'<div></div>'.repeat(first.getUTCDay())+calendar.join('')+'</div>';
  };
  $('month').onchange = render;
  render();
  return;
}
if (tab === 'Visão geral') {
  const upcoming = posts.filter(post=>post.publish_date>=today()).sort((a,b)=>(a.publish_date+a.publish_time).localeCompare(b.publish_date+b.publish_time));
  const counts = [['Rascunhos',posts.filter(p=>p.status==='draft').length],['Aprovados',posts.filter(p=>p.status==='approved').length],['Vídeos na biblioteca',videos.length]];
  $('app').innerHTML = bufferPanel()+`<div class="metrics">${counts.map(([label,count])=>`<article class="card"><span class="muted">${label}</span><div class="n">${count}</div></article>`).join('')}</div>
   <div class="dashboard-grid"><section class="panel"><div class="row"><h2>Próximas pautas</h2><button class="secondary" data-tab="Calendário">Calendário</button></div>${list(upcoming.slice(0,5))}</section>
   <section class="panel"><div class="row"><h2>Pendências</h2><button class="secondary" data-tab="Automação">Ver tarefas</button></div>${taskRows(5)}</section></div>`;
  return;
}
$('app').innerHTML = '<section class="panel">'+list(posts.filter(p=>['approved','draft'].includes(p.status)))+'</section>';
}
async function selectPreview(post) {
  const stage = $('previewStage');
  const caption = $('previewCaption');
  const video = videos.find(item => item.id === post.video_id);
  if (!stage || !caption || !video) return;
  for (const button of $('app').querySelectorAll('[data-select-preview]')) {
    button.setAttribute('aria-pressed',String(button.dataset.selectPreview===post.id));
  }
  stage.dataset.post = post.id;
  stage.innerHTML = '<p role="status">Carregando vídeo…</p>';
  caption.innerHTML = `<div class="preview-title">
    <span class="pill status-${esc(post.status)}">${esc(states[post.status] || post.status)}</span><h2>${esc(post.title)}</h2>
    <p class="muted">${esc(video.name)}</p>
  </div><h3>Legenda</h3><p class="preview-text">${esc(post.caption?.trim() || 'Ainda sem legenda.')}</p>
  <div class="preview-actions"><button class="primary" data-tiktok-draft="${esc(video.id)}">Enviar rascunho ao TikTok</button>
  <button class="secondary" data-id="${esc(post.id)}">Editar post</button>
  ${post.caption?.trim()? `<button class="secondary" data-copy="${esc(post.id)}">Copiar legenda</button>`:''}
  <button class="secondary" data-download="${esc(video.id)}">Baixar vídeo</button></div>`;
  try {
    const {signedUrl} = await api('preview?id='+encodeURIComponent(video.id));
    if (stage.dataset.post !== post.id || !stage.isConnected) return;
    const player = document.createElement('video');
    player.src = signedUrl;
    player.preload = 'metadata';
    player.controls = true;
    player.playsInline = true;
    player.setAttribute('aria-label','Prévia de '+post.title);
    stage.replaceChildren(player);
  } catch {
    if (stage.dataset.post === post.id) stage.textContent = 'Não foi possível carregar o vídeo. Selecione-o novamente para tentar.';
  }
}
async function upload(){let f=$('videoFile').files[0];if(!f||f.size>50*1024*1024)throw Error('Selecione um vídeo de até 50 MB.');await api('upload?name='+encodeURIComponent(f.name),{method:'POST',headers:{'Content-Type':f.type},body:f});await refresh();show('Biblioteca');notify('Vídeo salvo.')}
function editor(p){editing=p;$('title').textContent=p?'Revisar publicação':'Criar post';const fields=[['title','Título'],['bible_reference','Referência bíblica'],['script','Roteiro'],['reflection','Reflexão'],['prayer','Oração'],['caption','Legenda']];$('app').innerHTML='<form id="edit" class="card">'+fields.map(([k,l])=>'<label>'+l+'<textarea name="'+k+'" '+(k==='title'?'required':'')+'>'+esc(p?.[k])+'</textarea></label>').join('')+'<label>Vídeo<select name="video_id"><option value="">Selecionar depois</option>'+videos.map(v=>'<option value="'+esc(v.id)+'" '+(v.id===p?.video_id?'selected':'')+'>'+esc(v.name)+'</option>').join('')+'</select></label><label>Data<input name="publish_date" type="date" required value="'+esc(p?.publish_date||today())+'"></label><label>Horário de Brasília<input name="publish_time" type="time" required value="'+esc(p?.publish_time?.slice(0,5)||'19:00')+'"></label><button>Salvar rascunho</button> <button value="approve">Salvar e aprovar</button>'+ (p ? ' <button type="button" class="danger" data-delete-post="'+esc(p.id)+'">Apagar post</button>' : '') +'</form>';if(p&&!['draft','approved'].includes(p.status)){for(const el of $('edit').elements)if(!el.dataset.deletePost)el.disabled=true;return}
$('edit').onsubmit=action(async ev=>{const row=Object.fromEntries(new FormData($('edit')));row.video_id ||= null;const approved=ev.submitter?.value==='approve';if(approved&&(!row.video_id||!row.caption.trim()))throw Error('Selecione o vídeo e revise a legenda antes de aprovar.');row.status=approved?'approved':'draft';row.approved_at=approved?new Date().toISOString():null;if(p){row.id=p.id;row.updated_at=p.updated_at}await api('posts',{method:'POST',body:JSON.stringify(row)});await refresh();show('Aprovações');notify('Conteúdo salvo.')})}
$('nav').onclick=e=>{const tab=e.target.closest('[data-tab]')?.dataset.tab;if(tab)show(tab)};
$('newPost').onclick=()=>show('Criar post');
$('app').addEventListener('click',async e=>{try{
 const deleteButton=e.target.closest('[data-delete-post],[data-delete-video]');
 if(deleteButton){
   if(deleteButton.disabled) return;
   const post=posts.find(item=>item.id===deleteButton.dataset.deletePost);
   const video=videos.find(item=>item.id===deleteButton.dataset.deleteVideo);
   if(!post&&!video) return;
   if(!window.confirm('Apagar "'+(post?.title || video?.name)+'" da ROVIX?')) return;
   deleteButton.disabled=true;
   try {
     await api(post?'posts/delete':'videos/delete',{method:'POST',body:JSON.stringify(post?{id:post.id,updated_at:post.updated_at}:{id:video.id})});
     await refresh();
     show(post?'Aprovações':'Biblioteca');
     notify(post?'Post apagado da ROVIX.':'Vídeo apagado da biblioteca.');
   } finally {deleteButton.disabled=false}
   return;
 }
 const selected = e.target.closest('[data-select-preview]')?.dataset.selectPreview;
 if(selected){const post=posts.find(item=>item.id===selected);if(post)await selectPreview(post);return}
 if (e.target.closest('[data-buffer-refresh]')) {
   const current = view;
   await refresh();
   if (view === current) show(current);
   return;
 }
 const tab=e.target.closest('[data-tab]')?.dataset.tab;
 if(tab){show(tab);return}
 if (e.target.dataset.tiktokDraft) {
   const button = e.target;
   if (button.disabled) return;
   button.disabled = true;
   notify('Consultando envio ao TikTok…');
   try {
     const {status} = await api('tiktok/draft',{method:'POST',body:JSON.stringify({videoId:button.dataset.tiktokDraft})});
     const messages = {
       SEND_TO_USER_INBOX:'Rascunho entregue. Abra as notificações no aplicativo TikTok para continuar.',
       PUBLISH_COMPLETE:'O TikTok confirmou a publicação.',
       PROCESSING_UPLOAD:'O TikTok está processando o vídeo. Clique no botão novamente para consultar.'
     };
     notify(messages[status] || 'Status no TikTok: '+status);
   } finally {
     button.disabled = false;
   }
   return;
 }
 if(e.target.dataset.copy){const p=posts.find(p=>p.id===e.target.dataset.copy);await navigator.clipboard.writeText(p.caption);notify('Legenda copiada.');return}
 if(e.target.dataset.download){const v=videos.find(v=>v.id===e.target.dataset.download);const {signedUrl}=await api('preview?id='+encodeURIComponent(v.id)+'&download=1');const link=document.createElement('a');link.href=signedUrl;link.download=v.name;link.click();return}
if(e.target.dataset.id)editor(posts.find(p=>p.id===e.target.dataset.id));if(e.target.dataset.preview){const v=videos.find(v=>v.id===e.target.dataset.preview);const {signedUrl}=await api('preview?id='+encodeURIComponent(v.id));const player=document.createElement('video');player.controls=true;player.src=signedUrl;$('player').replaceChildren(player)}}catch(error){notify(error.message)}});
async function enter(u){user=u;await refresh();document.body.className='logged-in';show('Visão geral')}
$('loginForm').onsubmit=action(async()=>{$('error').textContent='Entrando…';const {token}=await api('login',{method:'POST',body:JSON.stringify({username:$('email').value.trim(),password:$('pass').value})});sessionStorage.setItem(sessionKey,token);$('pass').value='';await enter('admin')});
$('logout').onclick=action(async()=>{try{await api('logout',{method:'POST'})}finally{sessionStorage.removeItem(sessionKey);location.reload()}});
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
if(Speech){const mic=document.createElement('button');mic.textContent='Comando de voz';mic.type='button';document.querySelector('header').append(mic);mic.onclick=()=>{const speech=new Speech();speech.lang='pt-BR';speech.onresult=e=>{const norm=x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const cmd=norm(e.results[0][0].transcript);const tab=tabs.find(t=>cmd.includes(norm(t)));if(tab)show(tab);else notify('Diga o nome de uma seção, por exemplo: abrir calendário.')};speech.onerror=()=>notify('Microfone indisponível. Use o menu para navegar.');speech.start()}}
if(sessionStorage.getItem(sessionKey))enter('admin').catch(e=>{$('error').textContent=e.message});