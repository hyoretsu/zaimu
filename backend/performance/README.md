# Performance reproduzível

Infra exclusiva local: PostgreSQL 55495, Redis 6395, RabbitMQ 56795 e API 3335. Nunca usar serviços compartilhados. Compose não baixa imagens; imagens precisam estar disponíveis na máquina.

Segunda stack isolada (por exemplo, outra sessão já usa a padrão): defina, antes de qualquer comando abaixo, `PERFORMANCE_COMPOSE_PROJECT` (nome do projeto compose, padrão `zaimu-performance`), `PERFORMANCE_POSTGRES_PORT` (55495), `PERFORMANCE_REDIS_PORT` (6395), `PERFORMANCE_RABBITMQ_PORT` (56795), `PERFORMANCE_API_PORT` (3335) e `PERFORMANCE_DATABASE` (`zaimu_performance`; deve casar `zaimu_performance[a-z0-9_]*`). Os padrões preservam a stack original; `backend/performance/endpoints.ts` é a fonte única lida por compose, ambiente, seed, preflight, executor, matriz e guarda de fetch. O namespace Redis `zaimu_performance` não muda. Ao semear, use `PERFORMANCE_DATABASE_URL` com a porta e o banco escolhidos; derrube somente a própria stack com `docker compose -p <projeto> -f backend/performance/compose.yml down -v`. Specs de navegador (`frontend/tests/performance`) continuam fixas em 3335.

```bash
bun backend/performance/inventory.ts
docker compose -f backend/performance/compose.yml up -d --pull never
PERFORMANCE_DATABASE_URL=postgresql://performance:performance-local@127.0.0.1:55495/zaimu_performance \
PERFORMANCE_FIXTURE_SIZE=10000 PERFORMANCE_FIXTURE_USERS=20 bun run backend/performance/seed.ts
bun run --filter backend build
```

Inventário usa caminhos efetivamente montados no OpenAPI, incluindo controllers compostos, preferências e health; exportação lê declarações sem executar endpoints. Impressão SHA-256 cobre fontes backend, telas, gerador e orçamentos. Executor e matriz recusam inventário desatualizado antes de conectar serviços ou preparar fixtures. Após mudar essas fontes, regenere com `bun backend/performance/inventory.ts`. Rotas e telas novas permanecem pendentes até medição própria.

Fixtures: 10, 10 mil ou 100 mil transações por usuário; 1 a 20 identidades isoladas. Seed exige host, porta, usuário e nome da instância dedicada. Runner verifica identidades e conservação do principal nas parcelas antes de medir. API/worker usam namespace `zaimu_performance`, referência financeira explícita em 2026-10-04T12:00:00Z, com relógio operacional nativo, fornecedores BCB/câmbio simulados e bloqueio de HTTP externo.

Iniciar API release a partir de `backend`:

```bash
bun run performance/start.ts > /tmp/zaimu-performance-api.jsonl 2>&1
```

Em outro terminal, a partir da raiz:

```bash
PERFORMANCE_API_LOG=/tmp/zaimu-performance-api.jsonl \
PERFORMANCE_REPORT_PATH=/tmp/zaimu-performance-result.json bun run backend/performance/acceptance.ts
```

Execução oficial: três rodadas, pelo menos 25 amostras por cenário/carga e cargas 1/5/20. Cada usuário conclui operação antes de iniciar próxima. Preparação e limpeza auxiliar não entram na duração da ação; criação, edição, exclusão e leitura após escrita têm percentis próprios. Falha de preparação/asserção/limpeza reprova cenário. Logs da API são obrigatórios no aceite oficial para associar spans, pool, CPU, event-loop e memória pelo requestId.

`--diagnostic` executa cinco amostras com um usuário. Diagnóstico nunca constitui aceite. `PERFORMANCE_SCENARIOS=purchase,purchase48,purchaseRefund` seleciona cenários conhecidos; valor vazio/desconhecido falha. `performance:benchmark` usa o mesmo executor seguro.

