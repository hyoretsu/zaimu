# Transferência compartilhada entre pessoas (conta de origem de outra pessoa)

## Context

No diálogo "Editar transação" (TRANSFER), "Conta de origem" só lista contas do mesmo dono da conta de destino
(`sameOwnerRows` em `EditTransactionForm.tsx:244-276`). O usuário quer escolher uma conta de outra pessoa que
compartilhou com ele (permissão de edição) e que a transferência seja **um registro lógico compartilhado**:
editar um lado reflete no outro, e se o compartilhamento acabar os dois continuam ligados, mostrando só o
nome da pessoa (sem a conta).

Hoje o modelo já tem a forma: uma transferência entre pessoas são dois lançamentos TRANSFER unilaterais, cada um
no extrato do seu dono, com `counterpartFinancialAccountId` apontando para a conta do outro
(`contract.prisma:1738`, branch cross-owner de `.../:id/transfer-suggestions/:counterpartId/accept`). O que falta:

1. Nenhum vínculo entre as duas linhas (só o id da conta do outro). Sem ele não há como espelhar edições.
2. `POST /` rejeita donos misturados (`resolveCreateOwner`, `ownership.ts:264-294`); o Create hoje contorna com
   dois POSTs EXPENSE + INCOME não vinculados (`CreateTransactionDialog.tsx:326-376`).
3. `PATCH /:id` e `DELETE /:id` ignoram o outro lado; PATCH nem lê `counterpartFinancialAccountId`.
4. O formulário de edição filtra por mesmo dono e não consegue salvar TRANSFER unilateral (exige destino, linhas
   665/686).

Por ser feature grande (SQL + backend + frontend + docs), o primeiro commit cria `plans/NNNN-shared-transfers.md`
(próximo número livre em `plans/`, `plans/done/`, `plans/discarded/`) com este conteúdo, e é movido para
`plans/done/` quando o código estiver completo.

## Design

**Vínculo**: nova coluna `Transaction.counterpartTransactionId VarChar(36)?` (sem FK; mesmo estilo de
`counterpartFinancialAccountId`, sobrevive a exclusão/perda de acesso). Índice parcial para busca reversa.
Não está na lista de chaves do `zaimu_ownership_guard` (`scripts/data-sharing.sql:240-242`), então o trigger
não bloqueia; confirmar no teste SQL. Linhas antigas (sugestões já aceitas) ficam sem vínculo = comportamento
atual (não espelham).

**Criação/divisão** (um helper único, p. ex. `backend/src/modules/transactions/application/cross-owner-transfer.ts`,
reaproveitando a forma de `asOneSided` em `account-transfers/application/move-financial-history.ts:22-47`):
dado TRANSFER com origem de um dono e destino de outro, grava em uma `withTransaction` duas linhas TRANSFER:

- lado origem: `userId`=dono da origem, `originFinancialAccountId`, destino nulo, `counterpartFinancialAccountId`=destino, valor/moeda de saída;
- lado destino: `userId`=dono do destino, `destinationFinancialAccountId`, origem nula, `counterpartFinancialAccountId`=origem, valor/moeda de entrada (`destinationAmount`/`destinationCurrency`);
- `counterpartTransactionId` cruzado nas duas; tags/descrição/data/hora iguais; `isHidden` e tags ficam por dono depois.
  O editor precisa de EDIT nas duas contas (já exigido por `assertBalanceAccountOwnership` com `actor`).
  Usado por: `POST /` (substitui `resolveCreateOwner` rejeitar quando TRANSFER cross-owner), `PATCH /:id` (quando a
  edição torna uma transferência própria em cross-owner, divide a linha existente mantendo seu id no lado do seu
  dono) e o branch cross-owner de accept-suggestion (passa a gravar o vínculo).

**Espelhamento no PATCH**: após atualizar a linha, se `counterpartTransactionId` existe e o ator ainda tem EDIT
na linha vinculada (`resolveAccess`, `ownership.ts:14-24`), aplicar nela `date`, `time`, `description`, e valor
(o lado correspondente: `amount`/`destinationAmount` conforme moeda). Contas só mudam no próprio lado; a conta do
outro lado nunca é editada pelo vínculo. Sem acesso → atualiza só a própria linha, sem erro. Recalcular yield/
pagamentos de cartão nas contas tocadas como o accept já faz (`TransactionsController.ts:344-358`).

