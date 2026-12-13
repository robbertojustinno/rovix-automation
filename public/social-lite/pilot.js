const statusNames = {
  scheduled: 'Agendada',
  publishing: 'Publicando',
  published: 'Publicada',
  cancelled: 'Cancelada',
  failed: 'Falhou',
  uncertain: 'Verificar no Instagram',
};

let pilotSession = {};
let pendingId;
let busy = false;
let editingId;

async function api(path, options) {
  const response = await fetch(path, { cache: 'no-store', ...options });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw new Error(data?.error || 'O serviço está indisponível.');
  return data;
}

function setFeedback(message) {
  $('feedback').textContent = message;
}

async function refreshPosts() {
  const posts = await api('/api/posts');
  $('posts').replaceChildren();
  if (!posts.length) {
    const item = document.createElement('li');
    item.textContent = 'Nenhuma publicação agendada.';
    $('posts').append(item);
  }
  for (const post of posts) {
    const item = document.createElement('li');
    const date = new Date(post.scheduled_at * 1000).toLocaleString('pt-BR');
    item.textContent = [date, statusNames[post.status], post.caption, post.last_error].filter(Boolean).join(' · ');
    if (post.status === 'scheduled') {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'secondary';
      cancel.textContent = 'Cancelar agendamento';
      cancel.onclick = async () => {
        cancel.disabled = true;
        try {
          await api('/api/posts/' + encodeURIComponent(post.id) + '/cancel', { method: 'POST' });
          await refreshPosts();
        } catch (error) {
          setFeedback(error.message);
          cancel.disabled = false;
        }
      };
      if (post.attempts === 0 && pilotSession.connected) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'secondary';
        edit.textContent = 'Editar';
        edit.onclick = () => {
          editingId = post.id;
          $('editCaption').value = post.caption;
          const time = new Date(post.scheduled_at * 1000);
          const local = new Date(time.getTime() - time.getTimezoneOffset() * 60_000);
          $('editTime').value = local.toISOString().slice(0, 16);
          $('editFeedback').textContent = '';
          $('editPost').hidden = false;
          $('editCaption').focus();
        };
        item.append(' ', edit);
      }
      item.append(' ', cancel);
    }
    $('posts').append(item);
  }
}

async function refreshSession() {
  pilotSession = await api('/api/session');
  const { configured, authenticated, connected, username, selfService } = pilotSession;
  $('connection').textContent = connected && username ? 'Instagram · @' + username : connected ? 'Instagram · Conta conectada' : 'Instagram · Desconectado';
  $('connect').disabled = !configured;
  $('connect').hidden = connected;
  $('disconnect').hidden = !connected;
  $('logout').hidden = !authenticated;
  $('queue').hidden = !authenticated;
  $('schedule').disabled = !connected || busy;
  $('mode').textContent = !configured ? 'Conexão com o Instagram indisponível no momento. Você pode salvar rascunhos locais.' :
    connected ? 'Conta conectada. Já pode agendar sua publicação.' :
      selfService ? 'Conecte sua conta profissional e agende sua primeira publicação.' :
        'Piloto em validação. A conexão está disponível para a conta de teste.';
  const profiles = selfService ? await api('/api/instagram/selection') : [];
  const selection = $('selectAccount');
  if (profiles.length) {
    const accounts = $('sharedAccounts');
    accounts.replaceChildren(new Option('Selecione o perfil', ''));
    for (const profile of profiles) accounts.add(new Option('@' + profile.username, profile.externalId));
    $('connect').hidden = true;
  }
  selection.hidden = !profiles.length;
  if (authenticated) await refreshPosts();
}

function getMedia() {
  if (!file || !ready) return null;
  if (!img) return file;
  return new Promise(resolve => $('preview').toBlob(resolve, 'image/jpeg', 0.92));
}