Leituras medem Redis frio, quente e 304, status, bytes, SQL total/auth/negócio e espera de conexão. Limpeza remove apenas chaves de dados `zaimu_performance:v2:*`; preserva sessão. Redis frio não significa startup frio. Escritas cobrem compras, 1/12/48 parcelas, tags/loja, retroatividade, câmbio, rateio, encargos, reembolsos, transferência de cartão, reparcelamento, transações/transferências, categorias, contas, recorrências, empréstimos, pessoas, ajustes e preferências. Respostas e leitura posterior verificam invariantes dos cenários. Empréstimos não têm endpoint de exclusão; limpeza auxiliar usa exclusivamente banco dedicado e registros identificados pelo cenário.

Metas mantidas: CRUD e leitura fria p95 < 1 s; leitura quente/304 p95 < 100 ms com zero SQL total. Métrica ausente nunca vira zero. Relatórios preservam amostras, erros e percentis por ação. Inventário distingue rotas aprovadas, falhas e pendências de telas/jornadas; aprovação de cenários selecionados não representa aceite global.

## Matriz e navegador

```bash
bun run backend/performance/matrix.ts
```

Executa fixtures 10/10 mil/100 mil com worker parado/ativo, API release reiniciada e relatórios em `/tmp/zaimu-performance-matrix`. Requer porta 3335 livre e builds locais atualizados. `PERFORMANCE_MATRIX_DIR` altera diretório de artefatos. Ambiente da máquina e atividade de outros processos devem ser registrados; evitar builds/testes concorrentes na captura oficial.

Navegador usa API dedicada e frontend release. Construir com destino local antes de executar:

```bash
VITE_API_URL=http://127.0.0.1:3335 VITE_PUBLIC_WEB_URL=http://127.0.0.1:5173 bun run --filter frontend build
bun run --cwd frontend performance:test
```

Servidor preview sobe automaticamente na porta 5173. Browser mede confirmação persistida e atualização visual separadamente, mantém data fixa e bloqueia destinos externos. `PERFORMANCE_CHROMIUM_PATH` permite Chromium já instalado; em máquina sem display usar `xvfb-run -a`. `PERFORMANCE_DIAGNOSTIC=true` reduz captura a cinco amostras. Traces e relatório JSON ficam nos artifacts Playwright em `/tmp/zaimu-browser-performance`.

## Regressões e limites de aceite

```bash
bun test backend/performance
bun run scripts/test-runner.ts backend integration
```

Testes do executor verificam seleção, percentis, concorrência, timeout configurado, redirects, headers inválidos, cobertura ausente, resultado financeiro e limpeza após falha. Testes de cache verificam contenção, invalidação concorrente e propriedade de locks; regressões de persistência verificam trabalho constante para edição isolada em históricos crescentes.

Cobertura de aprovação/reconciliação de extratos, sync incremental, offline completo/IndexedDB, falhas de infraestrutura, backlog, startup, jornadas de navegação e plataformas nativas ainda precisa completar matriz do plano 0018. Nenhum relatório HTTP pode aprovar essas áreas por inferência. Pendências ficam explícitas no inventário e impedem aceite global.

`statementImport` gera mil valores distintos; `statementImportDuplicates` preserva mil valores iguais, caso extremo de resposta com candidatos repetidos. Parsing tem orçamento de 15 s; revisão e descarte mantêm 1 s. `loanAdvance`, `recurrenceAdvance` e `recurrenceReplay` medem antecipação/materialização com limpeza dos efeitos criados.

Navegador inclui navegação nos oito módulos e diagnóstico de leitura/escrita IndexedDB com isolamento entre duas identidades. Teste de storage é diagnóstico, não substitui equivalência financeira e migração visitante. Relatório comparativo das ações corrigidas fica em `reports/financial-actions-reference-0018.json`.

WebView GTK local disponível via GI pode executar diagnóstico visitante separado:

```bash
# Com frontend release servido em 127.0.0.1:5173
xvfb-run -a /usr/bin/python3 frontend/tests/performance/native-webkit.py
```

