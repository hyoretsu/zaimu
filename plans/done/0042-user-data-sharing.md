# 0042 — Compartilhamento de dados entre usuários Zaimu

Status: código concluído em 2026-11-18. Validação e aprovação do desenvolvedor pendentes.

## Contexto

Hoje cada linha financeira pertence a um único `userId`. Esse isolamento é garantido em dois lugares: por `WHERE userId = $1` em cerca de 120 queries e pelo trigger `zaimu_ownership_guard`. Não existe forma de outra pessoa (cônjuge, sócio, contador) ver ou ajudar a manter os dados. O objetivo é permitir que um usuário compartilhe com outro usuário Zaimu:

- tudo;
- tipos de recurso (todas as contas, todos os cartões, todos os empréstimos…);
- instituições (contas, poupanças, investimentos e cartões delas);
- entidades específicas;
- tags.

Cada compartilhamento é revogável a qualquer momento, e a interface sempre deixa claro o que é meu e o que é de outra pessoa.

**Decisões já tomadas:**

- A permissão é por regra: **VIEW** ou **EDIT**.
- O convite é feito por e-mail verificado e o destinatário precisa aceitar. Qualquer um dos lados pode encerrar.
- Um **filtro de visão** global (padrão: "Meus dados") permite incluir dados compartilhados de todos ou de uma pessoa, e esse filtro vale também para os totais e o dashboard.
- As regras são **dinâmicas**: são avaliadas a cada consulta, então itens criados depois entram automaticamente.

## Modelo de dados (`packages/sql/src/prisma/contract.prisma` + migration nova)

- **`DataShare`**:
    - `id`, `ownerId`, `recipientId`;
    - `status` PENDING | ACCEPTED | DECLINED | REVOKED;
    - `createdAt`, `respondedAt`, `revokedAt`, `revokedById`.
    - Só pode existir um compartilhamento ativo (PENDING ou ACCEPTED) por par owner→recipient, garantido por índice único parcial na migration.
- **`DataShareRule`**:
    - `id`, `shareId`;
    - `scope`: ALL | RESOURCE_TYPE | INSTITUTION | ENTITY | TAG;
    - `resourceType?`: CHECKING_ACCOUNTS | SAVINGS | INVESTMENTS | CREDIT_CARDS | LOANS | BUDGETS | RECURRING;
    - `institutionId?`;
    - `entityType?`: FINANCIAL_ACCOUNT | CREDIT_CARD | LOAN | BUDGET | RECURRENCE, com `entityId?`;
    - `categoryId?` (a tag);
    - `permission` VIEW | EDIT.
    - Os CHECKs por `scope` ficam na migration.
- **Funções SQL `STABLE`, em uma migration nova.** A baseline e seu `custom-objects.ts` não são alterados. As funções são a fonte única para leitura e escrita:
    - `zaimu_shared_accounts(viewer)` → `(ownerId, accountId, canEdit)`. Cartões entram pela `financialAccountId`; tipo e instituição são resolvidos pela própria conta.
    - `zaimu_shared_loans(viewer)`, `zaimu_shared_budgets(viewer)`, `zaimu_shared_recurrences(viewer)`.
    - `zaimu_shared_tags(viewer)`, que inclui as tags filhas via `parentId`.
    - `zaimu_can_access(viewer, table, record jsonb, needEdit bool)`. Resolve o dono com `zaimu_record_owner` e checa os vínculos: uma transação é visível se a conta de origem, a conta de destino, o cartão ou a recorrência dela estiver visível, ou se tiver tag compartilhada; as linhas filhas seguem o pai.
    - Todas consideram apenas compartilhamentos `ACCEPTED`.
- **O trigger `zaimu_ownership_guard` é redefinido com `CREATE OR REPLACE` em uma migration nova.** Quando `caller <> owner_id`, a escrita passa a ser permitida se `zaimu_can_access(caller, TG_TABLE_NAME, record, true)` for verdadeiro (e, no UPDATE, também para o registro antigo). As checagens de mudança de dono e de referência cruzada entre donos continuam iguais: o destinatário nunca liga dados dele aos do dono. Fixtures de teste aplicam `sharing.sql` da migration depois do espelho `packages/sql/scripts/account-transfer-guards.sql`, que redefine o trigger.
- **Excluído do compartilhamento na v1:** dívidas (envolvem terceiros), Open Finance, importações, configurações e transferência de titularidade.

