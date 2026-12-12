# ROVIX Social Lite

MVP independente, sem alteração de produção e sem contratação de infraestrutura. Piloto com uma conta Instagram profissional autorizada; nenhuma publicação real antes de autorização da titular.

## Arquitetura
- Interface estática responsiva, editor Canvas no navegador (sem IA), upload de foto/vídeo, legenda e calendário.
- API separada: OAuth oficial Meta, sessão segura, tokens criptografados no servidor, isolamento por tenant. Nunca solicitar token manual ao cliente.
- Armazenamento privado de mídia e URL temporária para publicação; banco persistente separado; não usar disco efêmero como fila.
- Worker/cron com lease transacional, estados draft/scheduled/publishing/published/failed/uncertain, retentativas limitadas e reconciliação antes de repetir publicação incerta.
- Guardar horários UTC e exibir America/Sao_Paulo no piloto. Não depender de navegador aberto.

## Reuso
A branch feature/orpheus-social-agent-v1 contém portal-api/orpheus-agent.mjs, com publicação Meta, agendamento e retentativas. A configuração Meta é global via ambiente; não copiar essa configuração para multiusuário. Reutilizar apenas lógica revisada, sem tokens ou dados de produção.

## Critérios de lançamento
1. Conectar e desconectar via OAuth sem copiar tokens; validar permissões e revisão Meta.
2. Criar, editar, cancelar e agendar posts no celular; foto e vídeo validados conforme API.
3. Publicar com navegador fechado; sobreviver a reinício, sem duplicação, com histórico e erro acionável.
4. Testar isolamento entre dois usuários e revogação de acesso.
5. Confirmar cotas e custos Render, armazenamento e execução agendada antes de deploy; não contratar sem autorização.
6. Piloto autorizado e aprovado antes de divulgar ou cobrar.

## Piloto Cloudflare

A branch `rovix-social-lite` publica apenas a interface e o Worker do Social Lite. O Worker usa o banco D1 `rovix-social-lite`, o bucket R2 privado `rovix-social-lite-media` e um cron de um minuto para a fila. Um cron diário renova a autorização do piloto perto do vencimento.

O login usa Instagram Business Login. Para habilitar o piloto, use um app Meta do Social Lite com o produto Instagram e cadastre `https://rovix-social-lite.robbertojustinno.workers.dev/api/instagram/callback` em Business login settings. No Worker, configure `META_IG_APP_ID` e `META_IG_APP_SECRET` (as credenciais Instagram em Business login settings) e `LITE_PILOT_USERNAME` (usuário profissional autorizado, sem @). O deploy inicializa `LITE_DATA_KEY` quando a chave ainda não existe. A rotação dessa chave exige preservar a capacidade de decifrar os tokens existentes.

O piloto aceita fotos renderizadas em JPEG e vídeos MP4 de até 25 MB, enviados como Reels. Um teste que publique no perfil requer a autorização da titular e uma mídia de teste escolhida para o piloto. Para usar contas de clientes, conclua a revisão aplicável na Meta.
