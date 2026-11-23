# 0044 — Contas cripto e redes

Status: código concluído em 2026-11-23. Validação e aprovação do desenvolvedor pendentes.

## Contexto

Hoje cripto e fiat convivem na mesma conta: saldo por `(financialAccountId, assetCode)` em `FinancialAccountAsset`, e um único `assetCode` por lado de transação. Isso não distingue o mesmo ativo em redes diferentes (ex.: USDC em Ethereum vs Solana), nem modela taxa de movimentação entre redes. Decisões do usuário:

- **Cripto vira tipo de conta próprio (`CRYPTO`)**; contas fiat deixam de aceitar ativos cripto e vice-versa. Nada legado: schema, dados, código, docs e cache local migrados de uma vez.
- **Rede é entidade compartilhada, só nome**, curada como instituição (usuário propõe, admin aprova/rejeita/mescla). Sem tokens por rede.
- **Saldo por `(conta, ativo, rede)`**; mover entre redes é transferência com taxa.
- Migração: saldos existentes recebem a **rede nativa do ativo** (tabela fixa); contas mistas **mantêm o fiat e uma conta CRYPTO sem nome por (usuário, instituição) agrega todo o cripto**; contas só-cripto viram `CRYPTO` no lugar.

## Premissas (a confirmar na aprovação)

- Cotação (`AssetQuoteSnapshot`) continua por ativo, independente da rede.
- Contas `CRYPTO`: sem rendimento, sem cartão, sem rewards, sem open-finance (já eram fiat-only); cripto continua registrada manualmente.
- Taxa em ativo diferente do principal debita a **conta de origem**; por isso uma taxa cripto exige origem `CRYPTO`.
- `AGENTS.md` pede plano numerado: criar `plans/NNNN-crypto-accounts-and-networks.md` (número 0044, o próximo livre) como primeiro commit e movê-lo para `done/` ao fim.

## Modelo de dados (`packages/sql/src/prisma/contract.prisma`)

1. **`CryptoNetwork`**: `id`, `name` (≤100), `normalizedName`, `status` (`PENDING|APPROVED|REJECTED|REJECTED_PRIVATE`), `version`, `userId?` (proponente até aprovar), timestamps. Sem `LEGACY_PRIVATE`. Índice único `(userId, normalizedName)` como em `FinancialInstitution`.
2. **`CryptoNetworkProposal`** (`kind` `NEW|UPDATE|MERGE`, `status` `PENDING|APPROVED|REJECTED|ASSOCIATED|SUPERSEDED`, `baseVersion`, `payload`, `reason`, reviewer, `reviewedAt`) e **`CryptoNetworkReviewAudit`**. Notificações reutilizam `AppNotification` com tipos novos `NETWORK_REVIEW` / `NETWORK_REVIEW_RESULT`.
3. `FinancialAccountType` ganha `CRYPTO`.
4. **Holdings cripto separados** (chave sem nulos): `CryptoAccountHolding(financialAccountId, assetCode, networkId)` PK composta, FKs para `Asset` e `CryptoNetwork`. `FinancialAccountAsset` passa a ser **somente fiat** (trigger/CHECK: conta ≠ `CRYPTO`, `Asset.kind='FIAT'`).
5. **Ledger**: `BalanceAdjustment.networkId?`; `Transaction.originNetworkId?` e `destinationNetworkId?`; taxas JSON ganham `networkId` (obrigatório quando o ativo é cripto). Regra por trigger deferred: `networkId` presente ⇔ conta é `CRYPTO`. Índice único de `BalanceAdjustment` passa a `(userId, financialAccountId, assetCode, networkId, date)` com `NULLS NOT DISTINCT`. `FinancialAccountYield` não muda (fiat-only).
6. `FinancialInstitution.accountTypes`: aceita `CRYPTO` (atualizar CHECK/validação); a migração adiciona `CRYPTO` às instituições que passam a ter conta cripto (lista vazia = todos os tipos, não muda).

## Migração (duas migrations, só via `migration plan`; nunca contra banco remoto)

`ALTER TYPE ... ADD VALUE` não é utilizável na mesma transação, então:

- **A `..._crypto_networks`**: enum `CRYPTO`, tabelas de rede/proposta/audit, semente de redes `APPROVED` (Bitcoin, Ethereum, Solana, Polygon, BNB Chain, Arbitrum, Optimism, Base, Avalanche, Tron, Litecoin, XRP Ledger, Cardano, Dogecoin, Polkadot…).
- **B `..._crypto_accounts` (`rawSql` + `cutover.sql`, uma transação, padrão de `20261105T1246_multi_asset_wallet_final`)**:
    1. Tabela fixa ativo→rede nativa (BTC→Bitcoin, ETH→Ethereum, SOL→Solana, …; tokens sem rede nativa, ex. USDC/USDT, → Ethereum). Ativo cripto sem entrada **aborta** listando os códigos (sem "rede desconhecida").
    2. Por usuário+instituição com cripto: conta só-cripto → `type='CRYPTO'`; conta mista → cria/reaproveita uma conta `CRYPTO` sem nome (mesma instituição, mesmo dono) e move para ela holdings, `BalanceAdjustment`, lados de `Transaction` e `LoanPayment`/outros vínculos em ativo cripto. Transação que fica com lados em contas diferentes (ex.: BTC→BRL na mesma conta) passa a ser transferência entre as duas contas.
    3. Preenche `networkId` em ajustes, transações e taxas; popula `CryptoAccountHolding`; remove cripto de `FinancialAccountAsset`.
    4. Taxa cripto cuja origem não é conta `CRYPTO` após a divisão: **aborta** com relatório (não adivinhar).
    5. Cria constraints/índices/triggers novos, derruba os antigos; recria views dependentes (sem CASCADE); pós-check de que não sobrou cripto em conta fiat nem `networkId` nulo em cripto.
    6. Atualiza `accountTypes` das instituições; recalcula derivados (snapshots de saldo/dashboard) se existirem.
- `bun run export` em `packages/sql` para regenerar `out/`; snapshots/`ops.json` pelo tooling.

## Backend

- **Novo módulo `networks`** (`application/domain/infra/tests`), cópia simplificada de `accounts/application/universal-institutions.ts`: `proposeNetwork`, `reviewNetworkProposal` (lock `FOR UPDATE`, `assertInstitutionReview` generalizado ou reutilizado, audit, notificação, outbox `network.reviewed`), `resolveNetwork` (resolve-ou-propõe, base em `resolve-financial-institution.ts`), limite de 20 pendentes, auto-aprovação para admin. `ASSOCIATE` (mesclar) reaponta `CryptoAccountHolding`, `BalanceAdjustment`, `Transaction` e taxas JSON. `normalizeFinancialInstitutionName` movido para `shared/domain` e reutilizado.
- `NetworksController` (`/crypto-networks`): catálogo, propor/editar/mesclar, fila de revisão admin (`requireAdmin`), contagem pendente, candidatos a mescla; DTOs TypeBox com `response:`; `backend-endpoint-sdk` skill (export OpenAPI → `bun run generate`).
- **Razão**: reescrever `monetary-balances-sql.ts` com a chave `(accountId, assetCode, networkId)` em duas partes (fiat com `networkId` nulo e cripto), mesmo formato de saída acrescido de `networkId`. Ajustar `get-financial-account-balances.ts`, `get-monetary-balances-at-dates.ts`, `account-holdings.ts` (`saveAccountHoldings` valida tipo da conta × tipo do ativo e exige rede em cripto), `account-assets.ts`, `balance-adjustment-reconciliation.ts`, `yield-movements-sql.ts`, `list-financial-account-options.ts`, `AccountsController` (`HoldingDTO` + `networkId`; criar conta `CRYPTO`), `BalanceAdjustmentsController`.
- **Transações**: `TransactionsController`, `financial-money.ts`, `financial-fees.ts`, imports e sync (`SyncController`) passam `networkId` por lado e por taxa; validar rede aprovada/visível ao usuário; origem=destino permitido só em conta `CRYPTO` com redes diferentes (transferência entre redes) e exigindo taxa quando houver. Fiat nunca recebe rede; cripto sempre.
- Demais consumidores: dashboard (`load-dashboard-data`, `dashboard-*-context`), `asset-quote-refresh`, `account-transfers` (snapshot/move), loans/recorrência/cartões (rejeitar `CRYPTO`), `DataSharesDTO`/`transport-contracts.ts`, `payment-preferences`, `account-default-eligibility`, `notifications`, `institution-countries`.
- Elegibilidade: `CRYPTO` fora de padrões de pagamento, cartão, empréstimo, rendimento.

## Frontend