## Backend

**Novo módulo `backend/src/modules/sharing/`**, no layout `application/`, `domain/`, `infra/elysia/`, `tests/`, seguindo `account-transfers/`:

- **Endpoints:**
    - `POST /shares` (convite com e-mail e regras);
    - `GET /shares` (enviados e recebidos, com nome e e-mail da contraparte);
    - `POST /shares/:id/accept`, `POST /shares/:id/decline`;
    - `PUT /shares/:id/rules` (o dono edita as regras);
    - `DELETE /shares/:id/rules/:ruleId`;
    - `POST /shares/:id/revoke` (qualquer um dos lados).
- **Reuso:**
    - lookup de usuário com e-mail verificado de `account-transfers/application/account-transfers.ts:95`;
    - notificações via `modules/notifications` (`AppNotification`): convite, aceite, revogação e mudança de regras;
    - padrão de convite e preview de `debts/infra/elysia/debt-invitation.ts`.
- **Validações:**
    - não é possível compartilhar consigo mesmo;
    - as entidades, a instituição e a tag das regras precisam pertencer ao dono, verificado com `assertDirectOwnership`, `assertCreditCardOwnership` e `assertTagOwnership`.
- Os DTOs usam TypeBox com retorno `XxxReturn`, conforme `backend/AGENTS.md`. Os enums (status, scope, resourceType, permission) ganham chaves de tradução no frontend.

**Contexto de visão** (`backend/src/modules/auth/view-context.ts`, ao lado de `session.ts`):

- `requireViewContext(request)` lê o header `X-Zaimu-View`, com valores `own` (padrão), `all` ou `user:<ownerId>`, e retorna `{ actorId, ownerIds, includeShared }`. Valida que cada owner tem compartilhamento ACCEPTED com o ator.
- O helper `sharedScopeSql(viewerParam)` gera as CTEs e predicados reutilizáveis: `"userId" = $actor OR id IN (SELECT ... FROM zaimu_shared_accounts($actor) WHERE "ownerId" = ANY($owners))`. O mesmo helper serve para o query builder.

**Leituras.** Os módulos que passam a aceitar o contexto são accounts, creditCards (overview, `normalized-credit-book.ts`, `payment-suggestions.ts`), transactions (`list-transactions-page.ts`), loans, monthly-budgets, recurring (assinaturas e salários), dashboard (`load-dashboard-data.ts`), financial-history, account-yields e categories (tags do dono, somente leitura, para exibição).

- O padrão é o mesmo em todos: trocar `userId = $1` pelo predicado do helper quando `includeShared`. Com `own`, a query continua idêntica à de hoje.
- Toda linha de DTO de entidade raiz ganha `ownerId` e `access: "OWNER" | "EDIT" | "VIEW"`.
- Quando uma transação compartilhada aponta para uma conta não compartilhada do dono, o nome e os dados dessa conta são mascarados ("Conta não compartilhada").

**Escritas.** `ownership.ts` ganha `assertAccess(kind, id, actorId, "edit")`, que retorna o `ownerId`. Os asserts atuais passam a aceitar edição compartilhada. As criações em entidades compartilhadas gravam `userId = ownerId`.

- **Com EDIT, o destinatário pode:** criar, editar e excluir qualquer registro do dono que caia no escopo da regra, incluindo entidades raiz novas (uma regra de poupanças permite criar poupanças; uma regra de instituição, contas daquela instituição; ALL, qualquer entidade). Regras ENTITY permitem editar a entidade e criar registros filhos, mas não novas entidades raiz. Decisão do usuário em 2026-11-16.
- **Mesmo com EDIT, o destinatário não pode:** transferir titularidade, mexer em compartilhamentos, nem ligar dados dele aos do dono.
- `data-consistency.ts` continua definindo `zaimu.request_user` com o ator. O trigger decide.

**Cache e realtime:**

- `shareAffectedUserIds(ownerId)` funciona como `creditAffectedUserIds`: escritas do dono, ou do editor, invalidam os namespaces e emitem `userEventBus` para os destinatários ACCEPTED e para o dono.
- As chaves de cache de leitura incluem a visão.
- Uma revogação invalida o cache do destinatário.