$('post').addEventListener('input', () => { pendingId = undefined; });
$('media').addEventListener('change', () => { pendingId = undefined; });
$('post').onsubmit = async event => {
  event.preventDefault();
  if (!pilotSession.connected || busy) return;
  const time = Math.floor(new Date($('date').value).getTime() / 1000);
  if (!Number.isFinite(time) || time <= Date.now() / 1000) return setFeedback('Escolha um horário futuro.');
  busy = true;
  $('schedule').disabled = true;
  setFeedback('Enviando a mídia e salvando o agendamento…');
  try {
    const media = await getMedia();
    if (!media) throw new Error('Escolha e confira a mídia antes de agendar.');
    if (media.size > 25 * 1024 * 1024) throw new Error('A mídia pode ter até 25 MB.');
    pendingId ??= crypto.randomUUID();
    const body = new FormData();
    body.set('id', pendingId);
    body.set('media', media, img ? 'foto.jpg' : file.name);
    body.set('scheduled_at', String(time));
    body.set('caption', $('caption').value);
    await api('/api/posts', { method: 'POST', body });
    pendingId = undefined;
    $('post').reset();
    $('media').onchange();
    setFeedback('Publicação agendada no Instagram.');
    await refreshPosts().catch(() => {});
  } catch (error) {
    setFeedback(error.message);
  } finally {
    busy = false;
    $('schedule').disabled = !pilotSession.connected;
  }
};

$('closeEditor').onclick = () => { $('editPost').hidden = true; };
$('editPost').onsubmit = async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  try {
    await api('/api/posts/' + encodeURIComponent(editingId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        caption: $('editCaption').value,
        scheduled_at: Math.floor(new Date($('editTime').value).getTime() / 1000),
      }),
    });
    $('editPost').hidden = true;
    await refreshPosts();
  } catch (error) {
    $('editPost').hidden = false;
    $('editFeedback').textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

$('connect').onclick = () => { location.href = '/api/instagram/login'; };
$('disconnect').onclick = async () => {
  if (!confirm('Desconectar o Instagram e cancelar as publicações agendadas desta conta?')) return;
  try {
    await api('/api/instagram/disconnect', { method: 'POST' });
    await refreshSession();
  } catch (error) {
    setFeedback(error.message);
  }
};
$('logout').onclick = async () => {
  try {
    await api('/api/logout', { method: 'POST' });
    await refreshSession();
  } catch (error) {
    setFeedback(error.message);
  }
};
$('refresh').onclick = () => refreshPosts().catch(error => setFeedback(error.message));

const callback = new URL(location.href).searchParams.get('instagram');
const connectionMessages = {
  sessao: 'A sessão de conexão expirou ou não voltou no mesmo navegador. Clique em Conectar Instagram e conclua a operação na mesma janela.',
  configuracao: 'A configuração do app na Meta está indisponível.',
  negado: 'A Meta informou que o acesso foi negado ou cancelado.',
  'meta-retorno': 'A Meta retornou sem um código de autorização.',
  'meta-tempo': 'A Meta demorou demais para responder à validação do login.',
  'meta-rede': 'O Social Lite não conseguiu se comunicar com a Meta para validar o login.',
  'meta-resposta': 'A Meta retornou uma resposta inesperada ao validar o login.',
  'meta-credencial': 'A Meta recusou a credencial do aplicativo ROVIX Social Lite.',
  'meta-redirecionamento': 'A Meta recusou a URL de retorno do Social Lite.',
  'meta-codigo-rejeitado': 'A credencial do app está válida, mas a Meta recusou este código de acesso. Inicie uma nova conexão.',
  'meta-codigo': 'A Meta não aceitou a troca do código de autorização.',
  'meta-token': 'O Social Lite não conseguiu validar o token emitido pela Meta.',
  'meta-validade': 'O token da Meta não informou uma validade futura.',
  'meta-permissoes': 'O token da Meta não incluiu as permissões de perfil e publicação.',
  'meta-portfolio': 'A Meta não retornou o portfólio empresarial selecionado.',
  'meta-contas': 'A Meta não retornou a lista de contas compartilhadas.',
  'nenhuma-conta': 'Selecione uma conta profissional do Instagram no portfólio correto e confirme o acesso para publicar.',
  'selecao-expirada': 'O tempo para escolher a conta terminou. Clique em Conectar Instagram e tente novamente.',
  'conta-fora-do-piloto': 'A conta profissional selecionada não corresponde à conta do piloto.',
  'sessao-local': 'A conexão não foi gravada no Social Lite.',
};
if (callback && Object.hasOwn(connectionMessages, callback)) {
  const feedback = $('connectionFeedback');
  feedback.textContent = connectionMessages[callback];
  feedback.hidden = false;
}
if (callback) history.replaceState(null, '', '/');
refreshSession().catch(error => { $('mode').textContent = error.message; });