**DELETE**: apaga também a linha vinculada se o ator tiver EDIT nela; caso contrário apaga só a sua e a do outro
fica unilateral (vínculo pendente, mostra só a pessoa).

**Exibição** (já existe em `TransactionListItem/index.tsx:86-135`): `counterpartOwnerName` continua vindo
mesmo sem acesso; `counterpartAccountName` fica nulo. Nada a mudar além de teste.

**Frontend**:

- `EditTransactionForm.tsx`: para TRANSFER, origem e destino passam a listar todas as contas graváveis (remove
  `sameOwnerRows` nas duas listas), rotuladas com `ownerLabel`. Em linha unilateral vinculada, o lado do
  contraparte aparece travado com o nome da pessoa (e conta, se visível) e a validação deixa de exigir o lado
  ausente quando há `counterpartFinancialAccountId`/`counterpartTransactionId`.
- `CreateTransactionDialog.tsx`: trocar os dois POSTs (326-376) por um único `POST` TRANSFER; remover rollback.
- Aviso existente de "conta de outra pessoa" (`sharedTransferOwner`) permanece e passa a dizer que a
  transferência fica vinculada nos dois extratos.
- Regenerar o SDK (skill `backend-endpoint-sdk`); sem editar `generated/`. i18n: nenhuma chave nova planejada
  (textos atuais em pt-BR hardcoded no form); se surgir enum novo, seguir regra de locales.

**Docs**: `docs/business-rules.md` (~562 e 586): transferência entre pessoas = dois lançamentos vinculados,
espelham data/hora/descrição/valor enquanto o editor tiver acesso, perda de acesso só desvincula na prática e
mostra o nome da pessoa; excluir remove os dois quando permitido.

## Arquivos principais

- `packages/sql/src/prisma/contract.prisma` + nova migration em `packages/sql/migrations/app/` (via `bun run migration:plan`; **não** aplicar em banco remoto/compartilhado) + `scripts/data-sharing.sql` só se o teste mostrar bloqueio.
- `backend/src/modules/transactions/infra/elysia/TransactionsController.ts` (POST, PATCH, DELETE, accept), novo helper `application/cross-owner-transfer.ts`, `shared/infra/elysia/transport-contracts.ts` (expor `counterpartTransactionId`).
- `frontend/src/components/transactions/CreateTransactionDialog.tsx`, `EditTransactionDialog/components/EditTransactionForm.tsx`.
- `docs/business-rules.md`.

## Testes (integração, `backend/src/modules/transactions/tests/`, runner descartável)

- Criar TRANSFER cross-owner → duas linhas vinculadas, cada uma visível no extrato do dono.
- PATCH de data/valor num lado reflete no outro; sem EDIT, só o próprio lado muda.
- Revogar compartilhamento: linha continua, `counterpartAccountName` nulo, `counterpartOwnerName` presente, PATCH não falha nem espelha.
- DELETE remove os dois (com acesso) / só o próprio (sem).
- Edição de transferência própria trocando origem para conta de outra pessoa divide em duas.
- SQL: guard não levanta `Cross-owner financial reference` para a coluna nova (`packages/sql/tests/`).
- Browser/screenshot (skill `ui-screenshot-validation`): diálogo de edição desktop e mobile mostrando contas de outra pessoa em "Conta de origem".

## Verificação

`bun run test:integration` nos módulos acima (runner sobe serviços descartáveis), build/type-check dos pacotes afetados antes de integrar (regra pré-PR), validar o diálogo no navegador. Commits atômicos por pacote
(`feat(sql)`, `feat(backend)`, `feat(frontend)`, `docs`), em worktree (`task-worktree`), integrados à `main` sem push.

## Fora de escopo

Backfill de pares já aceitos sem vínculo; espelhar tags/visibilidade (ficam por dono); transferir titularidade.

## Status

Código completo (SQL, backend, frontend, docs). Pendente de validação pelos desenvolvedores:

- Aplicar a migration `20261203T0347_transaction_counterpart_link` (não aplicada em nenhum banco compartilhado).
- Conferir visualmente o diálogo de edição (desktop e mobile) e o fluxo de criar/editar/excluir entre duas contas reais compartilhadas.
- Divisão ao editar exige a mesma moeda nas duas contas (a edição não converte valores entre moedas); criação usa os valores de cada lado.
- Transferências já aceitas antes do vínculo continuam sem espelhamento (fora de escopo: backfill).