**Sync e offline.** `sync/SyncController.ts` continua devolvendo só dados próprios. Dados compartilhados nunca vão para o armazenamento local nem para o modo convidado.

## Frontend

- **SDK:** é regenerado com a skill `backend-endpoint-sdk`. Os métodos `sharing` entram em `src/lib/dataService.ts` (somente remotos).
- **Filtro de visão:**
    - `useViewScopeStore` (zustand persistido por usuário) guarda `own | all | user:<id>`;
    - o cliente HTTP do `src/main.tsx` (tanstackClient) injeta o header `X-Zaimu-View`;
    - `useCacheIdentity()` em `src/lib/query-cache.ts` incorpora a visão, então todas as query keys se separam sozinhas;
    - quando a visão não é `own`, o `dataService` pula o caminho local/offline;
    - o seletor fica no topo do `AppSidebar.tsx`, junto do cartão do usuário, e no `MobileAppShell`. Só aparece quando existe algum compartilhamento ACCEPTED recebido;
    - um banner discreto avisa quando a visão inclui dados de outra pessoa.
- **"Meu x de outra pessoa":**
    - novo `src/components/sharing/OwnerBadge.tsx`, um `AppBadge` com iniciais e o nome do dono, e o ícone de olho (VIEW) ou de lápis (EDIT);
    - aplicado em `FinancialAccountCard`, `CreditCardOverviewCard`, `TransactionListItem` (`TransactionBadges.tsx`), `CreditPurchaseRow`, `LoanCard`, `BudgetItem` e nos cards do dashboard;
    - itens de terceiros também ganham uma borda lateral colorida por pessoa;
    - quando `access === "VIEW"`, as ações de edição são ocultadas (`ItemActions.tsx` e similares);
    - nos formulários de criação, as contas e cartões compartilhados aparecem agrupados por dono, e só os que têm EDIT.
- **Gestão:** `src/routes/settings/sharing/` recebe uma entrada "Compartilhamento" em `AjustesPage.tsx`, com:
    - abas "Compartilhados por mim" e "Compartilhados comigo";
    - `ShareInviteDialog`: e-mail e construtor de regras com `CustomSelect` (multi-select e busca) para tipo de escopo, recursos, instituições, entidades e tags, além de VIEW/EDIT por regra;
    - aceitar e recusar convites (reusando o padrão de `components/debt-invitations/`);
    - editar regras e revogar com `ConfirmActionButton`;
    - convites pendentes aparecem nas notificações existentes.
- Os textos ficam em pt-BR, no padrão atual, porque `src/i18n` ainda não existe. Os enums são renderizados por mapas de rótulo, nunca crus.

## Docs

- Nova seção "Compartilhamento entre usuários Zaimu" em `docs/business-rules.md`, com as regras acima: escopos, VIEW/EDIT, o que fica excluído, mascaramento, visão padrão e revogação imediata.
- Nota em `docs/engineering-rules.md` sobre `requireViewContext` e as funções `zaimu_shared_*` como fonte única.

## Etapas (um commit atômico por etapa)

1. Schema, migration, funções SQL e trigger: `feat(sql)`.
2. Módulo sharing (CRUD de convites e regras), notificações e testes de integração: `feat(backend)`.
3. View context, helper de escopo, cache e realtime: `feat(backend)`.
4. Leituras com escopo, módulo a módulo (accounts → cards → transactions → loans → budgets → recurring → dashboard), com `ownerId` e `access` nos DTOs: commits `feat(backend)` por módulo.
5. Escritas compartilhadas (`assertAccess` e criação com `userId` do dono): `feat(backend)`.
6. Regenerar o SDK, criar `dataService.sharing` e o filtro de visão (store, header, cache identity): `feat(frontend)`.
7. Página de configurações de compartilhamento: `feat(frontend)`.
8. `OwnerBadge` e ajustes de ações e formulários nas listas e no dashboard: `feat(frontend)`.
9. Docs e conclusão do plano (`plans/done/`).

## Verificação