Contexto ephemeral não acessa perfil do usuário. Proxy local indisponível bloqueia destinos externos; fetch externo é recusado e geolocalização é simulada. Relatório `/tmp/zaimu-native-webkit.json` identifica versão do engine e oito rotas. Esse diagnóstico não certifica bridge Tauri, startup nativo, deep links, mobile ou histórico grande; métricas não suportadas permanecem pendências explícitas. Playwright grava também `result.json` com falhas e anexos, mesmo quando um cenário para antes de completar medições.

Cenário `authSession` mede login, sessão autenticada, logout e sessão anônima. Cookie criado pertence somente ao cenário; cookie original da fixture permanece intacto. Identidade divergente reprova execução e encerra sessão criada. Intervalo de 3,5 s entre ciclos respeita limite de login e fica fora da latência de cada request. Signup, recuperação e revogação de outras sessões continuam pendentes.

Cada grupo concluído também é gravado em `<relatório>.journal.jsonl`, sem serializar todo o histórico a cada request. Interrupção conserva grupos anteriores e marca cenário ainda pendente. Recuperação local:

```bash
bun backend/performance/journal.ts /tmp/zaimu-performance-result.json.journal.jsonl
```

Journal contém resultados antes da associação final de telemetria. Recuperação sempre retorna `passed: false` e `complete: false`; nunca substitui relatório de aceite, mesmo quando runner chegou ao fim. Cauda incompleta fica explícita; registros internos inválidos, duplicados ou namespace incorreto são recusados.

`invoiceImportApproval` mede parsing e aprovação de mil compras; `invoiceImportReconciliation` vincula e aprova uma compra existente, exigindo preservação da identidade. Cada amostra cria cartão exclusivo e remove sua conta em `finally`, incluindo importação aprovada e livro materializado por cascade. Preparação e limpeza ficam fora das latências. Leitura posterior valida cada descrição/valor, quantidade de compras e conservação das parcelas. Aprovação e reconciliação mantêm orçamento CRUD de 1 s; parsing mantém 15 s. Esses cenários não cobrem reembolsos/reparcelamentos importados nem reconciliação de extratos.

`dashboardComparison` mede `/dashboard/comparison` em frio, quente e 304. Headers condicionais precisam retornar HTTP 304 real, além de cumprir meta de zero SQL total. Diagnósticos de preferência/rollback e capturas com fallback Redis ficam em `reports/dashboard-currency-cache-reference-0018.json`; grupos reprovados continuam explícitos.

Seed executa ANALYZE uma vez após preparar todas as identidades, incluindo tabelas pequenas de contas/perfis. Isso evita estimativas de cardinalidade desconhecidas entre rodadas. Estatísticas não substituem testes da consulta em banco recém-criado.

API e worker instalam somente o provider financeiro `businessNow()`; `Date`, `Date.now()`, autenticação, auditoria, cache e leases continuam no tempo real do host. O provider usa um símbolo compartilhado para alcançar o bundle da API; comparações em worker recebem explicitamente o instante financeiro no job. As conexões dedicadas recebem `options=-c zaimu.business_date=2026-10-04`. Consultas financeiras usam `businessDateSql`, que consulta essa opção e recai em CURRENT_DATE nas conexões normais. Nenhum relógio do host, Redis ou PostgreSQL é alterado.

Preflight verifica igualdade da data financeira SQL com a fixture e registra separadamente CURRENT_DATE e clock_timestamp operacionais. Também exige avanço de clock_timestamp e proximidade com Date.now nativo. Isso remove a divergência criada pelo proxy global; não constitui aceite da matriz, nem revalida capturas antigas. Defaults de auditoria SQL continuam reais; o cursor inicial de recorrência é fornecido explicitamente pelos inserts da aplicação e seed. Não instale o provider por request concorrente: ele pertence ao processo dedicado, enquanto cada comparação usa um worker descartável.

## Varredura diagnóstica de rotas

`sweep.ts` chama, em modo somente leitura, toda rota GET do inventário (mais POSTs comprovadamente somente leitura, hoje apenas `/loans/:id/simulate`) contra a fixture semeada e registra, por rota, amostras frias (cache Redis limpo antes de cada amostra, `MISS`), quentes (`HIT`) e condicionais (`304`, quando há `ETag`): ms, status, bytes, consultas SQL totais/autenticação/negócio e estado do cache. Identificadores de caminho (`:id`, `:statementId`, ...) vêm de listagens reais da fixture (`routeParams` em `sweep-core.ts`). É diagnóstico: não grava em `coverage.json`, não aprova rotas e não constitui aceite.