- `lib/account-types.ts` (+ `financial-account.ts`, `can-create-for.ts`, `share-labels.ts`): opção "Cripto"; seletores de conta filtram por tipo.
- `lib/account-assets.ts`, `balance-adjustment.ts`, `dataService.ts`: chave `(assetCode, networkId)` em agrupamentos, `assetBalance`, extrato e reconstrução com taxas.
- Formulários: `BalanceAdjustmentForm`, `CreateTransactionDialog`, `EditTransactionForm`, `TransactionDetailsFields`, `FinancialFeeFields/Row`, imports/recorrência onde aplicável: seletor de rede (`NetworkPicker`, mesmo padrão de `InstitutionPicker`) aparece só para ativos cripto/contas `CRYPTO`; transferência entre redes na mesma conta.
- Exibição: `AccountAssetBreakdown`, `FinancialAccountCard`, statement dialog e CSV mostram rede junto do ativo.
- Curadoria: `routes/admin/networks/` (catálogo + fila de revisão, copiando `InstitutionCatalog`/`InstitutionReviewQueue`/`InstitutionProposalRow`, só nome), card em `AdminPage.tsx`, `mobile-tabs.ts`, `MobileAppShell.tsx`; entrada "Rede" no hub de sugestões; `settings/InstitutionNotifications` trata os tipos novos.
- Cache/offline: `localMeta` chave `network-catalog`, operação `network` em `mutation-cache.ts` + `query-tags.ts`; **bump do schema do IndexedDB local** limpando/ressincronizando dados de conta antigos (sem leitor de formato antigo). Strings em pt-BR hardcoded (não existe `frontend/src/i18n/` ainda).
- Rodar skills `tanstack-route-files` e, ao fim, `ui-screenshot-validation` (desktop + mobile).

## Docs

`docs/business-rules.md`: conta `CRYPTO` e ativos por tipo (linhas ~25, 345-347, 381, 133), seção "Redes cripto" (curadoria, saldo por rede, taxa entre redes), mesclagem; `docs/engineering-rules.md` (~270): chave de saldo com rede e holdings separados.

## Ordem de execução (worktree `task-worktree`, commits atômicos, sem push)

1. Plano em `plans/`. 2. Contrato + migrations A/B + testes de migração. 3. Módulo `networks` + endpoints + SDK. 4. Razão/transações/imports/sync no backend. 5. Frontend base (tipos, cache, dataService). 6. Formulários e exibição. 7. Admin/curadoria. 8. Docs; plano → `plans/done/`. Hooks do pre-commit validam; erros pré-existentes em commit `fix(...)` separado. Cada fase delegável a subagentes com arquivos disjuntos (backend ledger, networks module, frontend), integrando eu mesmo.

## Verificação

- `packages/sql/tests/`: novo teste de migração com fixture de DB descartável contendo: conta só-cripto, conta mista (BRL+BTC+USDC), transação BTC→BRL na mesma conta, taxa cripto, ajuste de saldo, ativo sem rede mapeada (deve abortar), taxa cripto com origem fiat (deve abortar). Asserts: nenhuma conta fiat com cripto, todo cripto com rede, saldos por ativo idênticos antes/depois (somados entre contas divididas).
- Integração (`bun run test:integration`, runner descartável): ciclo propor→aprovar/rejeitar/mesclar rede; saldo por rede; transferência entre redes com taxa; rejeição de rede em fiat e de cripto sem rede; atualizar `multi-asset-wallet.integration.test.ts` e `balance-adjustments.integration.test.ts`.
- Frontend: testes de `account-assets`, `mutation-cache`, `mobile-tabs`, offline do catálogo; validação visual com screenshots.
- Pré-merge: type-check e build dos pacotes afetados; nenhuma migração rodada em banco remoto.

## Progresso

- [x] 1. Plano
- [x] 2. Contrato + migrations A/B + teste de migração
- [x] 3. Módulo `networks` + endpoints + SDK
- [x] 4. Razão, transações, imports e sync no backend
- [x] 5. Frontend base (tipos, cache, dataService)
- [x] 6. Formulários e exibição
- [x] 7. Admin e curadoria de redes
- [x] 8. Docs; plano para `plans/done/`

## Pendências para validação do desenvolvedor

- Rodar a migração `crypto_accounts` contra uma cópia dos dados reais: ela aborta com relatório se houver ativo cripto sem rede nativa mapeada, origem que debita cripto e fiat juntos, cripto em cartão/rewards ou várias contas mistas da mesma instituição com ajustes cripto.
- `DataShareResourceType` não tem tipo `CRYPTO`: contas cripto só são compartilhadas por regras "Tudo", instituição ou entidade (exigiria migração própria).
- Conta `CRYPTO` transferida a outro usuário com rede ainda `PENDING` deixa a rede invisível ao destinatário.
- A fixture dos testes (`installContractFixture`) não instala os triggers de denominação; os testes cobrem as regras na camada de aplicação e o teste de migração cobre os triggers.
- Validação visual feita com fixtures mockadas, sem a pilha completa; o runner `test:integration` não rodou aqui (exige RabbitMQ), os testes novos foram rodados contra Postgres descartável.
- O IndexedDB local foi para a versão 19 e descarta as linhas sincronizadas (`user:`); o próximo sync as recarrega.
