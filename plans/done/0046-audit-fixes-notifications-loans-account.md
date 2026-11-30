# 0046 — Correções da auditoria: notificações, sync, empréstimos, convites, importação e conta

Sete problemas independentes agrupados em quatro frentes (cada uma em seu worktree, arquivos disjuntos na medida do possível).

## Frente A — Notificações e convites de transferência (itens 1 e 4)

- [x] **A1** `GET /financial-institutions/notifications` (`InstitutionsController.ts:94`): o schema do payload não pode exigir `proposalId`. Tornar o payload uma união discriminada por `type` (`INSTITUTION_REVIEW` com `proposalId`; convite de compartilhamento; convite de transferência de conta) ou `proposalId` opcional, e garantir que um tipo desconhecido nunca derrube a lista inteira. Cobrir com teste de integração (convite + revisão na mesma lista).
- [x] **A2** Frontend: exibir os tipos de convite (compartilhamento e transferência) na lista, com ações aceitar/recusar quando já existirem endpoints; traduzir os tipos via `t()` com `defaultValue`.
- [x] **A3** Central de notificações (página/popover) com contador de não lidas no cabeçalho; marcar como lida.
- [x] **A4** Remetente de convite de transferência: listar convites enviados e permitir cancelar (endpoint de cancelamento se faltar, conforme `docs`: "Remetente pode cancelar"); banner/lista para o remetente além de `AccountTransferBanner.tsx`.
- Skills: `backend-endpoint-sdk`, `tanstack-route-files`, `ui-screenshot-validation`. i18n em todos os locales.
- Pendente: validação visual (desktop/mobile) da central de notificações e do banner do remetente; i18n não aplicável ainda (projeto sem `frontend/src/i18n`, textos em português como no restante da UI).

## Frente B — Pagamento que cobre vários períodos no sync de convidado (item 2)

- [x] **B1** `SyncController.ts:1469-1484`: a busca do lançamento por `recurrenceId + entity.date` falha para as ocorrências além da primeira. Resolver o lançamento via vínculo pagamento→ocorrências (todas as datas cobertas apontam para o mesmo lançamento), sem lançar "Ocorrência sem lançamento financeiro correspondente" nem gerar duplicata.
- [x] **B2** Teste de integração: pagamento cobrindo N períodos sincronizado no modo convidado, idempotente, sem reaparecer em previsões.

## Frente C — Exclusão de empréstimo e descarte de item de fatura (itens 3 e 5)

- [x] **C1** Backend: excluir empréstimo (com contrato, cenários, vínculos de dívida e efeitos em "Restante", previsões e planejador); regras de bloqueio/cascata documentadas em `docs/business-rules.md`.
- [x] **C2** Frontend: botão de excluir com confirmação (modal, sem `confirm`).
- [x] **C3** Importação de fatura: descartar um único item do lote (endpoint + botão); itens descartados não impedem o status "Sincronizada" da fatura.
- [x] **C4** Testes de integração para ambos.
    - Pendente: validação visual desktop/mobile (ui-screenshot-validation) do botão de excluir empréstimo e do descarte de item; projeto ainda sem i18n (textos em pt-BR fixos, como o restante da UI).

## Frente D — Conta e configurações (itens 6 e 7)

- [x] **D1** Tela "Minha conta": editar nome, trocar senha, trocar e-mail, listar/revogar sessões, excluir conta (substituir o `mailto:` de `/delete-account` por fluxo real, mantendo a rota); acessível pelas Configurações.
- [x] **D2** Configurações: ligar "Perfil" e "Segurança" à tela de conta, "Help & FAQ" a um destino real (ou remover o controle), e o toggle "Notificações push" à API (persistir preferência, reverter em erro).
- [x] **D3** i18n: o projeto ainda não adotou i18n (sem `frontend/src/i18n`), textos em pt-BR como no restante. Validação visual desktop/mobile pendente (ver relatório).

## Regras de execução

- Cada frente em worktree próprio (`task-worktree`), commits atômicos com hook, integração na `main` sem push.
- Migrações só locais/efêmeras; nada contra banco remoto.
- Ao concluir, mover este plano para `plans/done/` registrando validações pendentes.

## Validações pendentes (não concluídas)

- Capturas de tela desktop/mobile (`ui-screenshot-validation`) das Frentes C e D não foram feitas.
- `statement-reads.integration.test.ts` falhou numa rodada completa da suíte; não investigado.
- i18n: o projeto ainda não tem `frontend/src/i18n`; textos novos em pt-BR.
- "Ajuda e suporte" abre um `mailto:` provisório; o toggle de push reflete a assinatura do dispositivo (sem API de preferência por usuário).