```bash
PERFORMANCE_REPORT_PATH=/tmp/zaimu-sweep.json bun backend/performance/sweep.ts [--samples=5]
SWEEP_ONLY='^GET /loans' bun backend/performance/sweep.ts   # filtra por "MÉTODO caminho"
```

Requer a API release da stack dedicada em execução e a fixture semeada (mesmas variáveis `PERFORMANCE_*` das seções acima). Mínimo de cinco amostras por modo. Pulados e listados com motivo no relatório (`skipped`): mutações, rotas administrativas, rede externa (Open Finance, cotações de ativos, e-mail) e rotas sem dado na fixture (por exemplo importações). O relatório traz `rankings` (maior p95 frio, mais consultas, maior payload, caminhos quentes com SQL > 0 ou p95 > 100 ms, erros) e `results` completo. Partes puras (classificação, resolução de caminhos, ranking) ficam em `sweep-core.ts` com testes em `sweep-core.test.ts`. A carga do host infla tempos: repita e compare medianas.

Repetição e consolidação: execute o sweep várias vezes e consolide medianas por rota com `bun backend/performance/sweep-merge.ts <saída.json> <rodada1.json> <rodada2.json> ...` (p95 por rota é a mediana dos p95 das rodadas; consultas são o máximo observado). `SWEEP_TIMEOUT_MS` (padrão 30000) limita cada requisição; rotas que estouram são registradas como falha, e o valor real é maior. Resultado do primeiro varrimento (diagnóstico, host sob carga alta): `reports/route-sweep-0018.json`. Passada de telas: `PERFORMANCE_API_PORT=<porta> PERFORMANCE_DIAGNOSTIC=true bunx playwright test --config playwright.performance.config.ts navigation.spec.ts` em `frontend` (em diagnóstico espera até 120 s pelos esqueletos; `usableMs` é cumulativo na página, não por tela).

## Sondas de escrita e contabilidade de cobertura

`write-probes.ts` define sondas de escrita (orçamentos mensais, cenários de empréstimo, dispositivos, preferências, edição de eventos de dívida e ajustes de saldo, rendimentos, simulação de empréstimo e expansão por quantidade de parcelas/participantes). Cada sonda cria o que precisa, mede somente as ações nomeadas, nunca altera dados-base da fixture e remove tudo em `finally` (limpeza em ordem inversa, fora da latência; falha de limpeza reprova a sonda). Preferências leem o valor atual, gravam outro e restauram. `write-plan.ts` associa cada rota do inventário a um cenário de aceite, a uma sonda ou a uma pendência com motivo explícito; testes impedem rotas reivindicadas inexistentes e pendências sem motivo. Sondas também entram no `acceptance.ts` (`PERFORMANCE_SCENARIOS=monthlyBudget,...`).

```bash
PERFORMANCE_REPORT_PATH=/tmp/write-sweep.json bun backend/performance/write-sweep.ts [--samples=5] [--users=2]
WRITE_SWEEP_ONLY='^(monthlyBudget|purchaseFanout)$' bun backend/performance/write-sweep.ts
```

Diagnóstico (mínimo de cinco amostras): latência por ação, consultas total/negócio, bytes e amplificação (`purchaseFanout` 1 vs 12 parcelas; `debtSplitFanout` 1 vs 8 participantes): consultas e linhas gravadas marginais por item (linhas via `pg_stat_user_tables`, apenas com um usuário; valores aproximados). Métrica ausente deixa a amplificação incompleta e sinalizada, nunca zero. Não grava `coverage.json`.

`coverage.json` só muda por `bun backend/performance/coverage-write.ts <relatório>` a partir de relatório de aceite completo (não diagnóstico, impressão do inventário atual, todas as métricas por amostra). Execução diagnóstica nunca promove rota; só pode rebaixá-la. Toda rota, tela ou jornada não aprovada traz `reason`.
