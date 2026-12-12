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

## Etapas estimadas (não compromissos)
Interface e editor: 3–5 dias; autenticação e OAuth: 4–7 dias; mídia e fila: 4–7 dias; testes e piloto: 5–10 dias. Revisão externa Meta pode ampliar o prazo. Cobrança fica para depois do piloto.