- **Testes de integração** em `backend/src/modules/sharing/tests/`, rodando no runner descartável (`scripts/test-runner.ts`, banco efêmero). Cobrem:
    - convite, aceite, recusa e revogação;
    - visibilidade por regra (ALL, tipo de recurso, instituição, entidade, tag, incluindo itens criados depois);
    - mascaramento da conta não compartilhada;
    - VIEW recebendo 403 ou 404 ao tentar escrever, e EDIT conseguindo escrever;
    - trigger bloqueando escrita direta sem regra e referências cruzadas;
    - revogação cortando o acesso imediatamente;
    - visão `own` idêntica ao comportamento atual.
- **Testes unitários** da política de regras em `sharing/domain/*.test.ts`.
- **Manual:** dois usuários locais, convite, aceite, alternância do filtro de visão, conferência de badges e totais do dashboard, e capturas desktop e mobile com a skill `ui-screenshot-validation`.
- Type-check e build dos pacotes afetados antes de qualquer PR. Nenhuma migration é aplicada em banco remoto sem autorização.

## Progresso

- [x] 1. Schema, migration `20261118T2010_data_sharing`, funções SQL e trigger (teste `packages/sql/tests/data-sharing.integration.test.ts`).
- [x] 2. Módulo `backend/src/modules/sharing` (convites, regras, aceite, recusa, revogação, notificações) e invalidação de cache para os envolvidos.
- [x] 3. `requireViewContext` (`X-Zaimu-View`), helpers `shared-scope.ts`, `resolveAccess`/`requireEditableOwner` e asserts de propriedade aceitando EDIT compartilhado.
- [x] 4. Leituras com escopo de visão em contas, categorias, cartões, transações, empréstimos, orçamentos, recorrências e dashboard, com `ownerId`/`access` nos DTOs e contratos de transporte. Pendentes: saldos diários da lista de transações, resumo de orçamentos e contexto do planejador de empréstimos ainda só do próprio usuário.
- [x] 5. Escritas compartilhadas: `resolveCreateOwner`/`requireEditableOwner` em contas, ajustes de saldo, rendimentos, cartões (compras, estornos, faturas, pagamentos), transações, empréstimos, orçamentos e recorrências; `ownerId` opcional ao criar contas, empréstimos, orçamentos e recorrências; trigger também em `Loan` e `MonthlyBudget`; 403 quando a regra não cobre a escrita. Ficam só do próprio usuário: dívidas, importações, Open Finance, conta principal (`PUT /financial-accounts/primary`), cenários de empréstimo e tags.
- [x] 6. Frontend: header `X-Zaimu-View`, store do filtro de visão, hook de compartilhamentos e `SharingBar` nos shells.
- [x] 7. Página `/settings/sharing` (convidar, editar regras, aceitar, recusar, encerrar).
- [x] 8. Etiqueta do dono (`OwnerBadge`), faixa colorida por pessoa e ações somente leitura em contas, cartões, faturas, transações, empréstimos, orçamentos, recorrências, contas ocultas e dashboard; seletores de formulários só oferecem itens editáveis, com "Nome — Dono", e restringem ao mesmo dono.
- [x] 9. Campo "Criar para" nos diálogos de criação de contas, empréstimos, orçamentos e recorrências (`CreateForField`, `canCreateFor`), enviando `ownerId`; só habilita donos com regra EDIT que cubra o item e incluídos na visão atual.
- [x] 10. Integração na `main` (merges `e88aa91d`, `225f2d6f`, `26c5cd85`), com a migration replanejada após `20261118T1942_default_card`.

## Pendências e limitações conhecidas
- A migration `20261118T2010_data_sharing` não foi aplicada em nenhum banco compartilhado; aplicar com autorização explícita.
- Ainda somente do próprio usuário, mesmo em visão compartilhada: saldos diários da lista de transações, resumo mensal de orçamentos e contas/movimentos do planejador de empréstimos.
- O seletor de tags das recorrências lista todas as tags visíveis; escolher tag de outra pessoa é rejeitado pelo banco.
- Capturas de tela feitas com API simulada (configurações de compartilhamento, convite, contas, transações, criação de conta) em 1280px e 390px; sem validação com dois usuários reais.
- Falhas pré-existentes não relacionadas: `normalized-refunds.test.ts`, `recurring/tests/materialization.test.ts`, `multi-asset-wallet.integration.test.ts` (snapshot antigo sem `LoanPayment.transactionId`), 27 testes unitários do frontend e 5 erros de tipo em `transaction-imports` vindos de `448b2d51`.
