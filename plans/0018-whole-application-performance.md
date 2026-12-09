# 0018 - Validação e otimização de performance da aplicação inteira

## Objetivo e diagnóstico

Concluir aceite pendente do plano 0012 e ampliar cobertura para backend, autenticação, workers, frontend, modo visitante, IndexedDB, sincronização e Tauri desktop/mobile.

Plano versionado em `plans/0018-whole-application-performance.md`. Salvamento e commit local não iniciam a execução das etapas abaixo.

Evidências encontradas:

| Evidência                                                              | Implicação                                                                                            |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Dashboard: 35,2 s com quatro queries e 224 ms SQL                      | Investigar esperas de cache, autenticação, CPU, serialização e bloqueio do event loop.                |
| Eventos de dívida: 32,2 s com duas queries                             | Poucas queries não garantem resposta rápida. bypass precisa informar causa e tempo de infraestrutura. |
| Cartões/transações: 419/833 queries nos logs                           | Confirmar atribuição por request. loadCreditBook possui N+1 real: consulta rateio por compra.         |
| Espera de conexão 17,6 s numa request de 3,5 s                         | Instrumentação precisa separar tempo acumulado, operações concorrentes e duração da request.          |
| Uma consulta de revisão de estorno por cartão                          | Tela voltou a ter requests proporcionais à quantidade de cartões.                                     |
| Histórico/detalhe de faturas lê livro inteiro                          | Paginação atual limita resposta, mas mantém trabalho integral antes do corte.                         |
| Baseline versionado: cinco amostras, cartões ~10 s e dashboard ~15,5 s | Captura diagnóstica; não constitui aceite. Vários hits também excedem 100 ms.                         |
| Adapter de autenticação consulta fora dos contadores atuais            | queryCount: 0 ainda não comprova zero SQL total.                                                      |
| Shell mobile importa telas diretamente; guest usa leituras integrais   | Bundle, CPU, memória e IndexedDB precisam entrar na validação.                                        |

Nenhuma causa será atribuída somente pela diferença entre duração HTTP e soma SQL. Tempos sobrepostos serão identificados por spans.

## Cobertura e critérios de aceite

Inventariar todas as rotas HTTP, telas e ações. Cada item recebe cenário, métricas, orçamento e resultado. Nenhum item desaparece do relatório por falha ou ausência de ambiente.

Cobertura obrigatória:

- Autenticação: inicialização, login, cadastro, verificação, recuperação de senha, renovação, logout e exclusão de conta.
- Dashboard, contas, instituições, ajustes, rendimentos e feriados.
- Transações, filtros, pesquisa, sugestões de transferência, edição e rateios.
- Cartões, limites, faturas, compras, parcelas, pagamentos, encargos, reembolsos e revisões.
- Dívidas, pessoas, convites, compartilhamento e eventos.
- Recorrências, históricos, previsões e recomposição; empréstimos, parcelas e antecipação.
- Categorias, tags, lojas, seletores, configurações e páginas públicas.
- Importação de extratos/faturas, revisão, aprovação individual/em lote e conciliação.
- Guest, migrações IndexedDB, offline, troca de identidade e sincronização.
- Outbox, RabbitMQ, invalidação, materialização, taxas e recálculo de rendimentos.
- Web, Tauri desktop e WebViews Android/iOS: startup, navegação, retorno do background e deep links.

Metas oficiais em infraestrutura local saudável, com carga de 1, 5 e 20 usuários concorrentes:

| Cenário                                        | Meta                                                                                                                                      |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| GET cacheável frio                             | p95 < 1.000 ms, incluindo autenticação e corpo completo                                                                                   |
| GET quente e resposta 304                      | p95 < 100 ms; zero SQL total, incluindo autenticação                                                                                      |
| Entrada numa tela                              | Requests iniciais justificados por responsabilidade; sem limite artificial quando prejudicar divisão lógica; assets medidos separadamente |
| Listagens e detalhes paginados                 | Nenhum request/query por registro; orçamento constante com tamanho de página fixo                                                         |
| CRUD individual comum                          | p95 < 1.000 ms até confirmação                                                                                                            |
| Navegação/abertura de detalhe com cache quente | p95 < 1.000 ms até conteúdo utilizável                                                                                                    |
| Experiência web                                | LCP ≤ 2,5 s, INP ≤ 200 ms e CLS ≤ 0,1                                                                                                     |
| Startup utilizável                             | p95 ≤ 3 s web/desktop; ≤ 4 s mobile                                                                                                       |
| Importação de referência                       | Até 15 s para arquivo local ≤ 10 MB e ≤ 1.000 itens                                                                                       |
| Sync de referência                             | Até 30 s para snapshot de 100 mil lançamentos                                                                                             |
| Materialização                                 | SLA existente de até dois minutos                                                                                                         |
| Falha do Redis                                 | Até 100 ms adicionais de espera de cache por request antes do fallback                                                                    |

GETs não cacheáveis, uploads, operações em lote, sync e jobs terão cenários próprios; seus custos não serão ocultados nas médias de CRUD. Orçamentos adicionais são defaults deste plano, ajustáveis somente por decisão registrada do usuário.

## Etapas de execução

### 1. Instrumentação confiável e ambiente reproduzível

- [x] Versionar plano e matriz de cobertura; preservar alterações locais preexistentes.
- [x] Capturar contexto de métricas por request com isolamento entre requests, jobs e tarefas posteriores à resposta. Iniciar relógio na entrada HTTP.
- [x] Instrumentar execução SQL numa camada comum, incluindo ORM de autenticação, raw SQL, conexões e transações, sem dupla contagem.
- [ ] Registrar requestId, rota normalizada, status, duração, bytes, total de queries, queries de auth/negócio, aquisição de conexão e ocupação do pool.
- [ ] Separar tempo SQL acumulado de duração das operações e espera interna. Registrar spans de autenticação, Redis, locks/fences, loaders, replay, serialização e fila.
- [ ] Registrar motivos de bypass, timeout e falha. Medir CPU, event-loop lag, memória, GC e backlog.
- [ ] Preservar headers diagnósticos existentes e estendê-los somente em ambiente de desempenho. Não registrar cookies, tokens, senhas ou valores financeiros.
- [ ] Preparar PostgreSQL, Redis e RabbitMQ dedicados, locais, com email e fontes de taxas substituídos por serviços/fixtures locais.

### 2. Baseline integral e runner de aceite

- [ ] Estender runner existente para todas as leituras, escritas e jornadas inventariadas.
- [ ] Criar fixtures determinísticas de 10, 10 mil e 100 mil lançamentos; variar cartões, faturas, compras, rateios, recorrências, dívidas, catálogos e importações. Gerar usuários isolados para carga concorrente.
- [ ] Fixar data de referência dos testes. Validar schema, constraints e resultados financeiros antes de medir.
- [ ] Separar startup, cache Redis frio, cache quente, cache frontend quente, bypass, pós-invalidação e concorrência numa mesma chave. Não chamar somente cache Redis vazio de “cold start”.
- [ ] Medir carga controlada em 1/5/20 usuários, leitura e escrita mistas, com worker parado e ativo. Cache frio significa miss comprovado, não fence artificial.
- [ ] Executar três rodadas com pelo menos 25 amostras concluídas por cenário e nível de carga. Stress acima de 20 usuários será diagnóstico de capacidade.
- [ ] Salvar amostras, percentis, throughput, erros, payloads, queries, cache, CPU, memória e configuração da máquina. Falta de métricas ou cenário com erro reprova aceite.
- [ ] Capturar planos EXPLAIN (ANALYZE, BUFFERS) das consultas relevantes no banco dedicado, incluindo buscas e páginas profundas.

### 3. Infraestrutura, cache e autenticação

- [ ] Reproduzir esperas de aproximadamente 30 s. Limitar orçamento total de chamadas Redis por request, implementar circuit breaker e evitar tentativas sucessivas durante indisponibilidade.
- [ ] Medir round trips Redis; consolidar operações preservando verificações atômicas de geração, epoch e fences.
- [ ] Corrigir coalescing entre processos: loader longo não pode perder proteção e disparar recomputações sem limite. Testar lease, renovação, expiração e liberação por proprietário.
- [ ] Configurar secondaryStorage do Better Auth em Redis, com namespace próprio e chaves protegidas; manter sessões persistidas no PostgreSQL (storeSessionInDatabase: true, preserveSessionInDatabase: false).
- [ ] Manter cookie cache de sessão desativado. GETs validam sessão compartilhada no Redis; renovação usa fluxo explícito e deduplicado, separado das leituras financeiras.
- [ ] Implementar fallback seguro ao banco em falha/miss de sessão e repopulação protegida contra revogação concorrente. Sessões antigas continuam válidas até expirar ou serem revogadas.
- [ ] Integrar criação, renovação, logout, revogação, reset de senha e exclusão de conta à consistência entre PostgreSQL e Redis. Recuperação invalida estado anterior antes de reutilizá-lo.
- [ ] Testar revogação durante falha do Redis e entre instâncias. Falha operacional não autentica sessão revogada nem força logout indevido; 429 continua distinto de sessão ausente.
- [x] Deduplicar inicialização frontend e resolução de sessão dentro da request. Medir StrictMode separadamente do build release.
- [ ] Demonstrar zero SQL em hits após aquecimento de sessão e dados, com instrumentação completa.

### 4. Consultas, replay financeiro e escritas

- [ ] Remover consulta de rateio por compra em loadCreditBook; hidratar regras, tags e planos em lote e somente quando necessários.
- [ ] Separar loaders de leitura/resumo dos livros completos usados por mutação e sync.
- [ ] Paginar faturas antes da hidratação; detalhe busca compras/pagamentos da fatura selecionada. Saldos anteriores usam contexto financeiro correto, sem truncamento arbitrário do histórico.
- [ ] Aplicar cache, ETag e invalidação aos históricos/detalhes ainda sem cobertura.
- [ ] Reduzir trabalho de dashboard/cartões: eliminar replay duplicado, filtros repetidos e estruturas reconstruídas por compra ou ciclo.
- [ ] Preservar orçamentos existentes de queries de negócio; instrumentar auth separadamente e exigir total zero no hit. Novos endpoints recebem orçamento fixo justificado antes da otimização.
- [ ] Auditar filtros, buscas, agregações e índices de todos os domínios. Evitar leitura integral seguida de filtragem/paginação em memória.
- [ ] Medir escritas: locks, gravações por item, reconstrução de livros, aprovação em lote e persistência de histórico. Usar operações set-based e gravar alterações necessárias.
- [ ] Se cenário continuar acima da meta após batching, SQL e otimização de replay, implementar checkpoints/projeções persistidos, reconstruíveis e versionados. Reprocessar desde primeira data afetada por alteração retroativa.
- [ ] Validar projeções contra replay integral. Leitura após escrita precisa enxergar resultado atualizado; GET não materializa histórico concreto.

### 5. Frontend, guest, importações, sync e workers

- [x] Substituir requests de revisão por cartão por resumo agregado na listagem e detalhes lazy. Resumo inclui contagem de revisões pendentes; contrato por cartão permanece para consulta individual.
- [ ] Auditar mounting, modais fechados, abas ocultas, retries, foco e invalidação. Progresso parcial (perf-a3): retry padrão de queries 2 -> política que não repete respostas 4xx/5xx (falha de 3 requests para 1); polling de 5 s de ajustes de saldo removido (12 req/min por diálogo aberto -> 0, invalidação por mutação já cobre); taxas de câmbio de dias passados servidas do snapshot local (1 request por par/data uma única vez, antes 1 por cache miss de 60 min). Polling de shares/transferências agora é de 30 s somente enquanto existe linha PENDING, senão 5 min (ocioso: 120 -> 12 req/h por aba por lista, -90%). Pendente: lote de taxas por data, auditoria de modais fechados. Evitar requests duplicadas ou por registro; preservar divisão lógica de dados/sessão.
- [x] Fazer code splitting das telas e módulos pesados, incluindo referências diretas do shell mobile. Preservar estado/scroll exigidos pelo plano 0010.
- [ ] Medir chunks, parsing, gráficos, ícones, fontes e imagens. Carregar gráficos, PDF e formulários pesados sob demanda.
- [ ] Perfilar commits React, DOM e long tasks; virtualizar listas volumosas preservando ScrollArea, acessibilidade, geometria e navegação.
- [ ] Trocar leituras integrais IndexedDB por índices/cursores por proprietário e página. Cálculos integrais inevitáveis usam processamento incremental fora da thread principal, com cancelamento.
- [ ] Validar migrações e projeções guest: atomicidade, clocks, tombstones, retomada e equivalência financeira.
- [ ] Perfilar importação por fase: upload, parsing, identificação, reconciliação, persistência e revisão. Manter modal aberto com progresso interno.
- [ ] Perfilar sync no servidor e cliente. Aplicar mudanças locais em lotes, proteger edições concorrentes e preservar contrato de snapshot integral nesta versão.
- [ ] Limitar concorrência dos workers e processar somente usuários/entidades afetados. Evitar sobreposição de jobs e invalidações periódicas sem mudança efetiva.
- [ ] Validar impacto de backlog, catch-up, recálculo, retries, DLQ e limpeza Redis sobre latência das requests.

### 6. Aceite e relatório final

- [ ] Reexecutar matriz completa em builds release, comparando baseline e resultado por cenário.
- [ ] Registrar orçamentos de bundle/payload e consumo de memória a partir do baseline; nenhuma regressão superior a 10% sem justificativa aprovada.
- [ ] Executar 50 ciclos de navegação, modais, troca de abas e retorno do background; verificar ausência de crescimento contínuo de memória, listeners e requests.
- [ ] Validar desktop e emuladores nativos locais. Browser responsivo não substitui teste de WebView.
- [ ] Publicar relatório versionado com antes/depois, gargalo corrigido, evidências, comandos e pendências por plataforma.
- [ ] Encerrar aceite do 0012 somente após comprovar seus critérios. Remoção ampla de legado continua em plano separado.
- [ ] Atualizar progresso e criar commit local por etapa concluída, com usuário local como autor/committer e trailer Codex. Validação de commit segue hooks, sem bypass.

## Contratos e testes obrigatórios

Alterações de interface previstas: métricas estruturadas e relatórios de benchmark; adapter Redis de sessões; resumo agregado de revisões de estorno; separação de detalhes/páginas de fatura quando payload ainda estiver integral. Backend, frontend e guest mudam juntos. DTOs seguem TypeBox; arquivos gerados não recebem edição manual.

Testes:

- Requests simultâneas com SQL conhecido: isolamento de contadores, ausência de dupla contagem e diferenciação entre soma concorrente e tempo decorrido.
- Hits/304 sem SQL total; miss, Redis lento/indisponível, reconexão, stampede, fences concorrentes e loader atrasado.
- Sessão expirada/revogada, renovação, logout, reset, troca de identidade e revogação durante falha/reconexão.
- Crescimento de dados/cartões sem N+1; paginação, pesquisa normalizada e isolamento entre usuários.
- Equivalência em centavos: saldos, pagamentos excedentes, transposição, reembolsos, parcelas, cashback, rateios, previsões e alterações retroativas.
- Importação repetida, aprovação em lote, sync concorrente, tombstones, migração interrompida e retomada.
- Jobs duplicados, crash, retry, backlog e recuperação sem efeitos duplicados.
- Navegação web/mobile, abas preservadas, skeletons, modais, scroll, deep links e responsividade durante processamento.
- Testes funcionais dos pacotes afetados e checks exigidos pelos hooks; builds scoped ao concluir etapas relevantes.

## Premissas e limites

Execução integralmente local. Fixtures externas substituídas por mocks; nenhum push, deploy, serviço compartilhado ou migração remota.

Metas originais de latência mantidas. Zero SQL quente inclui autenticação. Checkpoints autorizados, condicionados à equivalência e necessidade medida.

Ambiente atual Linux não permite aceite iOS; ferramentas Android não foram detectadas. Preparar testes e registrar validação nativa pendente até existir ambiente local compatível. Nenhuma plataforma ausente será marcada como aprovada.

## Progresso de execução

### Instrumentação e ambiente local

- Inventário inicial: 135 contratos HTTP, 22 rotas frontend e 18 jornadas. Resultados ausentes permanecem `pending` em `backend/performance/coverage.json`.
- Contagem movida à execução física do cliente PostgreSQL. Comandos de transação entram no total; orçamentos antigos de negócio serão revisados separadamente.
- Contexto nasce antes do handler Elysia; encerramento congela contadores para tarefas posteriores. SQL acumulado e união dos intervalos SQL são métricas distintas.
- Docker Compose dedicado usa imagens já locais, sem pulls, portas loopback 55495/6395/56795 e armazenamento PostgreSQL temporário.
- Hook existente executava somente formatação/lint. Validação scoped de tipos e cobertura unitária backend adicionada ao hook para cumprir convenção do projeto.
- Próximo: confirmar métricas no PostgreSQL dedicado, baseline e orçamento Redis; completar instrumentação por fase e sessões.

### Fixtures e baseline diagnóstico

- Fixture local validada: 20 proprietários, 10 mil transações por proprietário, 10 cartões, 240 faturas e 2.400 compras por proprietário. Rateios e parcelas mantêm valores em centavos.
- Seed aceita perfis de 10, 10 mil e 100 mil lançamentos; somente perfil 10 mil foi executado até aqui.
- Runner mede corpo completo, MISS/HIT/304, SQL total/auth/negócio, percentis e erros. Modo oficial configura três rodadas e cargas 1/5/20; diagnóstico tem cinco amostras.
- Baseline diagnóstico arquivado em `backend/performance/baseline-0018.json`: hits ainda executam duas queries de autenticação. Não constitui aceite; data do processo inicial ainda não estava congelada.
- Launcher dedicado congela data em 04/10/2026 e fixa todas as conexões locais. Jornadas sem runner continuam pendentes, sem aprovação implícita.

### Cache e sessões

- Orçamento Redis compartilhado por request: 100 ms, circuito com cooldown e uma sonda de recuperação. Testes cobrem atraso, orçamento e sucesso tardio.
- Loader protegido com renovação de lease; espera por outro processo não dispara segundo loader após dois segundos. Perda de lease impede preenchimento.
- Secondary storage Better Auth usa HMAC, namespace, epoch e fencing atômico; sessões continuam persistidas no PostgreSQL, cookie cache desativado e leituras financeiras sem renovação.
- Consistência durante partição exige fence antes de qualquer alteração de autenticação. Falha em adquirir fence retorna 503 antes de gravar no banco. Leituras financeiras continuam com fallback ao PostgreSQL. Revogação com Redis indisponível ainda não atende disponibilidade pretendida pelo plano.
- Fence de autenticação não expira automaticamente: crash durante mutação mantém fallback ao banco, evitando reaproveitar sessão antiga. Recuperação de fence órfão exige procedimento seguro; não apagar fence de processo ativo.
- Testes locais com duas instâncias confirmam invalidação compartilhada e impedem repopulação de fallback antigo. Aceite integrado HTTP e falhas permanece em execução.

### Leituras financeiras e frontend de cartões

- Rateios de compras carregados em lote; planos indexados por compra. Leitura de faturas omite metadados do livro completo e hidrata tags/rateios somente das compras apresentadas.
- Histórico/detalhe de faturas agora usam cache, ETag e namespace invalidado pelas mutações. Paginação ainda precisa de projeção financeira persistida para limitar replay antes do corte; histórico integral não foi truncado.
- Revisões pendentes agregadas por cartão em uma query agrupada. Backend e guest entregam contagem na listagem; componente busca detalhes somente ao expandir.
- DTOs TypeBox adicionados à listagem de cartões e página de faturas. Este repositório usa cliente manual em `frontend/src/lib/api.ts`, sem SDK gerado ou scripts export/generate.
- Configurações de rendimentos carregadas em lote; dashboard reutiliza replay atual. Livro financeiro indexa planos, estornos e parcelas; pagamentos resolvem vencimentos por busca binária preservando desempate por ID.
- 96 testes financeiros existentes passam. Diagnóstico HTTP já comprova hits com zero SQL total. Meta fria do dashboard ainda exige novo profiling/aceite após otimizações.

### Shell, sessão e IndexedDB

- Telas extraídas para componentes locais. Router usa autoCodeSplitting; shell mobile carrega chunks lazy e preserva Activity/scroll de abas visitadas. Build release cria chunks separados.
- Inicialização de sessão deduplicada e protegida por versão de identidade. 429/5xx preservam identidade e mostram tentativa novamente; logout só limpa dados após revogação confirmada.
- IndexedDB v15 adiciona índices compostos por proprietário/data e proprietário/modifiedAt. Upgrade de índices preserva estado de migração financeira concluída.
- Snapshot usa Map e lotes de 1.000 requests numa transação atômica; preserva tombstones e edições concorrentes. Registros remotos idênticos com mesmo clock dispensam regravação.
- Testes de migração exercitam bloqueio atômico, recuperação e retomada. Benchmark Chromium: atualização de 10 mil registros caiu de 40,7 s para 2,1 s; gravação inicial ainda excede meta e 100 mil registros atingiram timeout de 60 s. Aceite de sync segue reprovado.
- Auditoria web identificou entradas com 4-6 requests: configuração automática Open Finance, imports e sugestões seguem responsabilidades próprias. Contagem isolada não exige agregação artificial, conforme decisão do usuário em 09/10/2026. Navegação ainda não constitui aceite.

### Consolidação Redis e coalescência entre processos

- Estado de epoch, gerações e fences lido num único script Lua. Leitura e preenchimento continuam protegidos por validação atômica.
- Polling de loaders cresce de 25 ms até 500 ms, reduzindo consumo do orçamento Redis; falha durante espera retorna 503. Renovação perdida impede preenchimento tardio.
- Redis dedicado: 16 testes passaram, incluindo NX, renovação/liberação por proprietário e estado atômico. Runner com três processos e loader de 12 s observou uma execução e dois hits, ultrapassando lease de 10 s. Evidência em `backend/performance/coalescing-0018.json`.
- Runner usa namespace exclusivo por execução e limpa somente suas próprias chaves. Resultado anterior com três loaders não foi reproduzido nesta execução; não estabelece causa nem aceite sob carga/falhas.

### Materialização com escopo capturado

- Worker consulta cartões com faturas/parcelas faltantes e recorrências cujo marcador está atrasado; comando sem candidatos dispensa fences e transação de escrita. IDs de cartões e proprietários são capturados antes da espera, incluindo pares de dívida nos fences.
- Faturas faltantes inseridas em lote; livros carregados somente para cartões candidatos a parcelas. Removida leitura duplicada anterior à mutação. Recorrências retornam somente proprietários com movimentos criados.
- Calendário UTC corrige deslocamento adicional de fechamento no dia 1 e preserva meses curtos. Sete testes passaram. `performance/validate-schedules.ts` comparou 144 datas SQL com motor financeiro e confirmou repetição sem mudanças; validação inteira revertida no banco dedicado.
- Ainda pendentes: candidates conservadores de parcelas canceladas por reembolso, invalidação granular de jobs sem mudança, backlog/retries e medição com worker ativo.

### Saldos monetários sem releitura por data

- SQL agrega movimentos por conta/data e usa soma acumulada; checkpoints preservam saldo de fechamento, inclusive alterações retroativas. Nenhum histórico truncado.
- Validador compara SQL anterior em centavos e testa valores independentes com transferências, transferência para própria conta, dois ajustes, rendimentos de quatro casas, exclusão/null e cashback; pontos permanecem fora. Dados adversariais e alteração retroativa revertidos integralmente. Fixture ausente agora falha explicitamente.
- Dois proprietários com 10 mil transações: seis comparações passaram, 144 saldos comparados. Última captura diagnóstica: SQL anterior 25,5-43,3 ms, otimizado 20,9-42,7 ms, com regressão numa das seis amostras; EXPLAIN ANALYZE BUFFERS versionado em `backend/performance/balances-0018.json`. Não substitui rodadas oficiais HTTP.

### Métricas isoladas por job

- Consumo RabbitMQ envolve deduplicação, handler, confirmação/retry no contexto SQL exclusivo do job. Logs registram queries totais/auth/negócio, SQL acumulado/união, espera de conexão/Redis, pool, duração e atraso desde publicação.
- Ambiente de performance inclui spans, event-loop lag, memória e CPU. Campos CPU/memória explicitamente pertencem ao intervalo do processo, podendo sobrepor outros jobs. Métricas congelam ao concluir consumo.
- Nove testes passaram: jobs concorrentes, trabalho tardio, falha sem exposição da mensagem e contratos de ack/retry/DLQ. Erros HTTP agora registram somente frames de stack, evitando mensagens de validação com payload.
- Backlog agregado, GC, fases de importação e launcher worker com fixtures de taxas continuam pendentes.

### Diagnóstico HTTP após otimizações

- Build backend release, data fixa e banco dedicado com dois proprietários de 10 mil transações. Runner diagnóstico: cinco amostras, carga 1, worker parado. Relatório `backend/performance/http-diagnostic-0018.json`.
- Transações: frio p95 103,9 ms, seis queries; quente 3,7 ms e 304 3,3 ms, ambos zero SQL total.
- Dashboard: frio p95 548,5 ms, 13 queries totais, reprovado pelo orçamento original. Quente 5,6 ms e 304 9,5 ms, ambos zero SQL total. Orçamento não relaxado.
- Aceite global permanece reprovado: cobertura e rodadas oficiais incompletas, frontend/sync e plataformas nativas ainda pendentes.

### Decisão de escopo e worker isolado (09/10/2026)

- Usuário dispensou redução da quantidade de requisições quando prejudicar organização lógica. Limite de três requests frontend deixa de ser gate rígido; latência, ausência de duplicação/N+1 e zero SQL nos hits continuam exigidos. Orçamentos SQL anteriores permanecem.
- API e worker compartilham configuração dedicada e data fixa. Launcher `backend/performance/start-worker.ts` força PostgreSQL/Redis/RabbitMQ locais e prefetch 1.
- BCB retorna fixture determinística de 0,04 por dia útil, sem rede. HTTP/preconnect externos ou para serviços locais fora das portas dedicadas são bloqueados; requests locais não seguem redirects. Email permanece em transporte JSON no ambiente de teste.
- Dois testes funcionais passaram: fixture sem rede, bloqueio externo e preservação de método/corpo com redirects bloqueados. Próximo: worker ativo, backlog e latência concorrente.

### Parser PDF fora do startup

- Build release da API falhava com `DOMMatrix is not defined`: bundling antecipado do PDF.js perdia contexto dos módulos nativos. Parser agora carrega somente ao importar PDF, com inicialização compartilhada e caminho do worker relativo ao pacote.
- `pdf-parse` permanece dependência externa do bundle Bun; imagem runtime copia dependências locais do backend. Bundle API passou de 6,15 MB para 5,16 MB nesta captura, e startup dedicado voltou a funcionar.
- PDF sintético local confirmou extração de texto e deduplicação da inicialização. Build backend passou. Imagem Docker não foi reconstruída nesta etapa.

### Gravação de taxas em lotes

- Worker ativo no ambiente dedicado expôs até 1.758 queries por job de taxas, com uma inserção por dia. Escrita agora usa lotes de até 1.000 registros e retorna somente datas alteradas.
- Datas repetidas preservam semântica sequencial: primeira entrada no modo insert-only, última na coleta com correção. Valores iguais não alteram timestamps; primeira data alterada continua determinando recálculo.
- `performance/validate-rate-batches.ts` confirmou equivalência com SQL sequencial, rerun sem mudanças e preservação de timestamps, com rollback integral no banco dedicado. Medição do worker atualizado ainda pendente.

### Cobertura de taxas calculada uma vez

- Com histórico de taxas preenchido pelo worker, dashboard atingia timeout SQL de 15 s. Consulta `referenceRateAveragesSql` repetia verificação de cobertura de dez anos após join/agregação das taxas. CTE de cobertura agora materializada uma vez.
- Validador comparou SQL anterior em janela curta e confirmou janela completa/gap com médias determinísticas, em 73,7 ms e 46,9 ms. Remoção de eventos de cobertura foi revertida integralmente. EXPLAIN ANALYZE BUFFERS em `backend/performance/rate-coverage-0018.json`.
- Timeout original mantido. Próximo: reexecutar HTTP com worker atualizado e registrar backlog/queries dos jobs em lote.

### Validação com worker ativo

- Suite backend de integração completa passou: 45 testes, em serviços descartáveis locais. Inclui parser PDF, cache, sessões, regras financeiras e RabbitMQ. Hooks também validaram tipos e suite unitária nas mudanças de fonte.
- Comando válido de taxas de 01/01/2020 até 03/10/2026 concluiu com oito queries e 65,8 ms; confirmação `completed` do consumidor conferida. Amostra anterior de cinco queries era retry por intervalo inválido e foi excluída da evidência de sucesso. Relatório `worker-verification-0018.json`.
- Diagnóstico HTTP com worker ativo segue reprovado: dashboard frio p95 3.528 ms, até 3.688 queries; transações frias 202 ms, mas hits/304 ainda fazem SQL durante invalidações. Relatório `worker-active-diagnostic-0018.json`.
- Nova configuração monetária padrão USD exige conversões do fixture BRL. Provedor de moedas permanece bloqueado no ambiente local e precisa de fixture própria; consultas por data e jobs repetidos de câmbio exigem batching e invalidação por mudança efetiva. Esses cenários não constituem infraestrutura saudável nem foram aprovados.
- Próximos: fixture de câmbio, leituras históricas em lote, jobs sem invalidação vazia, guest/IndexedDB e matriz oficial.

### Demanda pontual de câmbio

- Cotação atual deixou de ser solicitada por mera presença de moeda em transação histórica. Backend deriva demanda atual de valores não zero; guest deriva posições de saldos e movimentos não zero, com deduplicação por moeda/data.
- Projeção backend ignora empréstimos pagos, recorrências sem configuração/encerradas e metadados sem valores. Projeção guest ainda exige revisão da seleção prévia de moedas.
- Regressão: mil movimentos BRL e dois USD no mesmo dia antigo exigem uma cotação histórica, nenhuma cotação atual e nenhuma coleta de previsão. Cenário sem valor estrangeiro exige zero cotações.
- Próximo: jobs de taxas apenas para lacunas comprovadas, incluindo histórico salvo antes das unidades de coleta; completar seleção de demanda de projeção guest.

- Motor financeiro também deixa de pedir fatores para contas zeradas, movimentos zerados e reservas vazias durante consumo. Transferências futuras ainda incluem moedas das contas envolvidas. Dez testes do motor financeiro passaram.

### Coleta de taxas somente para lacunas

- Agendamento de CDI/SELIC considera taxas já persistidas e intervalos cuja ausência de publicação foi verificada. Divide janela em trechos cobertos e lacunas; publica somente lacunas, reutiliza unidades existentes e conclui unidades pendentes/falhas já cobertas.
- Worker reconsulta cobertura antes de baixar unidade histórica, inclusive jobs antigos. Comandos explícitos de correção preservam comportamento próprio.
- Prontidão das médias considera datas salvas sem exigir novo download para gerar marcador de cobertura.
- Testes de dez anos com apenas dois dias ausentes produziram um único intervalo; solicitação repetida não republicou. Dias verificados sem publicação não geraram download. Suite de integração completa passou em serviços locais descartáveis.
- Logs `currency-rate-history-fetch` correspondem a câmbio: janela de previsão é 365 dias, não dez anos. Só moeda estrangeira efetivamente necessária deve criar demanda; backlog previamente registrado continua sendo recuperado. Print sem datas/base/origem não comprova se demanda é antiga ou nova.
- Próximos: concluir seleção de projeção guest/cartões, fixture de câmbio e validações oficiais de performance.

### Demanda de câmbio em projeções

- Backend e guest selecionam moedas de recorrências com ocorrências pendentes dentro do horizonte solicitado; cartões também ignoram recorrências encerradas, sem configuração, já materializadas ou sem valor.
- Guest deriva demanda de saldos não zero, parcelas/faturas a vencer, empréstimos não pagos e transações futuras contabilizadas na moeda de lançamento. Moeda original de compra já contabilizada não cria demanda por si só.
- Conta principal e contas envolvidas seguem incluídas quando movimentos futuros precisam delas, preservando transferências, insuficiência de saldo e liquidação de faturas em outra moeda.
- 21 testes direcionados passaram, incluindo recorrências fora do período e movimentos estrangeiros fora do horizonte. Janela de previsão cambial permanece 365 dias conforme regras de negócio; somente demanda efetiva inicia coleta.
- Próximos: fixture de câmbio, batching de leituras, invalidações por mudança efetiva e matriz completa de aceite do plano.

### Corrida de inicialização da moeda

- Causa reproduzida para demanda cambial nova em contas BRL: painel e gráfico consultavam dashboard com USD provisório antes de carregar preferência explícita BRL. Essa conversão temporária podia registrar coleta de previsão por 365 dias.
- Consultas consolidadas agora aguardam preferência resolvida para o proprietário atual; skeleton permanece até resolução. Cache já inclui moeda na chave.
- Regressão no navegador: sem guarda, duas consultas USD aconteceram enquanto preferência BRL estava bloqueada. Com guarda, zero consultas antes da preferência; painel e gráfico usam somente BRL após resolução, sem demanda de histórico cambial.
- Três testes de navegador passaram, incluindo localização/troca/persistência de preferência e herança de moeda em formulário. Build frontend passou. Todas as requisições externas foram interceptadas; nenhum serviço compartilhado foi alterado.
- Jobs de câmbio previamente registrados continuam recuperáveis; print sem datas/base/origem não identifica individualmente a idade da demanda. Dez anos correspondem apenas a CDI/SELIC; câmbio projetado usa 365 dias.

## Retomada aprovada - 2026-10-09

Complementar cobertura de ações e concluir etapas pendentes deste plano. Prioridade: confirmação de salvamento de compras, persistência por diferença, apresentação restrita à compra solicitada e espera de lock limitada a 250 ms com fallback sem publicação. Confirmar resultado persistido sem aguardar recargas derivadas; fluxos dependentes aguardam leitura explicitamente.

Diagnóstico estático: saveCreditBook regrava histórico integral e sincroniza dívidas por compra; respostas de mutação apresentam livro inteiro antes de filtrar; lock distribuído espera até 30 segundos; frontend aguarda invalidação/refetch para confirmar. Causa dos 20 segundos exige baseline instrumentado, não inferência por contagem SQL.

Suíte deve incorporar escritas/jornadas, validação do próprio executor, fontes externas locais simuladas, métricas obrigatórias e cobertura sem falso positivo. Manter metas existentes, três rodadas de pelo menos 25 amostras, cargas 1/5/20 e fixtures 10/10 mil/100 mil. Relatórios parciais não encerram aceite global.

Progresso da retomada:

- [x] Revisar plano e identificar caminhos compartilhados de espera/regravação.
- [x] Capturar baseline e corrigir cache, persistência e confirmação frontend.
- [ ] Ampliar runner e testes de performance para escritas e jornadas.
- [ ] Executar matriz, corrigir demais violações e registrar antes/depois.
- [ ] Validar plataformas disponíveis e encerrar aceite somente com cobertura integral.

Próxima etapa: validar fallback de cache e persistência incremental contra regressões financeiras e fixture dedicada. Alteração preexistente em packages/sql/migrations/app/refs/db.json permanece fora dos commits.

### Confirmação de escrita e diagnóstico da retomada

- Persistência incremental e lock de 250 ms versionados em `5c35b11f`. Diagnóstico local com 10 mil transações: criação passou de 2.739-2.747 consultas de negócio e 6,87-11,26 s para 46 consultas e 193-881 ms. Cinco amostras, sem aceite oficial.
- Frontend invalida imediatamente e confirma escrita sem aguardar refetch. Conteúdo anterior permanece montado; opção `awaitRefetch` atende fluxos dependentes. Seis testes de cache passaram.
- Navegador release mediu resposta, confirmação e dados atualizados separadamente. Rodada concorrente reprovou: p95 confirmação 2.529 ms, atualização 3.796 ms. Resultado exige repetição sem builds/testes concorrentes e investigação dos spans.
- Plano permanece aberto; cobertura e plataformas incompletas não constituem aceite global.

### Redução adicional do trabalho financeiro

- Planos de parcelas persistidos em lote; criação em 48 vezes passa de 93 para 46 consultas de negócio no diagnóstico. Materialização indexa ocorrências/reembolsos em memória; replay não atualiza totais iguais.
- Reparcelamento apresenta somente compra original e substitutas. Contrato preserva formato; histórico não relacionado deixa de compor resposta.
- Snapshot de sincronização troca uma consulta de rateio por transação por leitura em lote. Auditoria identificou esse crescimento linear com histórico; cenário HTTP específico incluído na suíte em desenvolvimento.
- Regressões financeiras e executor passaram. Integração completa em execução local descartável. Metas de latência ainda exigem medição isolada; rodada concorrente permanece reprovada.

### Executor e investigação de importações

- Executor consolidado: destinos dedicados, redirects recusados, seleção validada, fixtures/câmbio fixos, três rodadas de 25 amostras e cargas 1/5/20, percentis por ação, SQL total/auth/negócio e associação de spans/CPU/event-loop/memória. Métrica ou ação obrigatória ausente impede aprovação.
- Cobertura HTTP ampliada para 26 cenários, incluindo pagamento, sync e parsing/revisão de mil registros. Inventário de rotas/telas/jornadas continua expondo pendências. Matriz oficial ainda não executada.
- Diagnóstico revelou descarte de extrato com 1.004 queries e fatura com 2.006 queries; revisões sem aplicação agora são descartadas em lote, e fatura evita procura de alvo sem registro externo. Consultas de tags/rateios usam arrays SQL; duplicação tem índice por data/valor e identidade externa.
- Relatório sanitizado `backend/performance/reports/purchase-retomada-0018.json` preserva baseline e primeira correção. Diagnóstico do navegador incluía overhead do Playwright; medição foi corrigida para clique/DOM na própria página e exige repetição.
- Suite completa de integração passou após batching de parcelas/sync. Mudanças posteriores em revisão externa precisam nova regressão. Android sem adb, desktop sem tauri-driver e iOS indisponível nesta máquina Linux: aceite nativo pendente.

### Navegador release e contratos dos cenários

- Navegador mede clique até confirmação no DOM, resposta e recarga separadamente, long tasks e navegação pelos oito módulos principais. Três rodadas de 25 amostras na execução oficial; diagnóstico reduzido nunca aprova aplicativo.
- Catálogo de moedas autenticado envia cookies; visitante evita chamada ao endpoint autenticado. Navegação acusa respostas de negócio inválidas em vez de ocultá-las.
- Diagnóstico após correções: pagamento de empréstimo p95 192 ms, evento de dívida 172 ms, parsing/revisão/descarte de fatura com mil itens 5.984 ms agregado. Orçamento de parsing é 30 s, revisão/descarte mantêm 1 s. Necessário repetir relatório após ajuste desses orçamentos.
- PDF retorna página de 50 itens e contador de mil pendências; suíte verifica paginação em vez de exigir mil itens na resposta.

- Descarte de extrato após batching: cinco consultas, 89-188 ms em cinco amostras. Caso extremo com mil lançamentos iguais retorna 29,7 MB de candidatos a duplicação e ainda reprova revisão (<1 s); preservado como `statementImportDuplicates`, sem esconder violação na fixture normal.
- Matriz recusa porta API ocupada, usa health público, encerra processos próprios ao interromper e retorna falha quando inventário global permanece incompleto. Revisão/descarte não herdam orçamento de 30 s do parser.

- Spans do extrato normal ainda identificaram SELECTs com cerca de 13 s. Busca de referências externas trocada de milhares de condições para `ANY` parametrizado. Regressão de descarte em lote corrigida: fixture deve criar revisão concreta, não estado BANK_PENDING sem item de revisão.

### Captura de referência após redução de consultas

- Cinco amostras por ação, histórico de 10 mil transações e release local, sem builds simultâneos. Criação simples p95 341 ms; edição 315 ms; 48 parcelas 315 ms; reparcelamento 361 ms. Até 49 queries de negócio, sem regravação do histórico integral.
- Extrato normal com mil itens: parsing p95 3.040 ms/25 queries; revisão 843 ms/16 queries; descarte 118 ms/5 queries. Cenários passaram seus orçamentos nessa rodada diagnóstica.
- Relatório sanitizado `backend/performance/reports/financial-actions-reference-0018.json`. Não substitui três rodadas, cargas 1/5/20, históricos completos e plataformas.
- Executor usa mesmo cálculo de percentis para leituras/escritas, exige spans e campos numéricos completos. Antecipação de empréstimo e avanço/replay de recorrência acrescentados; validação real ainda pendente.

### Leitura derivada após escrita persistida

- Seis listagens principais preservam dados e componentes montados quando recarga falha. Status compartilhado informa atualização pendente/erro e oferece retry com feedback; erro inicial ainda mostra estado de falha completo.
- Revisão React: sem novos efeitos ou estado derivado; consultas permanecem nos consumidores; componente de status separado; scopes de mutação e navegação preservados.
- Regressão no navegador provoca falha de GET após POST bem-sucedido e exige confirmação persistida, cartão ainda visível e retry. Execução exige build atualizado; pendente enquanto diagnóstico IndexedDB está ativo.

- Rateios do snapshot usam `ANY` também para participantes e pessoas, evitando expansão de milhares de condições no SQL. Regressão completa em banco descartável em execução.

### Storage visitante

- Diagnóstico real em Chromium reprovou leitura integral de 100 mil registros: 7.328 ms; fixture levou cerca de 11 minutos para concluir. Índices simples `syncedAt`, `modifiedAt` e `deleted` não têm consumidores e foram removidos na versão 16.
- Teste de upgrade v15 preserva registro e migração financeira concluída; mantém isolamento e exclusão estrita de `modifiedAt === since`. 14 assertions passaram. Remoção de índices exige nova medição, não resolve por inferência o custo de leitura integral.
- Navegação inicial e confirmação de compra também reprovaram na rodada anterior; artefatos mantidos em `/tmp/zaimu-browser-performance`, sem aceite global.

### Registro de demanda cambial

- Trace do dashboard identificou 1.916 queries e 10.760 ms no primeiro pedido de histórico cambial. Unidades de 365 dias, vínculos, cobertura e geração agora usam operações em lote; outbox recebe eventos em lote na mesma transação.
- Regressão dedicada cobre 730 unidades de duas moedas, dia previamente coberto, repetição sem republicação e rollback após falha de publicação. Builds backend/frontend passaram; integração e nova medição pendentes.
- Integração anterior completa passou, incluindo regressão de descarte de revisões externas; executor passou 15 testes/68 assertions.

- Batching cambial validado pela integração completa e hooks. Matriz valida socket Docker local antes de qualquer operação e usa volume dedicado em disco para não consumir RAM com dois milhões de transações. Relatórios registram memória livre e carga no começo/fim.
- Navegação e atualização após compra passam a medir frame/DOM dentro do navegador. Espera de observação pode durar 60 s sem alterar orçamento de 1 s; falhas de performance continuam reprovadas.

### Sugestões de transferência

- Navegação real encontrou bloqueio de CPU em `GET /transactions/transfer-suggestions`: 296.236 ms, duas queries e 205 s de CPU com histórico de 10 mil. API deixou de responder até health enquanto comparava todos os pares.
- Comparação agora indexa data/valor/tipo/minuto, elimina horários ausentes e só verifica buckets compatíveis. Preserva limite de 60 segundos, ordem, contas distintas e rejeições. Regressão cobre 10/10 mil/100 mil registros.
- Endpoint entra no orçamento frio/quente/304 e usa geração existente de `transactions:list`, invalidada também por aceitação/rejeição. Nova medição pendente.

- Caso denso com 100 mil horários iguais na mesma conta também evita todos os pares por agrupamento de conta. Hooks de tipos/unidade passaram no comparador.
- Navegação identificou HTTP 401 no progresso cambial: leituras de histórico e médias de juros não enviavam cookies quando frontend/API tinham origens distintas. Ambas passam a enviar credenciais; regressão de navegação exige zero respostas de negócio com erro.

- WebKitGTK 2.54.1 acessível via GI, embora tauri-driver não esteja instalado. Diagnóstico separado prepara contexto ephemeral, bloqueia rede externa por proxy local e mede oito rotas visitante. Não equivale a aceite Tauri/mobile; histórico grande e long tasks continuam explícitos.
- Relatório JSON do Playwright conserva falhas mesmo quando cenário termina antes de produzir métricas.

- Repetição release: sugestões caíram de 296.236 para 1.908 ms (duas queries), removendo bloqueio global. Lookup também passa a excluir horários nulos no SQL, pois jamais compõem sugestão válida. Nova captura pendente; meta de 1 s não foi relaxada.
- Regressão real de POST bem-sucedido seguido de GET 500 passou: confirmação permanece visível, cartão continua montado e retry recupera leitura.

- Fixture de navegador usa `accountName`, campo real do contrato do cartão; observador de confirmação encerra após resultado. Diagnóstico WebView também recusa execução encerrada com rotas ausentes.

### Jornada de autenticação

- Executor inclui login, sessão com validação de titularidade, logout e leitura anônima. Cookies ficam privados e separados da identidade original da fixture; erro de titularidade encerra sessão criada.
- Executor passou 17 testes/81 assertions, incluindo limpeza e ausência de cookies nos relatórios. Medição real dessa jornada ainda pendente; signup/reset/revogação não estão cobertos por esse cenário.

### Evidência WebView e relatórios interrompidos

- WebKitGTK 2.54.1 executou oito rotas visitante vazias: cartões 817 ms, transações 932 ms, recorrências 518 ms, empréstimos 507 ms e ajustes 716 ms. Contas 1.061 ms e dívidas 1.005 ms reprovaram; dashboard terminou sem heading/prontidão após 60 s. Relatório versionado conserva timeout e ausência de long tasks.
- Diagnóstico Chromium de compra foi interrompido na recarga entre amostras. Harness agora conserva métricas parciais em finally, exige quantidade completa e permite 60 s de observação sem alterar meta de 1 s. Reexecução ainda necessária.

### Demanda cambial repetida

- Upsert diário regravava unidades existentes mesmo sem alteração. CTE insere somente ausentes e reúne unidades já existentes sob advisory lock por série. Cobertura nova e agendamento continuam reavaliados.
- Regressão PostgreSQL passou: 730 unidades/11 queries, 729 publicações únicas, xmin de todas as unidades preservado na repetição e rollback em falha. Integração completa ainda em execução; nova medição HTTP necessária.

### Referência de autenticação e confirmação visual

- Integração backend completa passou após CTE cambial; todos os hooks dos três commits locais passaram. Alteração preexistente em migrations/app/refs/db.json preservada.
- Autenticação real: cinco ciclos sem erros/identidade divergente; login p95 1.177 ms reprova, sessão 81 ms, logout 162 ms, sessão anônima 41 ms. Bcrypt custo 12 mantido. Orçamento por ação preserva reprovação que percentil agregado não demonstra.
- Chromium release: cinco compras concluídas e removidas; zero erros de página, confirmação DOM p95 1.609 ms e dados utilizáveis 3.079 ms. Long tasks 615-1.437 ms acumulados por amostra. Meta de 1 s continua reprovada; host compartilhado e matriz oficial pendente.
- Relatório sanitizado auth-browser-reference-0018.json registra resultados completos e limites. 0018/0012 permanecem abertos; cobertura integral, crescimento oficial 10/10k/100k, falhas Redis/carga mista/workers e plataformas ainda não têm evidência completa.

### Retomada da matriz oficial

- Primeira execução oficial com 20 identidades abortou preparação: logins compartilhavam IP e receberam HTTP 429. Executor passa IP local simulado por identidade, preservando limites de autenticação.
- Jornada HTTP de sugestão cria duas transações com horário no limite de 60 s, exige sugestão, rejeita e verifica invalidação; limpeza remove ambos os lançamentos e conta mesmo após falha. Executor passou 18 testes/84 assertions.
- Parsing volta ao orçamento original de 15 s do 0018; limite de 30 s fica exclusivo ao snapshot sync. Rodada oficial precisa repetir após correção da preparação.

### Projeção com calendário por combinação distinta

- Rodada oficial interrompida após descobrir GET dashboard com 78 queries e até 10.947 ms em fixture de dez transações. Autenticação/carga fria continuam reprovadas e relatório parcial preservado em /tmp/zaimu-performance-matrix-corrected.
- Contexto de juros deduplica associação por moeda e calendário por país/ano. Mesmas funções transacionais mantêm fontes, overrides, advisory locks e disponibilidade; quantidade de contas deixa de multiplicar registro idêntico.
- Três regressões/15 assertions passaram, com 10/10k/100k contas, anos duplicados, país ausente, cobertura incompleta e falha de registro. Build, integração e nova captura release pendentes.

### Renderização da grade de cartões

- Grade passa a componente memoizado com dados e callbacks estáveis. Abrir/fechar modal e alterar estado pendente da compra deixam de recriar controles e modais de edição de todos os cartões.
- Busca de conta por cartão usa Map; ordenação e filtros permanecem derivados dos dados. Sem novos efeitos, sem atualização otimista de valores financeiros e sem mudança no escopo de pending.
- Revisão React aplicou memo na fronteira cara, manteve queries compartilhadas no consumidor comum e callbacks tipados. Build e medição release ainda necessários.

### Recuperação de medições interrompidas

- Encerrar runner com SIGTERM durante matriz perdia agregados concluídos, embora logs HTTP permanecessem. Journal JSONL registra início e término de cada grupo uma vez, com escrita fora da latência medida.
- Leitor conserva grupos concluídos e cenário pendente; cauda incompleta fica explícita. Namespace, objetos, ordem e duplicação são validados. Recuperação sempre reprova aceite e identifica ausência de relatório/telemetria completos.
- Executor passou 22 testes/102 assertions, incluindo arquivo real, erro de storage e corrupção. Hook de calendário passou unidade completa; build backend isolado passou. Captura release após correções permanece pendente.

### Fixtures de contas e evidência após calendário

- Criação de conta auxiliar e cenários de conta/transferência passam país explícito, exigido pelo contrato; preferência ausente da fixture não pode provocar HTTP 400 antes da medição. Regressão verifica país no request.
- Diagnóstico real: sugestão/rejeição p95 242 ms, conta 172 ms, transferência 85 ms; cinco amostras por cenário, sem erros, titularidade e limpeza preservadas. Relatório transfer-country-reference-0018.json não constitui aceite global.
- Dashboard após deduplicação ainda reprova: frio p95 25.576 ms/68 queries; quente 101 ms e 304 75 ms com uma query total. Host tinha load average próximo de 32, impedindo comparação sob infraestrutura saudável; custos de projeção e fallback precisam investigação adicional.
- Executor passou 22 testes/103 assertions. Matriz oficial e medição frontend release continuam pendentes.

### Tela de cartões após evolução dos contratos

- Carga inicial passa a usar /financial-accounts/options, projeção explícita de identificação, nome, tipo, moeda, visibilidade e nome da instituição. Uma consulta, sem cálculo de saldos, replay, políticas de juros ou snapshots legados. Namespace de contas preserva invalidação e isolamento; cache de opções não substitui snapshot financeiro local.
- Grade não depende mais de contas completas. Edição busca apenas conta selecionada no clique; formulário de criação monta ao abrir. Catálogo de instituições deixa de carregar em cada formulário fechado. Opções visitante vêm diretamente dos registros locais, sem replay de saldos.
- Integração verifica ownership, cartões escondidos, campos exatos e uma consulta. Cenário de performance dedicado exige frio abaixo de 1 s/uma query e quente/304 abaixo de 100 ms/zero SQL. Regeneração SDK usa exportador backend e Kubb, sem edição de código gerado. Validação em andamento; não constitui aceite global.
- Sugestões de pagamento dispensam tags/rateios do livro e usam cache por usuário/data, com invalidação existente de cartões. Teste release registra paths iniciais, exige ausência de contas completas/catálogo de instituições e verifica detalhe apenas após clique em editar.

- Opções da tela filtram CREDIT_CARD no SQL e no storage visitante; poupança, dinheiro e recompensas nem entram na resposta inicial. Regressão inclui conta de dinheiro do mesmo dono para garantir corte por tipo.
- Primeiro smoke de navegador parou em autenticação HTTP 503 por orçamento Redis, com host em load average ~64. Integração das opções passou (5 assertions); transferências passaram 13 casos/54 assertions. Restante da integração encontrou @prisma/cli ausente no worktree, corrigido por dependência local. SDK do primeiro hook foi interrompido após mais de nove minutos sem concluir; gates serão repetidos integralmente.

- Diagnóstico HTTP local, cinco amostras/um usuário/dez transações: opções frias p95 292 ms/uma query de negócio; quente 22 ms e 304 20 ms/zero SQL total. Relatório sanitizado cards-context-reference-0018.json conserva amostras, spans, recursos, cobertura incompleta e reprovação global.
- Comparação de payload na mesma fixture: listagem integral 4.739 bytes/três contas/30 campos; opções 293 bytes/dois cartões/seis campos, redução de 93,8%. Tempos dessa comparação são MISS contra HIT e não representam ganho controlado de latência.
- Build backend e release frontend passaram após exportação e geração SDK atualizadas. Dois testes Chromium (1440×900 e 390×844) passaram leitura mínima, carregamento de detalhe no clique, erro/retry e descarte. Dez capturas finais inspecionadas em /tmp/zaimu-cards-browser-results; mensagem de erro agora ocupa linha própria e preserva botões.
- Integração ampla detectou divergência preexistente: normalized-refunds espera bloquear excesso de reembolso, enquanto implementação/migração atuais o permitem; docs/business-rules.md ainda descreve bloqueio. Assertion falha antes da remoção do trigger de replay e contamina casos seguintes. Nenhuma regra financeira alterada nesta correção; aceite financeiro/global permanece pendente.

### Inventário após mudanças de contratos

- Inventário anterior continha 145 rotas/22 telas. Varredura por nome de arquivo omitia preferências e health e registrava /comparison sem prefixo /dashboard. Geração agora exporta declarações e lê os caminhos realmente montados: 219 operações OpenAPI, dez ações Better Auth e 29 telas.
- Fingerprint das fontes, telas, gerador e orçamentos impede execução de acceptance/matriz com inventário antigo. Checagem ocorre antes de conexão/preparação. Exportação permanece local, sem executar endpoints. Quatro testes/20 assertions passaram para prefixos compostos, módulos auxiliares, configuração vazia/inválida, alteração de fontes e cobertura parcial.
- Relatório de cartões atualizado com inventário atual; rotas ausentes de cenários continuam pendentes e bloqueiam aceite global. Regra recente no final de business-rules permite crédito excedente; alinhamento dos testes antigos e isolamento do trigger de rollback estão em validação separada.

### Regressões financeiras com contratos atuais

- Testes normalizados permitem créditos concorrentes acima do principal, conforme regra recente já implementada. Rollback compara snapshots completos dos reembolsos e política institucional; trigger de falha sempre é removido em finally.
- Casos HTTP mantêm rejeição por cronologia inválida; seleção de antecipação prepara parcelas materializadas antes de consultar. Evidência de reembolso importado conserva parcelas e crédito integral, sem exigir cancelamento automático removido pela regra mais recente. Trechos antigos contraditórios do documento foram sincronizados.
- Finance compartilhado passou 65 testes/299 assertions; executor de performance passou 25 testes/119 assertions. Integração normalizada passou 17 de 18 casos: aprovação de 125 compras excedeu timeout funcional de 30 s em host com load average ~16. Orçamento mantido; consultas auxiliares por item estão sendo investigadas antes de repetir aceite.

### Aprovação de importações e persistência alterada

- Aprovação ainda consultava rateio, identidade, origem Open Finance, política de recompensa e revisões por item. Contextos agora carregam em lote; política/cotação são reutilizadas somente dentro da transação por cartão, dono, moeda e data. Alias bancário mantém detecção de conflito e rollback atômico.
- Persistência reúne compras, planos, parcelas e referências alteradas em lotes de até 500 linhas; tags iguais compartilham operação. Titularidade é validada por conjuntos. Compras realmente novas sem rateio/vínculos não fazem buscas e limpezas de dívida vazias; compras existentes e vínculos transferidos preservam reconstrução.
- Reconciliação de pagamentos deixava todas as faturas com novo updatedAt a cada chamada. Atualiza somente valores alterados, numa instrução. Regressão compara xmin de todas as faturas e exige preservação em replay sem mudança.
- Aprovação de 125 compras caiu de 1.556 para 189 queries após agrupamento. Regressão ampliada para mil compras passou com 166 queries/limite 200, preservando rollback e timeout funcional de 30 s; aprovação medida em 9.456 ms, SQL 6.627 ms. Uma amostra funcional não representa p95 nem aceite de latência. Relatório import-approval-context-0018.json conserva diferenças de fixture e limitações.
- Integração final completa passou 157 testes/1.518 assertions em 21 arquivos, incluindo 19 casos normalizados. Unidade backend passou 658 testes/2.051 assertions; hooks de tipos, cobertura, lint e formatação passaram. Build backend final passou; inventário regenerado após as correções automáticas. Matriz oficial e plataformas permanecem pendentes, sem aceite global.

### Jornadas de aprovação e reconciliação de fatura

- Executor acrescenta aprovação de mil compras e reconciliação explícita com compra existente. Cartão exclusivo por amostra evita alterar fixture-base; remoção da conta em finally limpa também importações aprovadas e livro materializado. Preparação/limpeza não entram na latência das ações.
- Leitura posterior exige preservação de identidade na reconciliação, valores/descrições distintos, quantidade de compras e principal integral nas parcelas. Orçamento de aprovação/reconciliação continua 1 s; parsing mantém 15 s.
- Testes controlados cobrem lote e falhas de identidade, principal, aprovação e limpeza. Hooks normais passaram. Primeira captura release falhou antes dos cenários por HTTP 503 na autenticação/orçamento Redis, com load average ~60.
- Captura corrigida da reconciliação concluiu cinco amostras sem erros financeiros: parsing p95 2.571 ms/76 queries, reconciliação 1.359 ms/56 queries, aprovação 2.651 ms/141 queries, leitura 1.285 ms/13 queries. Metas CRUD permanecem reprovadas. Alvo manual é criado após parsing para evitar reconciliação automática.
- Aprovação de mil itens excedeu deadline de 60 s; limpeza/preparação seguintes sofreram timeout SQL e espera de lock. Relatório invoice-journeys-reference-0018.json conserva falhas, amostras e recursos; host sobrecarregado impede atribuir regressão ou ganho por tempo. Investigar persistência/locks em ambiente estável antes de nova matriz. Nenhum aceite global inferido.

### Moeda padrão sem SQL nas leituras quentes

- Dashboard e comparação resolviam moeda antes do cache, causando uma consulta mesmo em HIT/304. Resolução agora ocorre somente dentro do loader; chave distingue header de localização e versão do contexto. Preferência usa namespace currencies:preferences por usuário; fallback por localização continua fora do valor armazenado. HIT/304 também dispensam consulta ao cache auxiliar de moeda.
- PATCH de preferência passa pela transação/fence/outbox existentes e invalida preferência e dashboard. Sync global também invalida preferência. Leitura durante gravação ignora cache; rollback não publica moeda não confirmada.
- Integração dedicada passou três testes/16 assertions: uma consulta fria, zero consultas quentes, isolamento entre usuários, fallback USD, invalidação do dashboard, commit e rollback. Hooks de tipos, unidade/cobertura, lint e formatação passaram. Integração ampla passou 95 casos e parou em uma falha de abertura de conexão Redis no teste de autenticação; restante não executado. Build e geração OpenAPI/SDK passaram. Matriz continua pendente.
- Manifesto obrigatório passa a registrar também testes das jornadas de fatura, executados anteriormente pela suíte isolada de performance.

- Comparação ganha cenário HTTP próprio, com frio/quente/304 e mesmas metas do dashboard. Primeira captura desta retomada, sob carga alta, não publicava cache após esgotar orçamento Redis e foi interrompida; não representa aceite nem comparação controlada. Regeneração OpenAPI/SDK passou, sem alteração de contrato público.

- Captura release após mover resolução para loader confirmou dashboard quente p95 24 ms e 304 15 ms, zero SQL total; comparação quente 17 ms/zero SQL. Cenário novo detectou 304 da comparação virando HTTP 422 por validação do wrapper de status. Retorno passa a definir set.status=304 e retornar null, conforme demais rotas. Nova captura pendente. Frio continua reprovado (5.099 ms/46 queries no dashboard, 2.534 ms/44 queries na comparação), sem comparação controlada com diagnósticos antigos.

- Captura final após correção do 304: comparação quente p95 21 ms e 304 52 ms, ambos com zero SQL total e status corretos; dashboard 304 50 ms/zero SQL. Grupo quente do dashboard reprovou (11.763 ms/44 queries) por fallback Redis durante carga alta; frio reprovou nas duas rotas (16.406 ms/46 queries e 5.084 ms/44 queries). Relatório dashboard-currency-cache-reference-0018.json inclui amostras, telemetria, host e leitura intermediária em HIT. Nenhum resultado desfavorável removido do aceite.

### Índice diário de rendimentos no replay

- Perfil de cinco GETs frios identificou conversões repetidas de datas nas buscas de rendimentos por dia. Fixture de dez transações também contém 1.826 rendimentos, de 2021 a 2026. Pesos brutos do profiler incluem idle do pool; diagnóstico usa amostras ativas/callsites, sem atribuir tempo ocioso ao cálculo.
- Replay conectado agrupa rendimentos por dia uma vez. Mantém ordem original, manual excluído bloqueando automático e primeira ocorrência automática; feriados continuam escolhendo primeira ocorrência automática não excluída.
- Unidade passou 29 testes/41 assertions, incluindo limite linear de leituras de data para 10/10 mil/100 mil registros e precedência em fim de semana/dia útil. Captura anterior sem profiler: 4.288 ms, 205 ms SQL, 46 queries; corpo preservado para comparação integral. Validação release após índice e aplicação equivalente no visitante em andamento.

- Visitante aplica mesmo agrupamento por dia, sem alterar convenção de datas nem ordem dos lançamentos. Regressões combinadas passaram 73 testes/103 assertions: 29 backend e 44 frontend, incluindo 12 combinações de paridade conectado/visitante. Visitante também limita leituras de datas a trabalho linear em 10/10 mil/100 mil registros.

- Builds backend/frontend passaram (Vite com configLoader runner para evitar diretório temporário compartilhado sem permissão). Corpo integral do dashboard antes/depois conserva 180.223 bytes e SHA-256 idêntico. Captura única passou de 4.288 para 2.804 ms, com SQL variando de 205 para 353 ms; não constitui comparação p95 controlada.
- Diagnóstico release de cinco amostras: dashboard frio p95 1.488 ms/44 queries, comparação fria 702 ms/44 queries, contas frias 6.508 ms/7 queries; SQL domina consulta de contas e será investigado separadamente. Quente/304 das três rotas passou com zero SQL; sync p95 1.130 ms dentro de seu orçamento específico. Contagem de queries e demais metas mantidas; sem aceite global. Evidência em yield-day-index-reference-0018.json.

### Compilação SQL da projeção de regras do cartão

- Listagem de três contas gastava 7.814 ms em EXPLAIN ANALYZE, dos quais 7.719 ms compilando JIT/288 funções. Diagnóstico SET LOCAL jit=off em transação somente leitura levou 2,6 ms; nenhuma configuração global alterada.
- Projeção repetia cinco vezes toda resolução do perfil para extrair campos. CTE MATERIALIZED resolve regras uma vez por conta e preserva extração/casts/fallbacks existentes. Mesmo JIT padrão: 181 ms, 81 funções, sem inlining/otimização cara; contagem de contas e contrato permanecem iguais.
- Regressão SQL cobre perfil arquivado padrão, histórico efetivo/futuro, nulos, cashback ausente e taxa zero. Integração e captura HTTP em andamento. Evidência inicial em account-rules-jit-reference-0018.json; orçamento de 1 s e aceite global continuam pendentes.

### Isolamento do orçamento funcional do lote

- Integração detectou teste de mil compras excedendo 30 s porque somava preparação, aprovação com rollback e nova aprovação; Promise continuava após timeout e alterava faturas durante assertion seguinte. Aprovação individual registrada levou 13.833 ms/166 queries.
- Preparação passa ao beforeAll do grupo; rollback e retry da mesma importação têm testes próprios, cada operação com 30 s. Asserções de atomicidade, mil itens pendentes após falha, limite de 200 queries e preservação de pagamentos permanecem. Sem mudança no orçamento de performance de produção. Nova integração pendente.

- Materializar apenas expressão reduziu custo, mas p95 frio ainda ficou em 1.238 ms. EXPLAIN mostrou estimativa de 9.100 linhas na projeção tardia após joins, embora só existam três contas. Materializar contexto das contas antes dos joins levou custo estimado a 232 e execução a 2,8 ms, sem JIT escolhido pelo planejador padrão. Campo interno é removido do JSON; filtro de dono e ordenação preservados. Teste da consulta verifica owner e campos internos ausentes. Captura HTTP final e integração em andamento.

- Auditoria da fixture encontrou CreditCard/RewardsAccount com reltuples=-1: seed analisava somente parte das tabelas e repetia análise a cada usuário. Preparação agora analisa banco dedicado inteiro uma vez, após todas as identidades. Não altera configuração de produção nem encobre regressão da consulta: correção SQL foi medida antes dessa mudança de estatísticas.

- Auditoria da consistência temporal encontrou limite do runner: proxy Date fixa JavaScript, mas SQL CURRENT_DATE continua seguindo relógio real do PostgreSQL. Aceite com relógio fixo entre camadas permanece pendente; diagnósticos anteriores não comprovam essa invariância.

- Preflight agora consulta CURRENT_DATE antes de medir. Execução oficial recusa divergência com data JavaScript; diagnóstico preserva ambas as datas e clock.consistent=false. Não altera relógio/configuração do host ou banco. Regressões cobrem datas diferentes, ausentes, inválidas e diagnóstico explícito.

- Captura HTTP final conserva corpo integral de 4.739 bytes e SHA-256 idêntico. Diagnóstico de cinco amostras passou: contas frias p95 145 ms/7 queries totais, quente 42 ms/zero SQL, 304 35 ms/zero SQL. Host em load average ~23 e integração concorrente; resultado não representa comparação controlada nem matriz oficial. Executor passou 31 testes/131 assertions.
- Captura diagnóstica com auditoria temporal: frio p95 520 ms/7 queries, quente 55 ms/zero SQL, 304 110 ms/zero SQL (reprovado). Datas registradas: aplicação 04/10/2026, PostgreSQL 29/10/2026. Execução oficial recusada antes de medir, exit 1. Ambos diagnósticos permanecem no relatório; sem aceite global. Suíte controlada passou 34 testes/142 assertions.
- Integração ampla final passou 167 testes/1.569 assertions em 23 arquivos: projeções arquivadas, ownership/contexto, preferência/fences/rollback, importação de mil compras com rollback e retry separados, replay sem alteração de xmin, broker/retry/DLQ, Redis e recuperação de rendimentos. Execução finalizou exit 0; metas de latência globais permanecem pendentes.
- Após incorporar commit concorrente de impostos importados, builds backend/frontend, exportação OpenAPI e geração SDK passaram novamente. Inventário atualizado registra 230 operações (220 OpenAPI e dez Better Auth), 29 telas e 18 jornadas. Novas operações continuam pendentes até execução de cenário correspondente.

### Reuso do contexto de rendimentos

- loadYieldAccounts consultava contas, históricos, perfis e políticas antes de carregar novamente esses mesmos dados para replay dos lotes tributários. Agora retorna contas enriquecidas do próprio input do replay, acrescentando somente snapshots de lotes. Catálogo tributário continua carregado antes do cálculo.
- Regressão de integração compara contexto completo, histórico efetivo, país e lotes de duas contas do mesmo usuário; orçamento exige somente uma query adicional (catálogo tributário) sobre loader do replay. Lista vazia exige zero SQL. Validação em andamento após incorporar mudanças concorrentes de instituições.

- Integração após mudanças concorrentes detectou wrapper getImportTaxSources sem operação OpenAPI correspondente. Endpoint já está exportado; seletor passa a usar getCreditCardImportsByIdTaxSources gerado, mantendo codificação do ID e mesma resposta. Wrapper manual duplicado removido. Contrato será verificado novamente antes de aceite.

### Restauração da preferência entre amostras

- Reprodução real do cenário currencyPreference encontrou cleanup HTTP 500 ao restaurar null. Primeira amostra deixava BRL persistido e alterava contexto de moeda de cenários posteriores. DTO já admite null; validação passa a permitir remoção da preferência e manter validação de moedas não nulas.
- Executor também exige que resposta de restauração corresponda ao valor original, incluindo null. Regressão simula servidor que restaura corretamente e servidor que ignora reset mesmo retornando HTTP 200. Captura conectada após correção em andamento.

- Integração com schema e alterações concorrentes atuais passou 172 testes/1.612 assertions em 23 arquivos. Reuso do contexto passou regressão real de orçamento SQL e lotes. Regressões de executor/replay/perfis passaram 122 testes/275 assertions; após reforço de cleanup, executor passou 36 testes/148 assertions. Hooks normais passaram em todos os commits.
- Fixture de dez transações foi reconstruída com seed real e schema atual numa cópia temporária de migrações; referências do repositório preservadas. ANALYZE concluído: FinancialAccount=3, CreditCard=2, RewardsAccount=0. Builds backend/frontend release e OpenAPI passaram; inventário atual contém 231 operações, 29 telas e 18 jornadas.
- Captura após seed: contas frias p95 160 ms, quente 30 ms, 304 10 ms; dashboard frio 1.860 ms e comparação fria 1.721 ms reprovados; quente/304 zero SQL. Primeiras leituras também prepararam calendário/histórico, sem descarte das amostras.
- Preferência: reprodução anterior falhou em cleanup HTTP 500 e deixou BRL no banco. Após correção, cinco amostras concluíram sem erros, p95 de edição 136 ms; consulta independente confirmou preferência null após limpeza. Original null restaurado no banco dedicado antes da reprodução corrigida.
- Fixture recém-semeada não tem preferência e usa fallback USD; corpos preservados da comparação anterior de rendimentos usavam BRL. Falha de cleanup explicava mudança de contexto entre cenários. Não atribuir variação de tempo/queries somente à otimização de replay.
- Captura final preserva reprovações: contas frias p95 981 ms; dashboard frio 4.152 ms/61 queries, comparação fria 1.847 ms/107 queries; comparação quente 172 ms mesmo com zero SQL. Sync p95 3.510 ms dentro de 30 s. Datas continuam divergentes; relógio fixo, matriz oficial, falhas de infraestrutura e plataformas permanecem pendentes. Evidência completa em yield-context-and-fixture-reference-0018.json; nenhum aceite global.

### Calendário preparado sem locks nem gravações repetidas

- Leituras frias repetiam lock e INSERTs por país da moeda, mesmo com associações CLDR completas. Preparação agora verifica todos os intervalos da moeda numa consulta; falta ou versão antiga conserva caminho transacional existente. Não usa cache em memória que possa ocultar exclusões administrativas.
- Cobertura anual atual usa uma consulta sem lock; versão antiga ou cobertura ausente continua com lock, rechecagem e geração. Cobertura administrativa completa e estado indisponível da versão atual permanecem preservados.
- Regressões adicionadas: USD com múltiplos países, orçamento de uma consulta por preparação existente, xmin inalterado, recuperação após exclusão de vínculo/versão antiga, precedência administrativa e indisponibilidade. Integração e diagnóstico em andamento; aceite global permanece pendente.

- Preparação ausente também passa a gravar países, intervalos e moedas em três lotes, sob lock existente; calendário insere feriados em um lote preservando exclusões administrativas. Regressões impõem até sete queries na recuperação de moeda com muitos países e até dez na geração anual, incluindo transação. Quantidade de feriados/países não pode gerar SQL por registro.

### Cotações históricas carregadas em lote

- Dashboard consultava snapshots das duas bases por data histórica. Leitura nova reúne pares distintos em uma consulta; somente pares completos e válidos dispensam fluxo existente. Snapshot da moeda de destino continua obrigatório. Datas/pares ausentes conservam downloads, limites de concorrência e tratamento individual de falhas.
- Prefetch é local à chamada, sem cache global que esconda correções. Falha na leitura em lote retoma caminho anterior; cotação atual mantém data de publicação. Testes e comparação financeira em andamento.

- Calendário validado em integração completa: 175 testes/1.629 assertions; versão com lote de câmbio: 176 testes/1.633 assertions, 23 arquivos, zero falhas. Unidade direcionada: 17 testes/62 assertions, incluindo 10/10 mil/100 mil demandas, destino ausente, snapshots alterados entre leituras e fallback após falha. Hooks normais e build release backend passaram.
- Mesma fixture dedicada, sem seed nem alteração de preferência: base/calendário/calendário+câmbio retornam corpos completos idênticos por SHA-256. Última captura manteve checksums e quantidades de transações/compras/faturas antes/depois das leituras. Algoritmo do checksum antigo não foi preservado; não alegar equivalência de checksums persistidos entre todas as etapas.
- Diagnóstico de cinco amostras: dashboard frio base 2.055 ms/63 queries, calendário 2.168 ms/53, calendário+câmbio 1.577 ms/52. Comparação fria: 772 ms/107, 978 ms/97, 483 ms/50. Calendário isolado não demonstrou redução consistente de latência. Quente/304 finais com zero SQL e p95 abaixo de 100 ms. Dashboard frio e ambos os orçamentos SQL seguem reprovados.
- Evidência versionada em `backend/performance/reports/calendar-and-currency-batch-reference-0018.json`, com amostras, telemetria, ambiente, hashes e limitações. Inventário regenerado: 231 operações/29 telas/18 jornadas. Aceite global permanece falso: relógio PostgreSQL divergente, matriz oficial, cobertura integral de ações, falhas de infraestrutura, navegador e plataformas ainda pendentes.

### Restauração direta de fatura no frontend

- Relato de requests sequenciais `statements?limit=100` na tela de cartões reproduziu caminho de link antigo com `statement` sem `card`: frontend percorria cada cartão e paginava seu histórico até localizar a fatura. Novo endpoint resolve somente `creditCardId` por ID da fatura e titular autenticado, sem replay, paginação nem apresentação financeira.
- Frontend passa a fazer uma consulta de dono, valida cartão contra lista visível e abre somente histórico do cartão selecionado. Visitante consulta registros locais da identidade atual. Link com `card` continua dispensando resolução. Regressões de quantidade constante, ausência e erro adicionadas; HTTP/SDK/browser em validação.

### Retomada da validação de proprietário da fatura (08/11/2026)

- Endpoint validado com quatro cenários HTTP: sessão obrigatória, proprietário correto, ID ausente e fatura de outro usuário. Consulta autenticada exige exatamente uma query de negócio, separada da autenticação. Todos passaram também na repetição com serviços exclusivamente locais descartáveis.
- SDK regenerado e tipos de backend, frontend, SQL e finance aprovados pelo hook. Build release frontend aprovado. Fixture de navegador atualizada para fornecer o calendário exigido pelo bootstrap; capturas dos modais usam o próprio dialog para não omitir portais em screenshots de página inteira.
- Cenários de navegador passaram em 1440 e 390 px: lista sem históricos, lookup único, loading, abertura somente do cartão selecionado, ausência, erro e nova tentativa. Capturas inspecionadas em `/tmp/zaimu-owner-browser/`. Devido a ERR_NETWORK_CHANGED/ECONNRESET da máquina, a execução final forneceu os assets do mesmo build diretamente por interceptação Playwright em um script temporário; APIs permaneceram simuladas. Isso valida comportamento e apresentação, não latência de rede nem aceite de performance.
- Suíte ampla de integração não foi aprovada: a execução local avançou sem falhas de asserção até falhar preparando outro banco descartável por ECONNRESET. Primeira tentativa herdou URLs DEV do ambiente; repetição explicitou URLs vazias para Postgres/RabbitMQ e Redis dedicado em loopback. Não usar a tentativa herdada como evidência de ambiente local isolado.
- Merge de atualização passou tipos e testes do hook, mas o lint bloqueou exclusivamente no `turbo.jsonc` já presente na main (trailing commas). Esse merge usou a exceção documentada para falha preexistente; o commit da fixture passou todos os hooks normalmente. Logs locais: `/tmp/zaimu-owner-merge-hook.log`, `/tmp/zaimu-owner-local-integration-2.log`, `/tmp/zaimu-owner-static-final.log`.
- Esta entrega conclui a restauração direta de fatura. Plano 0018 permanece aberto: relógio PostgreSQL, leituras frias, matriz oficial, cobertura integral e plataformas nativas continuam sem aceite global.

### Relógio operacional do benchmark continua avançando

- Auditoria da retomada encontrou `Date.now()` congelado pelo proxy global. Isso distorcia idade do cache, TTL de sessões e qualquer deadline baseado no relógio civil, enquanto Redis e PostgreSQL continuavam avançando.
- Ambiente e profiler passam a instalar relógio deslocado: inicia no instante da fixture e avança por `performance.now()`, preservando construção explícita de datas, subclasses e restauração do relógio original nos testes. Não altera relógio do host nem do banco.
- Regressões verificam avanço do relógio, redução de TTL, término de polling, semântica de construtores e rejeição de referência inválida. Seis cenários direcionados passaram (29 assertions), incluindo bloqueio oficial por divergência PostgreSQL.
- Esta correção elimina congelamento operacional; não resolve ainda o relógio financeiro entre camadas. Sessões/timestamps JS continuam deslocados e SQL mantém tempo real. Capturas anteriores com congelamento não comprovam comportamento temporal de autenticação/cache. Aceite oficial permanece bloqueado; próxima etapa exige relógio de domínio explícito e evidência JS/SQL, preservando tempo real para autenticação, locks e auditoria.

### Separação explícita dos relógios financeiro e operacional (retomada em 2026-11-09)

- Removido proxy global de Date do ambiente de performance. Defaults financeiros passam a usar `businessNow()`, inclusive calendários compartilhados, materialização, projeções, validações, rendimentos e históricos. Auditoria, autenticação, TTL, retries e leases preservam relógio nativo.
- Cutoffs financeiros SQL usam expressão explícita `businessDateSql`, com fallback em CURRENT_DATE. Apenas conexões dedicadas de performance configuram `zaimu.business_date`; não há reescrita de SQL nem alteração do relógio PostgreSQL. Inserts existentes de recorrência já fornecem o cursor explicitamente, sem depender do default histórico do schema.
- Provider é compartilhado entre launcher e bundle; comparações propagam a referência no job do worker descartável. Preflight registra e verifica separadamente avanço e proximidade dos relógios operacionais.
- Validação em andamento. Consulta somente leitura no PostgreSQL dedicado confirmou data financeira 2026-10-04 e data operacional 2026-11-09, com clock_timestamp avançando. Matriz oficial e aceite global permanecem pendentes; capturas anteriores não são revalidadas por esta alteração.

### Medição de faturas de cartão em segunda stack isolada (2026-11-14)

- Ambiente: stack local separada (projeto compose `zaimu-performance-main`, PostgreSQL 55595, Redis 6495, RabbitMQ 56895, API 3435, banco `zaimu_performance_main`), criada com as novas variáveis `PERFORMANCE_*` (commit `chore(backend): parametrize performance stack ports...`; padrões inalterados). Seed de main: 10 mil transações, 20 usuários (cada cartão com 240 compras, 24 faturas); release build de main. A stack padrão de outra sessão não foi tocada. Máquina de 4 CPUs com load average 15-34 durante toda a captura (outras sessões), então latências absolutas estão inflacionadas e são diagnósticas, nunca aceite.
- `acceptance.ts --diagnostic` cenário `creditCards` (`GET /credit-cards/`, cinco amostras, um usuário): frio p95 7.361 ms (mediana 2.086 ms; 4-6 queries); quente p95 2.236 ms com duas amostras MISS; 304 p95 1.901 ms com uma MISS (demais 25-147 ms, 0 SQL). Reprova todas as metas sob essa carga. Consulta pesada do livro (CTE `visible_cards` com UNION ALL de cartões, faturas, compras, parcelas, reembolsos, cobranças e pagamentos): `EXPLAIN (ANALYZE, BUFFERS)` 877 ms de execução + 95 ms de planejamento, 3.359 buffers, 5.050 linhas jsonb; Seq Scan em `CreditPurchaseRecord`, `CreditInstallmentPlan` e `CreditInstallmentRecord` (33.600 linhas lidas para 2.400 úteis). Custo cresce com o banco inteiro enquanto o planejador não usar índice por cartão.
- Faturas (script descartável fora do repositório, login e `captureRequest` do executor; Redis de dados limpo antes de cada leitura fria; cartão `perf-card-01..03`, 24 faturas/240 compras por cartão): `GET /credit-cards/:id/statements?limit=24` frio 478-3.162 ms (mediana ~900 ms; 14 queries, 14,3-14,5 KB); quente 44-149 ms com 0 queries; 304 27-183 ms com 0 queries. `GET .../statements/:statementId` frio 444-1.439 ms (16 queries, 15,4 KB); quente 29-73 ms com 0 queries; 304 24-155 ms. Livro completo `/:id/book` frio 2.638-3.359 ms, 13-14 queries, 266 KB (referência de replay integral). Várias leituras "quentes" voltaram MISS (cartão 3 lista, cartão 1 detalhe), com 14/16 queries, apontando falha de escrita/leitura do cache sob contenção (orçamento Redis de 100 ms), não ausência de ETag.
- Quantidade de queries constante: 14 na lista de faturas para limit 5/12/24/100 e para segunda página; 16 no detalhe, inclusive fatura mais antiga. Bytes crescem só com o limite (3,0 KB em 5; 14,5 KB em 24; 15,0 KB em 100, porque o cartão tem 24 faturas). Ou seja, a paginação ainda carrega o livro inteiro do cartão (hidratação antes da página): o custo por request independe de limit/cursor.
- Decomposição por requisição (telemetria da API, medianas): lista de faturas 681 ms de parede, 70 ms de CPU de processo, 386 ms de SQL medido pela API; detalhe 551 ms, 103 ms CPU, 347 ms SQL; livro 3.053 ms, 549 ms CPU. Com `log_min_duration_statement=0` (revertido) o PostgreSQL gastou ~130 ms no total das 14 queries de uma lista (maior: 54 ms para parcelas por cartão). Logo o tempo de parede é dominado por 14-16 round-trips e escalonamento de CPU sob load alto, e o trabalho intrínseco é pequeno (~130 ms SQL + ~70-100 ms CPU de replay/serialização) para 240 compras por cartão; replay só pesa no livro completo (550 ms CPU).
- Metas do plano nesta fixture: leitura quente/304 com 0 SQL e p95 < 100 ms foi atendida na maioria das amostras de faturas, mas p95 depende de reduzir MISS espúrios e ruído da máquina; frio p95 < 1 s não foi demonstrado (mediana ~0,9 s sob load 20-30, outliers 1,4-3,2 s) nem refutado; query count constante com paginação está atendido (constante, porém alta: 14/16).
- Recomendação: checkpoints persistidos ainda não são necessários para esta fixture; o custo medido é SQL por quantidade de round-trips e escopo (livro inteiro por request), não CPU de replay. Prioridade: (1) paginar/selecionar antes de hidratar (faturas e detalhe devem ler somente compras/parcelas/cobranças da fatura e saldo anterior agregado), reduzindo 14/16 queries para constantes menores; (2) substituir o Seq Scan da CTE de `/credit-cards/` por filtro/índice por cartão e evitar `to_jsonb(row)` de colunas não usadas; (3) investigar MISS espúrios do cache em leitura quente. Reavaliar checkpoints somente com fixture de cartão maior (milhares de compras por cartão) e com a máquina ociosa, já que o livro completo (550 ms CPU em 240 compras) escala linearmente com o histórico e é o ponto onde projeções persistidas se justificariam.
- Pendências: capturas feitas com host saturado; repetir com load baixo e fixture de cartão grande antes de decidir sobre checkpoints; nada aqui constitui aceite. Stack temporária derrubada ao final (`docker compose -p zaimu-performance-main down -v`).

### Varredura de rotas e otimizações da retomada de 2026-11-14/16

- Ferramenta `backend/performance/sweep.ts` (leitura apenas) mede cada GET inventariado em frio, quente e 304, com ids reais da fixture. Primeira varredura cobriu 75 de 245 rotas; 170 foram puladas com motivo (146 mutantes, administrativas, externas, sem dados na fixture). Relatório em `backend/performance/reports/route-sweep-0018.json`. Diagnóstico apenas: host com carga 13-40, vale o ranking, não as magnitudes. `coverage.json` continua inteiramente `pending`.
- Piores rotas na varredura (p95 frio): `/dashboard/comparison` 21 s+ (timeout), `/loans/planner/context` 25 s+ (100+ queries, 2 MB), `/dashboard/` 18,5 s (50 queries), `/monthly-budgets/summary` 9,7 s (49 queries, sem cache), `/credit-cards/` 3,2 s. Causas listadas no relatório são hipóteses, em verificação.
- Entregas: lazy-load do recharts (dashboard e planejador); índice por proprietário e leituras compartilhadas no modo visitante (`DB_VERSION` 18); saldos de contas calculados uma vez por listagem; ajustes de saldo com concorrência limitada; recálculos de rendimento deduplicados por conta; cronograma de empréstimo calculado uma vez; materializador de cartões com concorrência 4; totais de movimentos do dashboard em uma passada; catálogo de instituições carregado uma vez na fila de revisão.
- Cliente Redis: Bun `RedisClient` fica permanentemente falho se a primeira conexão excede `connectionTimeout`; reproduzido com proxy TCP lento. Cliente passa a reconectar (uma tentativa por vez) e a API conecta Redis antes de aceitar tráfego. MISS espúrio em leitura quente vinha de qualquer falha de leitura marcar o cache indisponível e avançar a época global; a época agora só avança em falha de escrita de fence/geração ou erro real de conexão. Orçamento de 100 ms por request inalterado. Evidência do 503 é fraca (duas partidas limpas, host carregado).
- Faturas: não existe design paginado ou incremental sólido sem checkpoints, porque cada fatura depende de todas as anteriores (carry, casamento de pagamentos por vencimento, preenchimento de ciclos). Leitura reduzida de 14-16 para 9-11 queries sem transação, sem consulta de tombstones, com lookups por chave primária e um replay em vez de dois quando a projeção recorrente não adiciona entradas. Equivalência: 5 testes de integração (146 assertions) contra cópia do código antigo, 120 livros aleatórios no pacote finance e SHA-256 idêntico em 30 respostas HTTP. Mediana fria caiu 15-30% em host mais quieto, sem ganho demonstrado em carga 35-40. Checkpoints persistidos continuam como única rota para leitura sublinear.
- `/credit-cards/` overview: índices necessários já existem; reescrita da CTE reduziu linhas lidas (108 mil para 45 mil) com saída idêntica, mas CPU não mudou (0,38 s), então não foi publicada. Custo real está em planejamento (35-95 ms, `workingDueDateSql` -> `institutionCardRulesSql`) e `to_jsonb`.
- Defeito achado pela varredura e corrigido: `GET /transactions/transfer-suggestions` retornava 500 (`time` é `time without time zone` e o filtro regex introduzido na otimização anterior exigia texto).
- Frontend: uma passada de `navigation.spec.ts` em diagnóstico mostrou `usableMs` cumulativo e 500/404 nas rotas; baixa confiança, não é aceite. Telas mais lentas por diferença: `/`, `/recurring`, `/loans`, `/credit-cards`, `/accounts`, `/transactions`.
- Pendências: correções de dashboard/loader, planejador de empréstimos, leituras sem cache e leituras de contas em andamento; matriz oficial, repetição com host ocioso, cobertura das 170 rotas puladas, fixture grande por cartão, validação nativa e plano 0018 seguem abertos. Nada aqui constitui aceite.

## Progresso: bundle frontend (perf-a4)

- Pré-carga de entrada (index.html, JS+CSS): 27 arquivos, 1.837 kB bruto / 434 kB gzip. O módulo IndexedDB do guest (`localStorage.ts`, 131 kB) entrava no bundle inicial pelo `__root` e pelo store de moeda. Passou a ser importado dinamicamente (`lib/local-meta.ts` como fachada lazy): 24 arquivos, 1.667 kB bruto / 382 kB gzip (-9% / -12%).
- Imports dinâmicos ineficazes (DashboardPeriodChart/recharts, LoanPlannerDialog, AssociateRecurrenceDialog) agora geram chunks próprios; build sem avisos `INEFFECTIVE_DYNAMIC_IMPORT`.
- Pendente: chunk `api` (651 kB, SDK gerado inteiro, pré-carregado), leituras integrais por proprietário no IndexedDB guest (paginação em memória por `localCursorPage`), virtualização de listas, profiling de commits React. Grafana responde `/api/health` mas não foi consultado (sem credenciais); métricas de frontend foram medidas pelo build local (`vite build`).

### Workers, outbox e agendador (varredura de performance, 2026-11-23)

- Grafana (Prometheus) alcançável sem credenciais. Em 24 h, `schedule.tick` somou ~922 s, dos quais `ensureReferenceRateBootstrapJobs` ~886 s (~0,6 s por tick por minuto): transação de escrita com advisory locks e varredura de cobertura de dez anos × 4 séries a cada minuto, disputando o pool com requests.
- Antes: ~0,6-0,85 s por tick, sempre. Depois: janela estável é revalidada no máximo a cada 30 min e na virada de data; ticks intermediários não tocam o banco. Não medido localmente (sem banco de performance ativo); redução esperada ~30× no trabalho do agendador.
- Outbox: confirmação de publicação passa de um UPDATE por evento para um UPDATE por lote (~125 mil claims/dia, ~230 mil INSERT/UPDATE no total).
- Polling ocioso do outbox: antes 500 ms fixos (~1,09 mi claims/7 dias); agora dobra até 2 s enquanto vazio e volta a 500 ms ao receber trabalho (~4× menos claims ociosos, latência máxima de comando +1,5 s só após inatividade). Sem LISTEN/NOTIFY no projeto; seria a alternativa para zerar o polling.
- Redis (Grafana, 1 dia): worker fez ~39,5 mil `beginFence` (~497 s, ~12 ms cada) e ~44,5 mil `redis.send`; cada par usuário×namespace gastava um EVAL e um `RedisBudget.run`. `beginWrite`/`finishWrite` aceitam vários usuários, com um token compartilhado, e `RedisCache.beginFences`/`finishFences` fazem um EVAL por 200 chaves (início, renovação a cada 30 s e término). Esperado: round trips ~ (usuários × namespaces)/200; validar no Grafana após deploy.
- `requestHistoryCollection`: 844 chamadas/dia, ~774 s (0,9 s cada), quase todas do bootstrap por minuto já resolvido pelo memo de 30 min. `windowDays` deixou de validar/parsear cada dia (`dateKey` + `shiftDay` por dia): valida só as pontas e avança 24 h UTC.
- Esperas de lock: no Grafana somam < 3 s/dia; não há ganho a perseguir. Prefetch dos consumidores segue 1 (`RABBITMQ_CONSUMER_PREFETCH`), sem evidência para mudar.
- `publishScheduleMaterialization` (Grafana, 1 dia, código antigo): 1.050 chamadas, 1.059 s (~1,0 s cada), dentro de `schedule.tick` (1.531 s / 1.042 ticks). Causa: `waitForConfirms` esperava todos os publishes em voo do canal, que era o mesmo dos consumidores e do publicador do outbox. `RabbitMqBroker` agora tem um canal de confirmação dedicado à publicação e cada `publish` aguarda só o confirm da própria mensagem (callback), sem serializar publicadores. Esperado: ~1 s → latência de um confirm (ms); validar no Grafana após deploy (não medido localmente: sem broker de performance).
- LISTEN/NOTIFY avaliado e não adotado. Outbox em 1 dia: 125.040 claims (318 s, ~2,5 ms cada), apenas 25,7 mil com publicação (`markPublishedMany`) e 7,3 mil `append`: ~99 mil claims ociosos, ~250 s/dia de banco, sem contenção medida. LISTEN exigiria conexão `pg` dedicada fora do pool, NOTIFY em cada escritor do outbox na mesma transação, reconexão/re-LISTEN e ainda um poll de segurança (notificações se perdem em queda de conexão e ficam inúteis atrás de pooler em modo transação). Ganho < 0,3% do tempo de banco não compensa o risco; o backoff até 2 s permanece. Reavaliar só se o poll ocioso aparecer como custo relevante no Grafana.

### Varredura backend: endpoints lentos e SQL (Grafana)

- Grafana (Prometheus/Tempo anônimos) em 1 dia: `/credit-cards/payment-suggestions` média 0,92 s e ~155 s acumulados; `readCreditBook` ~1.107 s acumulados, quase todo vindo desse endpoint (uma leitura completa por cartão, cada uma em transação própria). `/dashboard/comparison` média 7,9 s (worker de CPU) segue como maior pendência.
- Sugestões de pagamento agora leem cada livro pelo leitor de faturas sem transação (sem BEGIN/COMMIT, sem consulta de tombstones, sem resolver titular por cartão). Medição local antes/depois não executada: runner de integração indisponível (sem imagem `postgres:16` e migração falhou no Postgres de desenvolvimento); validar pela média do endpoint no Grafana após deploy.

### Sondas de escrita e contabilidade honesta de cobertura (2026-11-23)

- Executor ganhou sondas de escrita (`write-probes.ts`, `write-sweep-core.ts`, `write-sweep.ts`): 11 sondas cobrindo 17 rotas mutantes antes não medidas, com setup/limpeza fora da latência, limpeza em `finally` e métrica ausente nunca aprovando. Amplificação de escrita (queries/linhas por item extra) medida em compra 1 vs 12 parcelas e divisão de dívida 1 vs 8 participantes.
- `coverage.json` só é atualizado por `coverage-write.ts`, que recusa relatório diagnóstico, impressão digital antiga ou resultado vazio. Inventário atual: 266 rotas, todas ainda pendentes; 208 com motivo explícito de pendência, 41 cobertas por cenários existentes, 17 pelas novas sondas. 32 telas e 18 jornadas seguem pendentes com motivo.
- Testes do executor: 61 passaram. A execução diagnóstica real das sondas NÃO ocorreu (seed bloqueado pelo postcheck de migração de tags, já corrigido na main em `906944a2`); nenhuma medição nova nem violação registrada. Pendentes: rodar diagnóstico 10 mil/2 usuários, rodada oficial 3x25, `coverage-write.ts`, cenários das 208 rotas pendentes, telas/jornadas e plataformas.

### Frontend: chunk do SDK fora da pré-carga de entrada (perf-b4, 2026-11-23)

- Causa: quatro módulos alcançáveis da entrada (`query-tags`, `tax-catalog`, `stores/currency`, `use-open-finance`/`api/open-finance`) importavam o barrel `@/lib/api`, que reexporta `generated/api/index.ts` com os 256 clientes; o grafo estático ligava a entrada a todos e o chunk `api` (651 kB, 87 kB gzip) era pré-carregado. Agora importam diretamente os módulos usados (`generated/api/clients/*`, `hooks/*/useGet*` para as chaves de query).
- Antes/depois (`vite build`, arquivos de index.html: JS+CSS): 1.667 kB bruto → 1.119 kB (-33%); gzip -9 ~382 kB → ~330 kB. Chunk `api` (549 kB) passa a ser carregado sob demanda. Não medido em rede/LCP real.

### Frontend: índice de pagamentos por cartão no IndexedDB visitante (perf-b4, 2026-11-23)

- `readLocalCreditBook` e as transações de mover compra/atualizar livro liam todas as transações do proprietário (`ownerKey.getAll`) e filtravam `paymentCreditCardId` em memória, uma vez por cartão. `DB_VERSION` 20 cria o índice `ownerPaymentCard` (`[ownerKey, data.paymentCreditCardId]`); leituras usam `getPaymentsOfCreditCard`/`paymentRowsOfCard`, com varredura de fallback se o índice faltar (banco avançado pela limpeza de stores aposentados). Leituras que já recebem as transações pré-carregadas (dashboard, faturas) não mudam.
- Antes/depois: leitura por cartão passa de O(transações do proprietário) para O(pagamentos do cartão); teste cobre upgrade v19→v20, exclusão de linhas apagadas e isolamento de proprietário. Sem medição de tempo em 100 mil registros nesta máquina (load ~36). Pendente: telas de transações/dashboard visitante ainda leem tudo porque saldos diários exigem todos os movimentos (cálculo integral, candidato a worker incremental).
- Falha preexistente: `dataService.test.ts` "statement day approval…" falha igualmente antes e depois destas mudanças.

### Payload e listas de transações e cartões (perf-a2, 2026-11-23)

- Grafana (Prometheus, 1 dia): média de `/credit-cards/` 0,73 s, `/transactions/` 0,48 s, `/credit-cards/:id/statements` 0,72 s. Não há métrica de bytes por rota no Prometheus nem logs `http_request` no Loki; o tamanho das respostas não pôde ser medido em produção.
- Compressão: não adicionada. A API roda atrás de Caddy + Cloudflare (`compose.production.yaml`), que já comprime JSON; comprimir no Bun só adicionaria CPU no processo.
- `/transactions/` já pagina por cursor (limite 100) e omite campos nulos. Cotações do período agora são garantidas uma vez por dia e par de moedas, não por linha.
- `/credit-cards/`: a CTE de overview serializava `to_jsonb` da linha inteira de parcelas e encargos (colunas `currency`, `createdAt`, `updatedAt` nunca lidas pelo replay, em milhares de linhas). Passa a montar só os campos consumidos; saída do replay idêntica por construção.
- Antes/depois: não medido localmente (runner de integração indisponível); validar pela média de `/credit-cards/` no Grafana após deploy. Pendente: reduzir `to_jsonb(purchase)` (colunas `fees`/`userId` provavelmente não usadas, exige auditoria do pacote finance) e métrica de bytes por rota.

- `/dashboard/comparison` (média 7,9 s): o laço diário de `dailyForecast` precificava o rendimento líquido de cada conta a cada despesa, e o `YieldTaxLedger` varria e filtrava todos os lotes (com `slice` de data) em `eligibleBalance`/`netYield`/`accrueGross`. Agora os lotes anteriores ao dia são um prefixo da lista ordenada e a taxa por conta é reutilizada até o ledger receber outro fluxo. Benchmark sintético local (12 contas, 1.500 dias, 8 despesas/dia): ~2,3 s → ~0,6 s, saída idêntica. Números reais em produção ainda não reavaliados.
- `loadCreditBook` executa as oito leituras do livro (e depois regras de rateio e tags) em paralelo em vez de em série. Ganho depende de a conexão ser do pool; dentro de transação as consultas apenas enfileiram, sem regressão.

### Frontend: validação no navegador e `content-visibility` nas listas (perf-b4, 2026-11-23)

- Validação de 46f48201: o `index.html` do build não pré-carrega mais o chunk `api` (549 kB); ele só é baixado sob demanda.
- Validação de dd098bc5 (`tests/performance/guest-card-index.spec.ts`, Chrome estável, IndexedDB real, 10 cartões, leitura de um cartão, mediana de 5): 10 mil linhas, varredura por proprietário 756 ms → índice 107 ms; 100 mil linhas, 6.818 ms → 688 ms (~10×; máquina com carga 30-60, valores absolutos inflados, razão estável).
- Virtualização: as listas já são paginadas por rolagem infinita, então o DOM cresce só com o que o usuário carregou; uma biblioteca de virtualização com alturas variáveis quebraria a geometria, a busca da página e a acessibilidade. Em vez disso, cada seção de dia em `TransactionsList` usa `content-visibility: auto` com `contain-intrinsic-size: auto 240px`: conteúdo fora da tela deixa de ter layout/pintura, mas continua na árvore de acessibilidade e na busca do navegador; `ScrollArea` e a geometria não mudam.
- Antes/depois (`tests/performance/transactions-render.spec.ts`, 37 dias × 8 itens carregados, ~16,5 mil nós DOM): relayout forçado do documento 422 ms → 77 ms (~5,5×); em outra rodada 409 → 68 ms. P95 de frames e long tasks oscilam demais com a carga da máquina para serem conclusivos. Capturas desktop/mobile conferidas (sem corte de sombras nem mudança de geometria).
- Pendente: profiling de commits React com React Profiler em build de desenvolvimento; outras listas (cartões, dívidas) ainda sem `content-visibility`.

### Payloads sob medida para o frontend, cache de leituras e fechamento da retomada (2026-11-16 a 2026-11-25)

Complementa a varredura de 2026-11-14/16. Números são diagnósticos: host com carga 13-45, fixtures de 2 a 6 usuários com 10 mil a 100 mil transações. Nenhum item abaixo constitui aceite.

- Princípio adotado: as rotas servem este frontend, não são API genérica. Cada campo só sai da resposta quando nenhum consumidor o lê em nenhum modo (remoto, visitante, sync, cache otimista, testes). Na dúvida o campo fica. Contrato de `/sync` e ferramentas públicas ficou intocado; o DTO de livro de cartão ganhou uma visão própria para os diálogos de estorno.
- Bytes antes/depois, medidos com o cache Redis limpo antes de cada requisição:
    - `GET /currencies/catalog` 79.451 -> 2.898 B (só os códigos; nenhum chamador no frontend).
    - `GET /transactions?limit=50` 64.364 -> 28.452 B (-56%), `limit=100` 128.394 -> 56.506 B. Saem colunas de pagamento, `recurrenceOccurrenceDate`, `tagIds` derivável de `tags`, `targetCurrency` e valores nulos.
    - `GET /credit-cards/:id/book` 665.514 -> 269.441 B. A rota só serve os diálogos de estorno; charges, payments e tombstones deixaram de ir na resposta.
    - `GET /credit-cards/:id/statements/:id` 15.386 -> 11.551 B; lista de faturas 14.506 -> 12.321 B; `GET /credit-cards/` 23.332 -> 17.507 B (20 cartões); `GET /loans/` 13.666 -> 11.716 B.
    - `GET /loans/planner/context` 2.084.780 -> 1.545.300 B (-25,9%), toda a redução em `input.movements`; ids de movimento viraram posições de ordem de largura fixa (equivalência provada com 40 conjuntos aleatórios de 300 movimentos, JSON da previsão idêntico). Agrupar movimentos idênticos do mesmo dia foi descartado: o motor é sequencial, com limite por saldo e arredondamento por movimento.
    - `GET /dashboard/` 189.177 -> 168.926 B (-10,7%) sem `dailyBalances` e `referenceRatesAvailable`, que nenhuma tela lia; `/dashboard/comparison` inalterado (5.071 B).
    - Importações: `GET /credit-card-imports/:id` 30.597 -> 19.544 B; `GET /transaction-imports/:id` 35.491 -> 25.097 B (1.000 itens distintos) e 29,8 MB -> 12,6 MB no pior caso (candidatos de duplicata repetidos em todos os itens agora levam só os campos comparados). Lojas e categorias sem `userId`/`parentId`.
    - Rendimentos: nomes de conta enviados uma vez por página e `isSynced` só quando verdadeiro; contas e instituições sem colunas não lidas.
- Tempo: a redução de bytes não moveu a latência fria do planejador (13,7 -> 12,7 s) nem do dashboard (8,07 -> 8,02 s); o gargalo é o loader no servidor. Não há medida de CPU nem de disco para esses cortes.
- Dashboard: o loader deixou de consultar as datas de atividade por dia e de pedir saldos para elas (`activityDates` só era lido no próprio loader e em três testes). Comparação antigo x novo em PostgreSQL local descartável, visão própria e compartilhada, `comparisonOnly` ligado e desligado: JSON idêntico exceto o campo removido. A fixture não tem saldos de ledger, então a remoção dos pontos extras de saldo está coberta só pela análise dos consumidores. Consulta de movimentos de rendimento filtra por conta antes de expandir pernas (EXPLAIN isolado de ~560-980 ms para ~300-400 ms; `EXCEPT ALL` sem diferenças).
- Cache de leituras: `/monthly-budgets/summary` (quente 2.926 ms/48 queries -> 13,7 ms/0), contexto do planejador, contrato, próxima parcela, quitação (só insumos), `/debts/summary` e `/account-transfers/related-accounts` (quente 825 -> 11 ms) agora usam `DistributedCache` com ETag/304 e invalidação por mutação (excluir conta invalida os caches de empréstimos). `POST /loans/:id/simulate` deixou de invalidar caches. Planejador frio 26,1 -> 14,2 s e 117 -> 53 queries. O planejador pode servir dados com até 60 s de atraso, como o cache do dashboard.
- Faturas: não existe design paginado ou incremental sólido sem checkpoints persistidos, porque cada fatura depende de todas as anteriores. Leitura reduzida de 14-16 para 9-11 queries; equivalência com 5 testes de integração, 120 livros aleatórios e SHA-256 idêntico em 30 respostas. Mediana fria caiu 15-30% em host mais quieto, sem ganho demonstrado com carga 35-40.
- Cache e Redis: o cliente Bun ficava permanentemente falho se a primeira conexão excedesse `connectionTimeout`; agora reconecta e a API conecta antes de aceitar tráfego. O MISS espúrio em leitura quente vinha de qualquer falha de leitura avançar a época global; agora só avançam falhas de fence/geração e erro real de conexão. Um comando de worker que falhava deixava o fence preso por 120 s e fazia leituras de contas, dashboard e transações pularem o cache; corrigido. Orçamento de 100 ms por requisição inalterado.
- Defeito achado pela varredura e corrigido: `GET /transactions/transfer-suggestions` retornava 500 por comparar `time without time zone` com regex sem cast para texto.
- Frontend: recharts carregado sob demanda (dashboard e planejador); leituras do modo visitante compartilham uma leitura de transações por requisição e usam índice por recorrência (`DB_VERSION` 18); catálogo de instituições carregado uma vez na fila de revisão.
- Não feito, por não ser provável de provar ou por depender de decisão: loader do dashboard em paralelo (perderia o snapshot único e o ganho de espera é ~0,3 s; o restante é JSON de ~5 mil linhas e `groupByCard`); INSERT de coleta de histórico na leitura (só roda para moedas diferentes de BRL; adiar mudaria comportamento); conversão de moeda por linha; redução de varredura de saldos por checkpoint (fixture sem ajustes de saldo); reescrita da CTE de `/credit-cards/` (linhas lidas 108 mil -> 45 mil com saída idêntica, mas CPU igual em 0,38 s, então não publicada; custo real está em planejamento e `to_jsonb`); `recalculateStatementPayments` segue serial por dono por causa da ordem dos locks; `/recurring/` segue sem paginação para não mudar contrato; worker pré-iniciado do comparativo (~3,5-4 s de spawn) aguarda decisão por custo de memória.
- Incidente: um agente executou a suíte de integração com as variáveis `*_DEV_URL` herdadas do shell e usou os serviços remotos de desenvolvimento. O runner só cria e remove recursos com namespace próprio, mas a limpeza do RabbitMQ falhou; podem restar filas ou exchanges `zaimu_test_*` no servidor remoto, ainda não verificadas nem limpas.
- Pendências abertas: matriz oficial de aceite e repetição com host ocioso; 170 rotas fora da varredura (146 mutantes); fixture grande por cartão para decidir sobre checkpoints; validação nativa Android/iOS; `coverage.json` segue inteiramente `pending`.

### Payload de compras da CTE de `GET /credit-cards/` sob medida (2026-11-25)

- Auditoria do pacote finance (`replayOverviewStatements`, replay, previsão, projeção de recorrências, sincronização e consumo equivalente do modo visitante, que usa as mesmas funções puras): `to_jsonb(purchase)` enviava 27 colunas, mas o replay só lê id, creditCardId, purchaseDate, totalAmount, description, feeAmount, feeDescription, refinancingFeeAmount, bookingCurrency, cashback* (conta, valor, moeda, período e referências de rendimento), recurrenceId, recurrenceOccurrenceDate, externalId e createdAt, além das parcelas agregadas do plano. `fees`, `userId`, `currency`, `originalAmount`, `exchangeRate`, `storeName`, `time` e `updatedAt` nunca são lidos (`userId` vem de `book.card`; `storeName` só aparece em relatórios de compras; `time`/`updatedAt` apenas são escritos em edições). Lista conservadora: colunas referenciadas estaticamente permanecem, mesmo as que dados aleatórios não mostraram influenciar a saída.
- Implementação: constante `creditOverviewPurchaseJson` monta somente essas colunas com `jsonb_build_object`; representação jsonb de cada coluna é a mesma de `to_jsonb(row)`. Dashboard mantém seu próprio SQL (`load-dashboard-data.ts`) com o mesmo `to_jsonb(purchase)`; fica como próximo passo de mesma natureza, fora desta frente.
- Prova: teste de integração `credit-overview-purchase-fields.integration.test.ts`, com 12 sementes aleatórias (1-3 cartões BRL/USD, compras parceladas com importadas, reembolsos com cancelamento, encargos, pagamentos, cashback, recorrências inexistentes) comparando SQL antigo (`to_jsonb`) x novo: mesmo número de linhas, `toEqual` e SHA-256 idêntico dos extratos em quatro datas/horizontes, incluindo previsão futura (mais de 200 extratos comparados). Segundo teste remove as oito colunas do payload antigo e confirma saída idêntica; controle confirma que remover `totalAmount`/`purchaseDate` altera a saída (o harness é sensível). Executado com PostgreSQL descartável local, sem serviços remotos.
- Medição (stack local isolada, PostgreSQL 16 em 55795, banco `zaimu_performance_cardsql`, 10 mil transações e 20 usuários, 43.200 compras, 20 usuários lidos 5 vezes; executada direto no SQL da CTE e no replay, não pelo executor HTTP, que exigia imagens indisponíveis na máquina). Host NÃO estava ocioso: load average 25-37 por outras sessões, então tempos são relativos (old/new alternados no mesmo processo). Queries: 1 antes e depois. Linhas: 101.000. Bytes lidos da consulta (JSON das 20 respostas): 58,6 MB -> 50,6 MB (-13,7%); só compras: 39,5 MB -> 31,5 MB (-20,4%). SHA dos extratos idêntico nas duas versões (`3f0bac8d...`). Buffers compartilhados idênticos (22.314 hits). SQL mediana por usuário 211-215 ms -> 158-162 ms (-25%), p95 249-299 ms -> 217-234 ms; EXPLAIN ANALYZE 160-189 ms -> 134-142 ms; replay total dos 20 usuários 373-508 ms -> 287-368 ms. Ganho demonstrável em bytes (determinístico) e consistente em duas repetições de tempo, mas modesto: o Seq Scan por cartão e o custo de planejamento permanecem.
- Aceite global continua falso: tempos sob carga alta, executor HTTP/frio oficial não repetido para este ponto.

### Frontend: `content-visibility` em dívidas, recorrências, empréstimos e revisão de importação (2026-11-25)

- Aplicado o mesmo padrão de `TransactionsList` (`content-visibility: auto` + `contain-intrinsic-size: auto <altura>`), sempre no elemento que já possui a própria borda/sombra, para que a contenção de pintura não corte sombras: linhas de lançamento de dívida (`DebtEventItem`, 96 px), cartões de pessoa (`DebtPersonCard`, 120 px), cartões de empréstimo (`LoanCard`, 260 px), linhas de recorrência (`RecurringListItem`, 76 px) e o cartão de cada dia na revisão de importação de transações (`ImportReviewDateSection`, 480 px). Primeira tentativa na recorrência aplicou o estilo ao cartão inteiro da lista e não trouxe ganho (cartão único visível por completo, medido 262 ms contra 276 ms); movido para as linhas. `frontend/src/routes/credit-cards/**` e a revisão de fatura de cartão não foram alterados.
- Medição: `tests/performance/lists-render.spec.ts` (Chrome estável, modo visitante, IndexedDB real, 300 recorrências, 200 pessoas, 400 lançamentos numa pessoa). Os dois modos alternam na mesma página carregada (sobrescrita por `!important`), 7 rodadas, mediana do relayout forçado do documento. Host não ocioso durante a captura (load 12-30 por outras sessões); valores absolutos inflados, razão é o dado útil.
    - Recorrências (12.071 nós): 249-316 ms -> 23-35 ms (~8-10x).
    - Cartões de pessoas em Dívidas (7.368 nós): 125-130 ms -> 16-21 ms (~6x).
    - Lançamentos de uma pessoa, diálogo com ~350 itens carregados (17.209 nós): 323-455 ms -> 56-86 ms (~5-7x).
    - Três execuções completas deram resultados na mesma faixa.
- Capturas desktop (1280x900) e mobile (390x844) de recorrências, dívidas e diálogo de lançamentos conferidas em `/tmp/zaimu-browser-performance/`: sem corte de sombras, sem mudança de geometria. Empréstimos e revisão de importação não foram medidos (exigem fixture de empréstimos/API de importação); a mudança neles é idêntica e só foi verificada pelo build.
- Pendente: profiling de commits React (React Profiler em build de desenvolvimento) nas telas de transações e dashboard não foi feito nesta rodada; nenhuma correção de re-render foi aplicada.

### Comparação do dashboard: onde o tempo realmente está (2026-11-25)

- Ambiente: stack local isolada (projeto `zaimu-performance-cmpa`; PostgreSQL 16 em 55695, Valkey local em 6595, RabbitMQ 56995, API 3535, banco `zaimu_performance_cmpa`; as imagens `postgres:16` e `valkey/valkey` não existem nesta máquina, então foram usados `postgres:16-alpine` e o binário `valkey-server` do host). Seed de 10 mil transações e 20 usuários (cada cartão com 240 compras e 24 faturas). Build release; `acceptance.ts --diagnostic`, cenário `dashboardComparison` (`/dashboard/comparison?periodsBefore=1&periodsAfter=0`), cinco amostras, um usuário. O host não esteve ocioso durante a captura (load average 2 a 40; outras frentes semeavam bancos ao mesmo tempo), então latências absolutas são diagnósticas e nunca aceite.
- Antes: Redis frio 14.476 / 4.270 / 2.963 / 3.195 / 3.611 ms (a primeira amostra inclui aquecimento de SO e JIT; mediana 3,6 s, 3 queries na API, SQL medido na API de 1 a 4 ms porque a conta roda no worker); quente p95 7 ms; 304 p95 18 ms. CPU de processo por requisição fria de 2,8 a 3,9 s.
- Decomposição do worker descartável (build release, `new Worker` do bundle como na API, 5 execuções): total de 3,4 a 3,7 s. Importação dos módulos ~1,7 s (ponto de partida do worker 4 a 7 ms), cálculo ~1,7 s. Mesmo trabalho na thread principal, com módulos já carregados: ~0,9 s (consulta e leitura de dados ~0,85 s, cálculo puro ~60 ms). Em thread de worker a leitura de dados é ~1,5x mais lenta (1,1 a 1,5 s), e a primeira execução paga JIT frio.
- Profile (`bun --cpu-prof-md`): a importação gasta ~1,1 s em `packages/sql` -> `@prisma/orm-*`, que constrói escopos arktype e valida o contrato no carregamento do módulo; mais ~160 ms do barrel `~/modules/auth` (better-auth) puxado por `recurring/application/recurrences.ts`, ~60 ms de `date-holidays`. O cálculo é dominado por decodificação do pg (`toString` + `JSON.parse` de 2,9 MB de jsonb, ~35% do tempo de leitura), `loadYieldAccounts` (~75 ms), `calculateFinancialAccountYieldBalances`/`dateKey` (~65 ms), replay de faturas (`groupByCard` ~25 ms) e a consulta `monetaryBalancesSql` (~100 ms no servidor). Nenhuma função isolada passa de ~7% do cálculo: o ganho grande não está em algoritmo, está em não pagar importação e JIT a cada requisição.
- Otimização implementada (saída idêntica): `recurrences.ts` importa as verificações de propriedade de `~/modules/auth/ownership` em vez do barrel `~/modules/auth`, e o worker deixa de empacotar better-auth (bundle do worker 9,5 MB -> 8,1 MB); a consulta de visão geral seleciona somente as dez colunas de parcela que o replay lê em vez de `to_jsonb(installment)` (JSON 2,94 MB -> 2,74 MB; consulta de 226/308/351 ms -> 176/228/273 ms nas três execuções). Commit `4b3e61aa`.
- Equivalência: `backend/performance/profile-comparison.ts --dump` calcula 160 resultados (20 usuários x 4 formatos de consulta x BRL/USD, incluindo `excludeYields` e intervalo explícito) e grava JSON. Código antigo (patch revertido) e novo, com o banco no mesmo estado, produziram arquivos byte a byte idênticos (`cmp`). A primeira comparação divergiu só nos resultados USD do primeiro usuário porque a primeira execução ainda preenchia taxas de câmbio no banco; depois de estabilizadas, antigo e novo são idênticos. Saída do worker em BRL antes e depois também idêntica.
- Depois: Redis frio 5.125 / 4.435 / 3.400 / 3.512 / 3.823 ms (mediana 3,8 s) e worker isolado 3,2 a 3,7 s: dentro do ruído do host, sem ganho mensurável pela API. A otimização é correta e reduz CPU/bytes, mas é pequena perto do custo de iniciar o worker; não deve ser contada como resolução da pendência. Quente p95 7 ms e 304 p95 3 ms, 0 SQL, inalterados.
- Worker pré-iniciado/reutilizado (apenas medição, não adotado): com o worker já carregado e ocioso, a mesma conta leva 1,3 a 1,5 s (primeiro job) e 1,0 a 1,3 s em reutilização, contra 3,4 a 3,7 s com spawn frio (redução de ~60%). Custo de memória do processo: 36 MB sem worker; 170 a 177 MB com um worker ocioso e carregado (~135 a 140 MB por worker em standby); 225 a 260 MB durante/depois de jobs (o pico já existe hoje por requisição). Com `HEAVY_COMPUTE_MAX_CONCURRENT=2`, um standby permanente custa ~140 MB por instância da API mesmo sem tráfego. Não adotado: ganho de latência forte, mas o custo fixo de memória e a mudança de ciclo de vida do `offload` (flush de telemetria, relógio de negócio por job, limite de concorrência) são decisão de produto/infra.
- Recomendações, por ganho esperado: (1) manter o worker vivo por uma janela curta após o uso (TTL de ~30 a 60 s) em vez de standby permanente: paga os ~140 MB só enquanto o usuário navega e reduz requisições seguintes de ~3,5 s para ~1,2 s; (2) tornar o ORM do Prisma preguiçoso em `packages/sql` (carregar `@prisma/orm-*`/contrato só ao primeiro uso do ORM; `withRawTransaction` e `queryRaw` usam `pg` direto): corta ~1,1 s da importação do worker e também da partida da API, mas altera pacote compartilhado fora desta frente; (3) reduzir o jsonb de compras da visão geral (1,76 MB, `to_jsonb(purchase)` com 27 colunas) para as colunas que o livro de crédito usa, após auditar `credit-book.ts`: ~0,1 a 0,2 s no worker; (4) leitura de rendimentos e `dateKey` em `calculate-financial-account-yields.ts`: dezenas de ms.
- Pendências: aceite continua reprovado (frio p95 > 1 s, meta de 4 queries atendida apenas porque a conta ocorre no worker). Capturas com host compartilhado; repetir com a máquina realmente ociosa antes de qualquer decisão de TTL/standby. A stack temporária foi removida ao final.

### Carga de compras do dashboard limitada às colunas lidas pelo replay (2026-11-25)

- Auditoria: em `load-dashboard-data.ts` as linhas `purchase` da consulta de visão geral só são consumidas por `replayDashboardStatements` (a mesma função `replayOverviewStatements` do módulo de cartões) para fatura atual, previsão/projeção de recorrências e replay da comparação; `loan-planner-context`, `monthly-budget-summary` e `native-dashboard-books` apenas reutilizam o resultado de `loadDashboardRows`, sem ler compras diretamente. Portanto o dashboard lê exatamente as mesmas colunas auditadas para a CTE de cartões, e `creditOverviewPurchaseJson` foi reaproveitada sem lista própria.
- Mudança: `to_jsonb(purchase)` substituído por `creditOverviewPurchaseJson` na consulta compartilhada por dashboard e comparação (`comparisonOverviewSql`, também base de `overviewSql`). Linhas `installment`, `refund` e `charge` do dashboard continuam com `to_jsonb(row)`; ficam como próximo passo de mesma natureza.
- Prova: `dashboard/tests/dashboard-purchase-payload.integration.test.ts` carrega `loadDashboardRows` com 12 sementes aleatórias (reuso do gerador extraído para `creditCards/tests/credit-overview-seed.ts`), três janelas de datas/horizontes, modos dashboard e comparação, SQL antigo (constante trocada por `to_jsonb(purchase)` no texto da consulta) x novo, e compara SHA-256 da saída inteira (cartões, faturas atuais, faturas projetadas e `projectStatements`): 72 comparações, todas idênticas. O teste de integração anterior de cartões (3 testes) continua passando após a extração do gerador. Arquivo registrado em `scripts/testing/test-manifest.json`.
- Medição (PostgreSQL 16-alpine descartável em 55897, 300 usuários semeados, 20 usuários lidos 8 vezes, antigo/novo alternados): bytes jsonb da coluna de dados 718.767 -> 664.248 (-7,6% nos 20 usuários); tempo de cliente mediano 17,6 -> 17,3 ms (dashboard) e 14,27 -> 14,32 ms (comparação); `EXPLAIN ANALYZE` mediano 5,36 -> 5,82 ms e 6,01 -> 5,49 ms. Ou seja, diferença de tempo SQL indistinguível do ruído (load average 4-6, fixture pequena); o ganho demonstrado é só em bytes transferidos/decodificados. Na fixture de 240 compras por cartão o payload de compra é maior, mas esta medição não foi repetida lá.
- Aceite global continua falso; sem ganho de latência demonstrado, o commit é local e pode ser descartado se bytes isolados não justificarem a mudança.

### Profiling de commits React nas telas de transações e dashboard (2026-11-25)

- Ferramenta: `frontend/tests/performance/render-profile.spec.ts` (`bun run performance:render`, config `playwright.render-profile.config.ts`). Usa o servidor de desenvolvimento do Vite (build de desenvolvimento do React, necessário para `actualDuration`), modo visitante com IndexedDB real, rede externa bloqueada, relógio fixo em 2026-10-04 e 360 transações semeadas via `dataService` (≈150 dias). Um hook mínimo de DevTools registra, a cada commit, os componentes com `PerformedWork` (mesma regra de bailout do DevTools) e o tempo próprio; reporta commits, ms de commit, renders por componente e "gatilhos" (componentes renderizados cujo ancestral não renderizou). Opcional: `RENDER_PROFILE_SCREENSHOTS` e `RENDER_PROFILE_VIEWPORT`. Medidas diagnósticas: ms de dev (StrictMode, máquina compartilhada) não são orçamento de produção; contagens são o sinal comparável.
- Diagnóstico (antes): `TransactionsPage` re-renderizava todas as linhas carregadas a cada mudança de estado da página, porque `onEdit`/`onDelete`/`transactionMetadata` eram closures novas, `dailyEndingBalances` era um `Map` novo e o cabeçalho do dia recebia um elemento novo. Abrir/fechar o diálogo de criação (6 mudanças de estado) renderizava ~16,9 mil `Tooltip` (linhas + ações) e ~1,2 mil cabeçalhos de dia. Além disso `useUrlViewState` reparseava a URL a cada render, devolvendo um objeto `filters` novo e re-renderizando os seis `CustomSelect` dos filtros em cada render da página.
- Correções (sem mudar comportamento nem valores): `TransactionsListRow` e `TransactionsListDayHeader` memoizados; callbacks da página estabilizados (`useCallback`, conjunto de IDs sugeridos, `useMemo` para dias, saldos diários e lista única); `TransactionFilters` memoizado; `useUrlViewState` memoiza o valor lido da URL por href. Sem atualização otimista de saldos.
- Antes -> depois (commits / ms de commit em dev; uma amostra de cada, outra amostra "antes" concordou: 143/15,9 s e 104/12,6 s): rolar para carregar páginas 143 / 15.108 ms -> 143 / 5.579-5.644 ms (`Tooltip` 15.192 -> 2.724 renders; os restantes são linhas realmente novas); abrir e fechar diálogo de criação (3x) 103 / 13.639 ms -> 103-104 / 2.732-2.969 ms (linhas e cabeçalhos re-renderizados 0); digitar 13 caracteres na busca 21 / 1.338 ms -> 21 / 1.108-1.405 ms (sem mudança relevante: as 17 linhas restantes são trocas reais de página de resultados); trocar período 24 / 1.438 ms -> 24 / 1.311-1.494 ms. Commits permanecem iguais: vêm de estado real e dos portais do Radix; o ganho é o custo por commit.
- Dashboard: sem re-render desnecessário comprovado. Abrir/fechar diálogo e trocar período renderizam apenas `DashboardQuickActions`/`DashboardPage` e o gráfico; os ~110-170 commits em 2 s "ociosos" e os ~240-270 ao trocar período são a animação de entrada do Recharts (`JavascriptAnimate`, rAF), ~150-200 ms no total. Não alterado (desligar a animação mudaria a interface). Pendência: avaliar `isAnimationActive` do gráfico com o responsável pelo design.
- Evidência visual: capturas desktop (1440x900) das transações e do dashboard e mobile (390x844) das transações inspecionadas em `/tmp/rp-shots/`; marcação inalterada. A execução mobile do spec completo falha ao usar filtros colapsados (interações do spec são desktop); só as capturas mobile de transações foram usadas.
- Limites: não foi tocado `frontend/src/routes/credit-cards/**`; resultados de dev, sem aceite global; sem medição conectada (API) nem WebView.

### Candidatos de materialização de cartões que nunca terminavam (2026-11-30)

- Achado (Grafana, 24 h): `materializeCreditCardSchedules` rodava ~1.430x/dia (1 por minuto), com `mutateCreditBook` ~4.290x/dia (~3 cartões por execução, ~0,24 s cada) e `loadCreditBook` ~629 s/dia, mesmo sem nada a gravar. Hipótese: `loadCreditCardScheduleCandidates` marcava como devida toda parcela do plano (`CreditInstallmentPlan`) sem `CreditInstallmentRecord` com data <= corte, mas `materializeBookInstallments` pula parcelas canceladas por estorno e nunca cria o registro; o cartão ficava candidato para sempre.
- Hipótese confirmada, com teste de integração que falhava antes da correção (`creditCards/tests/schedule-candidates.integration.test.ts`): compra de 6x estornada integralmente antes do fechamento, com cancelamento por política (`CANCEL_FUTURE_INSTALLMENTS` sem números) e com `canceledInstallmentNumbers` explícito. Duas execuções consecutivas de `materializeCreditCardSchedules` mudavam 0 linhas de `CreditInstallmentRecord`, devolviam `userIds` vazio e o cartão continuava candidato.
- Causas lidas no código: (1) estorno com `canceledInstallmentNumbers` explícito: as parcelas listadas jamais são materializadas (regra decidida só por dados persistidos, reproduzida em SQL); (2) estorno por política (reembolso único, elegível, integral, `CANCEL_FUTURE_INSTALLMENTS`): o conjunto cancelado depende da fatura de cada parcela, calculada em `creditBookPlan` com o calendário do cartão, histórico de calendário e fechamentos reais, logo não é reproduzível com segurança em SQL (as datas de fatura do plano são nulas nas compras normais, confirmado no banco do teste); (3) livros que lançam `RangeError` na materialização (vínculos de reparcelamento inválidos, parcela já compensada) continuam candidatos e falham a cada tick, como antes: não foram alterados e ficam como pendência de dados. Parcelas além do número de valores não existem (o número de parcelas do livro é o das linhas do plano) e compras apagadas removem o plano por cascata; a aritmética de mês do SQL (`make_interval`) coincide com `installmentOccurrenceDate` (31/jan -> 28/fev -> 31/mar).
- Correção: o SQL de candidatos passa a devolver também a compra e exclui parcelas citadas em `canceledInstallmentNumbers` de estorno não apagado (`r."canceledInstallmentNumbers"::jsonb @> to_jsonb(plan."number")`). Cartões que ainda têm parcela vencida passam por uma execução a seco de `materializeBookInstallments` sobre um livro reduzido às compras vencidas (`loadCreditBook` ganhou o parâmetro opcional `onlyPurchaseIds`; sem ele, texto e parâmetros das consultas são idênticos aos de antes, o que `statement-reads.ts` exige). Só viram candidatos os cartões em que a execução a seco cria linhas; qualquer erro mantém o cartão candidato, de modo que a mutação real reporta exatamente como antes. O caminho de escrita (`mutateCreditBook` com `materializeBookInstallments`) não foi tocado.
- Prova de equivalência (mesma suíte, 12 sementes aleatórias com 1 a 3 cartões, compras de 1 a 12 parcelas, estornos aleatórios; variantes adicionais forçadas por SQL: 1/3 dos estornos por política e 1/3 com números explícitos; 4 datas de corte): para cada data o banco é copiado, o pipeline antigo (todos os candidatos antigos, mesma chamada de `mutateCreditBook`) roda e é restaurado, e o pipeline novo roda a partir do mesmo estado. Em 4 cortes: 89 candidatos antigos, 81 novos. Os 81 mantidos têm linhas de `CreditInstallmentRecord` (compra, número, valor, data de ocorrência, fechamento e vencimento da fatura) idênticas às do pipeline antigo, e os mesmos erros; 50 linhas novas foram criadas nesses cartões. Os 8 descartados não tinham nada a criar (nenhuma linha nova no pipeline antigo, nenhum erro) e o estado deles permaneceu inalterado. Os 68 candidatos restantes sem escrita são todos livros que lançam erro nos dados aleatórios (mensagens: reparcelamento de várias compras, vínculo de outro usuário, vínculo circular, parcela já compensada, data inválida), sem falso positivo sem erro. Cartões fora do conjunto antigo ficam intactos nos dois pipelines. Esses nomes de erro mostram que livros inválidos são uma segunda fonte possível de laço por minuto em produção; não foi possível verificar sem consultar produção, que não foi tocada.
- Medição (PostgreSQL 16-alpine descartável local; host não ocioso, load alto de outras sessões, tempos relativos; 3 repetições, mesmos dados para antigo e novo). Fixture A: 60 cartões x 80 compras de 6x; 18 cartões com estorno por números explícitos, 12 por política, 3 realmente devidos. Candidatos por tick: 30 (antigo) -> 0 em regime (os 3 devidos são materializados no primeiro tick). Tick completo (candidatos + mutação, concorrência 4): 1.199 a 2.632 ms -> 99 a 205 ms (regime); primeiro tick com os 3 devidos 634 ms. Fixture B: 200 cartões x 40 compras: candidatos 100 -> 0; tick 2.755 a 4.806 ms -> 358 a 513 ms em regime (939 ms no primeiro tick, com 10 cartões devidos materializados). O resíduo do novo é a execução a seco nos cartões por política (~10 ms por cartão); o caso por números explícitos custa só o SQL. A consulta de candidatos sozinha subiu de 31-82 ms para 142-711 ms por causa dessas execuções a seco, mas o tick total caiu porque `mutateCreditBook` (transação, bloqueio de linha, `loadCreditBook` completo, `saveCreditBook`) deixou de rodar para eles.
- Limites e pendências: o cálculo por política continua custando uma leitura reduzida por minuto para cada cartão com esse tipo de estorno (poderia ir a zero com uma marca persistida de "sem pendência" ou com a regra de fatura em SQL; não feito por exigir migração ou duplicar o calendário). Antes, um cartão candidato falso ainda passava por `recomposeBookInstallments` (correção de fechamento defasado) a cada tick; agora isso só ocorre quando há parcela realmente a criar ou numa mutação do usuário (nos dados aleatórios isso nunca divergiu: `recomposeOnly` = 0). Não foi possível rodar localmente `statement-reads`, `materialization.test.ts` e demais testes que exigem a migração completa: `migrate.ts` falha neste PostgreSQL com "unsafe use of new value BANCO_PAN of enum type" (problema do ambiente local, não da mudança). A produção não foi consultada: a quantidade real de cartões nessa situação e o ganho de CPU esperado só podem ser confirmados no Grafana depois do deploy (expectativa: `mutateCreditBook` e `loadCreditBook` do job de materialização caindo para perto de zero, exceto cartões por política e livros inválidos).

### Payload de estornos e encargos do dashboard: auditado e descartado por ganho desprezível (2026-12-02)

- Auditoria por leitura de código: em `load-dashboard-data.ts` restavam `to_jsonb(row)` em `refund`, `charge` (consulta de visão geral/comparação) e em `recurrence` e `budget` (consulta de agendas). Estornos e encargos só são consumidos por `replayOverviewStatements` (via `replayDashboardStatements`), que os mapeia campo a campo; `loan-planner-context`, `monthly-budget-summary` e `native-dashboard-books` só reutilizam o resultado de `loadDashboardRows`. Estorno: lê todas as colunas exceto `currency` (`amount`, `canceledInstallmentNumbers`, `cancellationEligible`, `createdAt`, `creditDate`, `deletedAt`, `externalId`, `id`, `policy`, `purchaseId`, `statementId`, `time`, `updatedAt`, mais `creditCardId` da compra). Encargo: não lê `currency`, `createdAt` nem `updatedAt`; a CTE de `GET /credit-cards/` já usa exatamente a lista explícita das outras dez colunas. `recurrence` e `budget` NÃO foram tocados: as linhas são espalhadas (`...row`) em `normalizeRecurrence`, `MonthlyBudget` e nos consumidores de planejamento, ou seja, colunas lidas indiretamente, e são poucas linhas por usuário.
- Experimento (descartado): constantes `creditOverviewRefundJson`/`creditOverviewChargeJson` no mesmo padrão de `creditOverviewPurchaseJson`. Equivalência provada em `dashboard-purchase-payload.integration.test.ts` (segundo teste): 12 sementes aleatórias x 3 janelas x dashboard/comparação, SQL antigo (`to_jsonb`) x novo, SHA-256 idêntico da saída inteira de `loadDashboardRows` nas 72 comparações, com estornos e encargos presentes nos dados.
- Medição (PostgreSQL 16-alpine descartável local, 120 usuários semeados, 40 lidos, 6 rodadas alternando antigo/novo, host com load médio 3-6): bytes do JSON de dados 1.497.833 -> 1.483.512 (-0,96%); só estornos 86.036 -> 82.194 B (-4,5%, 226 linhas) e encargos 34.813 -> 24.334 B (-30%, 113 linhas), mas juntos são 8% do payload. Tempo SQL por rodada de 40 usuários, antigo 731-920 ms x novo 674-922 ms: indistinguível do ruído, sem ordem consistente.
- Decisão: abaixo do limiar de 3% e sem ganho de tempo, a mudança não foi publicada (código e teste revertidos; nenhum commit de código). As linhas dominantes continuam sendo compras (~34%), parcelas (~32%) e faturas (~21%), cujo payload já está limitado. Se algum dia valer a pena, a lista de estorno é a acima e os encargos podem reutilizar a lista da CTE de cartões.

### Animação de entrada dos gráficos Recharts (2026-12-02)

- Pendência de 2026-11-25 (`isAnimationActive`) resolvida sem mudar a aparência padrão: novo hook `useChartAnimation` (`frontend/src/hooks/use-chart-animation.ts`) liga a animação só na primeira montagem (janela de 1,6 s, a duração padrão do Recharts) e a mantém desligada para quem tem `prefers-reduced-motion: reduce`. Trocas de período ou de dados depois da entrada atualizam o gráfico direto. Aplicado a `DashboardPeriodChart` (`Line`/`Bar`), `LoanPlannerChart` e `LoanComparisonChart`. Sem chaves i18n novas.
- Medição (`RENDER_PROFILE_ONLY=dashboard bun run performance:render`, Chrome via xvfb, build de dev, máquina compartilhada; o spec ganhou o filtro `RENDER_PROFILE_ONLY=dashboard` e a captura `dashboard-chart`). Antes -> depois, "dashboard: trocar período": 256-269 commits -> 24 commits (3 amostras cada, depois estável em 24); `JavascriptAnimate` 283 renders / ~225 ms próprios -> sem renders (gatilhos passam a ser só `BarImpl`/`LineImpl`, ~58 ms). "Ocioso 2 s": 40-131 commits / 69-132 ms -> 0 commits. Abrir/fechar diálogo: 57-63 -> 44-45 commits.
- Tempo total de commit por interação em dev é ruidoso (troca de período 1.272-1.453 ms antes; 969-1.863 ms depois, dominado por outros componentes e carga do host), então o ganho comprovado é de contagem de commits e do custo da animação (~225 ms por troca, acima do limiar de 50 ms), não do total.
- Ressalva: a janela "ocioso" depois da mudança não pega mais a animação de entrada (ela termina antes da medição). A animação de entrada continua igual para quem não pediu movimento reduzido.
- Evidência visual: capturas desktop (1440x900) e mobile (390x844) da seção "Evolução por período" inspecionadas em `/tmp/rm/c/` e `/tmp/rm/c390x844/`; geometria e marcação inalteradas (gráfico estático após a entrada). Não foi possível verificar visualmente o `prefers-reduced-motion` ativo; a lógica é só a condição do hook.
- Limites: o spec ainda falha na parte de transações (botão "Adicionar" do menu "Ações da tela" não existe mais; por isso o filtro `RENDER_PROFILE_ONLY`). `frontend/src/routes/credit-cards/**` não foi tocado.
- Atualização: o spec voltou a cobrir transações; o diálogo de criação abre por "Ações da tela" > "Nova transação" (o botão "Adicionar" foi substituído), o viewport padrão passou a 1440x900 (o popover de período não cabia em 1280x720) e a espera por skeletons do dashboard ganhou 30 s; `bun run performance:render` completo (transações e dashboard) passa.

### Comparação do dashboard: worker pré-iniciado (standby) x spawn por job x thread principal (2026-12-03)

- Decisão do usuário: implementar worker pré-iniciado para `GET /dashboard/comparison`. Antes, a alternativa "calcular na thread principal, sem worker" foi medida e descartada. Ambiente: stack local descartável (PostgreSQL 16-alpine em 55711, Valkey do host em 6711, RabbitMQ em 56711, API 3711), build release, Redis frio entre amostras, `/health` sondado a cada 10 ms enquanto havia comparison em voo. Fixtures: 10 mil transações x 20 usuários e 100 mil transações x 2 usuários. O host teve load de 3 a 46 (outras sessões e reinício do Orca), então valores absolutos são diagnósticos; as comparações usam o mesmo build e a mesma fixture em sequência.
- Em processo (experimento descartado, patch não publicado; mediu o atraso do loop com timer de 2 ms): 10 mil: frio mediana 789 ms (706 a 869) contra 2.294 ms por spawn, mas o loop ficou bloqueado 71 a 105 ms por job (até 162 ms com concorrência) e `/health` teve p95 33 ms, máx 124 ms (spawn: 6 e 27 ms); 4 concorrentes serializam (mediana 1,9 s, `/health` p95 108 ms, máx 259 ms). 100 mil: frio mediana 3.417 ms, maior bloqueio do loop 1.201 ms, `/health` máx 848 ms (frio) e 1.337 ms (4 concorrentes), RSS pico 831 MB. Conclusão: em processo é inviável com históricos grandes (decodificação síncrona de jsonb/`JSON.parse` e cálculo bloqueiam a API por mais de 1 s); o worker continua necessário.
- Implementação (commit `d313b014`): `StandbyWorkerPool` (`shared/infra/compute/standby-worker.ts`) mantém `COMPARISON_WORKER_STANDBY_SIZE` (padrão 1) workers já carregados, iniciados em `api.ts` depois de abrir a porta. `offload` tenta o standby antes de criar um worker descartável, mantendo o mesmo semáforo (`HEAVY_COMPUTE_MAX_CONCURRENT`, fila, timeout). Um slot roda um job por vez; sem slot ocioso, standby desligado, worker morto ou falha de criação, o job cai no spawn por job (a requisição não falha por causa do standby). Timeout do job, crash ou saída inesperada terminam o worker e o recriam com backoff exponencial (0,5 a 30 s, zerado após um job bem-sucedido); worker que não fica pronto em 60 s é substituído. Relógio de negócio instalado e restaurado por job; o `traceparent` do request vai em cada job. Telemetria: spans saem pelo `BatchSpanProcessor` do worker (lote de 5 s) e há flush completo no desligamento (`stopStandbyWorkers` em `main.ts`, SIGTERM/SIGINT). `COMPARISON_WORKER_STANDBY=false` desliga (documentado em `docs/engineering-rules.md` e `backend/.env.example`).
- Isolamento: a auditoria do grafo do worker (156 módulos) achou só estado de módulo que é memoização pura e limitada (formatadores, `dayCache`, caches de datas de cartão), o catálogo de moedas com TTL (não é por usuário) e o catálogo global de impostos (`setTaxDefinitions`, reposto quando carregado). Prova: `standby-worker.integration.test.ts` (9 testes: reuso do mesmo worker, relógio por job sem vazamento e usuários intercalados, um job por vez, erro propagado com nome, crash seguido de recuperação, timeout recria o worker, fallback com pool parado/nunca iniciado, limite de concorrência, desligamento com flush, worker que nunca fica pronto). Equivalência: `backend/performance/standby-equivalence.ts` calcula os 160 resultados (20 usuários x 4 formatos x BRL/USD) por spawn e pelo standby (um único worker, usuários intercalados) e compara com o `--dump` em processo: os três JSON são idênticos byte a byte. A primeira passagem de `--dump` difere da segunda só porque preenche taxas de câmbio no banco, como já registrado.
- Medição do standby (API real, host carregado): 10 mil: frio mediana 940 ms (795 a 1.048) contra 2.294 ms por spawn (-59%); `/health` p95 6,7 ms, máx 20 ms; 4 concorrentes mediana 3,0 s contra 4,75 s (o primeiro job usa o standby, os demais caem no spawn). 100 mil: frio mediana 5.250 ms (primeira amostra 15,6 s, ruído do host) contra 6.008 ms por spawn, ganho pequeno porque ali o custo é a leitura e a decodificação dos dados, não a importação; 4 concorrentes mediana 8,4 s (standby) x 7,0 s (spawn, fila de 60 s), sem ganho. Execução de 160 jobs seguidos: 256 s no standby contra 977 s por spawn.
- Custo de memória e boot: RSS ocioso da API 192 MB (spawn) -> 310 MB (standby, +118 MB, o custo fixo aceito); pico (HWM) 10 mil: 429 MB; 100 mil: 580 MB (um job) e 1,08 GB com 4 concorrentes (spawn: 513 MB e 1,04 GB), então o pico não cresce. Boot da API até `/health` 2,3 a 3,2 s nos dois modos (o worker carrega em segundo plano; ~2,1 s até o standby ficar pronto).
- Cache permanente invalidado por eventos com pré-cálculo em segundo plano: frente separada, não implementada. Complementa o standby: tira o cálculo do caminho do usuário na maioria dos acessos, mas miss e revalidação continuam passando por worker, e o standby reduz esse custo (~-60% de latência fria em fixtures pequenas e médias). Com 100 mil transações o ganho do standby é pequeno (~10%), então o valor ali está no cache e na redução de leitura/decodificação (jsonb), não na importação.
- Pendências e riscos: validação em produção pelo Grafana (média de `/dashboard/comparison` e memória da API); o ganho esperado é grande só para usuários com histórico pequeno ou médio. `COMPARISON_WORKER_STANDBY=false` volta ao comportamento anterior sem mudar código. Spans do standby saem em lote de até 5 s, não por job. O host estava saturado durante parte da captura; repetir com a máquina ociosa antes de usar como aceite. A stack temporária (containers `zaimu-perf-ip-*`, Valkey 6711) foi removida; resultados parciais em `/tmp/comparison-measure/`.

### Invalidação do dashboard: lacunas fechadas para validade "até um evento" (2026-12-03)

- Objetivo: toda escrita que muda uma entrada do dashboard deve retirar o namespace `dashboard` de todos os usuários que a leem, para que a validade possa deixar de ser 60 s. `CACHE_MAX_AGE_MS`, a chave do comparison, `DashboardComparisonController`, `DistributedCache.decode` e o worker em standby não foram tocados. Método: percorrer `server.routes` (todas as rotas mutantes registradas) e classificá-las; o teste de contrato fixa o resultado. Antes (auditoria inicial): 36 rotas mutantes caíam em `unknown`/sem `dashboard`.
- Mecanismos novos: (1) `userPreference` na matriz (retira todos os namespaces do usuário e dos destinatários de compartilhamento); (2) `globalCacheWrites` (rotas de catálogo global: evento `cache`/`invalidate-all` durável na outbox, na mesma transação, mais `DistributedCache.invalidateAll()` após o commit; o `cache:epoch` já é parte da chave e da guarda de gravação, então leituras em voo não repovoam); (3) `appendGlobalCacheInvalidation` para snapshots de câmbio/cotação e unidades de coleta de histórico; `CacheInvalidationConsumer` aplica no máximo uma troca de época por janela de 5 s, com execução final garantida (e `flush()` no desligamento do worker); (4) `withShareRecipients` nos jobs do worker; (5) `invalidateUserCaches`/`invalidateAllCaches` e `bun run cache:invalidate --user <id> | --all` para scripts e SQL cru.

| Rota / caminho                                                                                                                                                                    | Antes                    | Agora                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin/yield-calendar/*` (8 rotas), `/admin/taxes*` (3)                                                                                                                          | `unknown`, nada          | época global (síncrona após commit + evento durável)                                                                                                                             |
| `/financial-institutions/review/*`, `PATCH /financial-institutions/:id`                                                                                                           | só o chamador            | época global; `POST /financial-institutions`, `/:id/(policies, profiles, update-proposal, merge-proposal, card-rules-proposal)` só quando o autor é ADMIN (aprovação automática) |
| `/country-preferences`, `/time-zone-preferences`, `/invoice-payment-preferences`                                                                                                  | `unknown`                | `userPreference`: todos os namespaces do usuário + destinatários de compartilhamento                                                                                             |
| `/financial-history/collections/:id/retry`, `/admin/coverage/complete`                                                                                                            | `unknown`                | época global (muda o progresso exibido)                                                                                                                                          |
| `/loans/*`, `/recurring/*`                                                                                                                                                        | só dono e compartilhados | + contrapartes de dívida conectadas (eventos de dívida visíveis ao outro lado)                                                                                                   |
| Worker `account-yield-recalculation`                                                                                                                                              | só o dono                | dono + destinatários de compartilhamento, invalidando no **término** do job (após o commit)                                                                                      |
| Worker `reference-rate-fetch`, materialização agendada, `import-file`, `bank-sync`                                                                                                | donos (+ pares)          | + destinatários de compartilhamento                                                                                                                                              |
| Worker `currency-rate-history-fetch` (unidade concluída)                                                                                                                          | nada                     | evento global na mesma transação                                                                                                                                                 |
| Snapshot `CurrencyRateSnapshot`/`AssetQuoteSnapshot` novo (qualquer data, inclusive "latest")                                                                                     | nada                     | evento global                                                                                                                                                                    |
| `ensureCalendarCoverage` regenerando um ano existente                                                                                                                             | nada                     | evento global                                                                                                                                                                    |
| Scripts `repair-credit-purchase-calendar`, `repair-duplicate-credit-statements`, `repair-reference-rates`, `replay-missing-recurrences`, `consolidate-legacy-institution-catalog` | dono apenas / nada       | + compartilhados; consolidação emite época global; demais SQL cru usa `cache:invalidate`                                                                                         |

- (c) Recálculo assíncrono de rendimento: FECHADA. O job envolve `withWorkerCacheWrite`, que cerca antes e só avança a geração depois do commit da transação do job (término, não início); falha faz rollback e mantém a cerca sem invalidar. Brecha encontrada e corrigida: destinatários de compartilhamento do dono não eram invalidados. Provado em `dashboard-invalidation.integration.test.ts` (durante o job a leitura do destinatário é contornada; depois ele e o dono são retirados e um usuário alheio permanece).
- (d) `/batch`: FECHADA. O lote é excluído do wrap, mas cada operação é despachada por `server.handle` e atravessa a mesma cadeia (cerca, transação, invalidação, época global). O contrato verifica que toda ação permitida em `shared/batch-policy.ts` está coberta (inclui `DELETE /admin/yield-calendar/holidays/:id`, agora global).
- Exceções justificadas do contrato (rota muda dados que o dashboard nunca lê): telemetria, `/batch` (acima), `/notifications/devices`, `/admin/users/:id/promote`, `/time-format-preferences` (backend nunca lê), `POST /stores/`, `/crypto-networks/*`, `/bank-sync/*` (configuração; gravações vêm do worker com cerca), `POST /financial-history/collections` (só registra demanda), `/upgrades/*`, `POST /loans/:id/simulate`.
- Prova: `shared/infra/elysia/tests/dashboard-invalidation-contract.integration.test.ts` (7 testes: todas as rotas mutantes, controle negativo, lista de exceções sem entradas obsoletas nem redundantes, escopos globais, preferências, ações de lote) e `shared/infra/cache/tests/dashboard-invalidation.integration.test.ts` (17 testes com PostgreSQL e Valkey locais descartáveis: plugin real com autenticação simulada para catálogo global, falha sem invalidação, proposta de membro x admin, fuso com destinatário, contraparte de dívida, jobs do worker, helper de scripts, rajada com execução final, leitura em voo, snapshots de câmbio/ativo e unidade de histórico). Mais 3 testes em `data-consistency.test.ts` e 1 em `CacheInvalidationConsumer.test.ts`. Registrados em `scripts/testing/test-manifest.json`.
- Lacunas restantes e por quê: (i) escrita com SQL cru fora do código (psql, migração) não passa por nada: exige `cache:invalidate` manual (documentado em `docs/engineering-rules.md`); (ii) a época global coalescida em 5 s depende do worker vivo: um evento da outbox só vira invalidação quando o worker o consome (atraso típico < 2 s) e um crash do worker com execução final pendente a perde (o `flush` cobre apenas desligamento normal); a escrita HTTP global também troca a época diretamente, sem depender do worker; (iii) retirada global é grossa: uma rajada de coleta de histórico retira o cache de todos, uma vez por janela; (iv) migrações e implantações que mudam regras de cálculo exigem `cache:invalidate --all` (ou aumento da versão do prefixo `v2`); (v) `readOnlyWrites` e as exceções dependem de revisão humana quando uma rota passar a ler dados novos (o contrato só vê o nome da rota); (vi) não foi possível rodar localmente as suítes que exigem as migrações completas (`bank-sync`, `recurring/materialization`: "relation Asset does not exist" no fixture de contrato) nem o runner oficial (imagens `postgres`/`valkey` ausentes); as suítes novas e `history-leases`, `currency-default-cache`, `import-file-leases`, `accounts/shared-writes`, `reference-rate-averages` passaram.
- A regra de 60 s do cache do dashboard pode ser removida quanto a câmbio "latest", coleta de histórico de moedas e conversão indisponível: snapshot novo de câmbio/ativo (qualquer data) e cada unidade de histórico concluída agora retiram a época; o resultado `consolidation.unavailable` deixa de ficar preso. Condições restantes: worker ativo para os eventos da outbox; a cotação "latest" só muda quando um snapshot novo é gravado (se o provedor mudar sem gravação, nada invalida: a regra de 60 s era a única proteção, mas hoje "latest" é lido do snapshot armazenado); lacunas (i) a (iv).

### Validade do cache do dashboard até um evento ou a virada do dia (2026-12-03)

- Problema (Grafana, 24 h): só ~27% dos acessos acertavam o cache (304 hit, 824 miss, 698 bypass) porque toda entrada expirava em 60 s mesmo sem evento; `/dashboard/comparison` custa ~9 s a frio. Sem pré-cálculo: o custo continua sob demanda e escala com o uso.
- Mudança: `DistributedCache.remember`/`read` ganharam um último argumento opcional `{ maxAgeMs, freshnessFor }`. Sem ele nada muda (60 s, mesmo formato de entrada, sem campo novo). Com ele a entrada grava a validade escolhida (`maxAgeMs`, no máximo o teto do chamador) e o leitor nunca aceita mais que o próprio teto, então um chamador padrão continua rejeitando entradas longas. Invalidação por geração/cerca, trava anti-stampede (`remember`) e cerca contra gravação velha ficam intactas: só a checagem de idade em `decode` mudou. Apenas `GET /dashboard/` e `GET /dashboard/comparison` usam a opção.
- Prazo de segurança: `CACHE_EVENT_BOUNDED_MAX_AGE_MS` (milissegundos; padrão 24 h; valor inválido ou não positivo volta a 24 h), lido a cada chamada. Documentado em `docs/engineering-rules.md` e `docs/business-rules.md`.
- Chave: entrou `businessDay = dateKey(startOfDay(businessNow()))`, exatamente a data que o cálculo usa como `today` (`get-dashboard-comparison.ts` e o loader do dashboard principal). `businessNow()` é lido uma única vez por requisição e alimenta chave, carimbo enviado ao worker de comparação e o cálculo do dashboard, então chave e cálculo não divergem nem na virada de meia-noite. O cálculo não usa fuso nem país do usuário (só `startOfDay(businessNow())` do processo), logo a chave também não. Na virada do dia a chave muda sozinha: um miss por usuário e por consulta, sob demanda. Versões `view` incrementadas (`currency-context-v3` na comparação, `v4` no principal) para não reaproveitar entradas antigas.
- Entradas que mudam sem ação do usuário (auditadas no código; não editei `data-consistency.ts`, `cache-invalidation.ts`, `worker-app.ts` nem `worker-cache-write.ts`):
    - Taxas de referência CDI/Selic: `reference-rate-fetch` no worker usa `writeCommand(..., "referenceRate")` e a matriz `referenceRate` inclui `dashboard`. Verificado por leitura; coberto pelo teste de matriz já existente, não pelo meu.
    - Rendimentos diários (`account-yield-recalculation`): `withWorkerCacheWrite` com `financialAccount` (inclui `dashboard`).
    - Agendador (`schedule-materialization`): `handleScopedScheduleMaterialization` envolve a materialização em `withWorkerCacheWrite` com a matriz `schedule` (inclui `dashboard`), para os donos candidatos e seus pares de dívida.
    - Lacunas que o cache não pode assumir cobertas (por isso o prazo curto): (1) câmbio "latest": `currencyExchange.latest` refaz o download enquanto o snapshot guardado não é do dia UTC corrente, e o provedor publica o dia com atraso, então o resultado muda dentro do dia sem invalidar; (2) coleta de histórico de moedas para a previsão (`currency-rate-history-fetch`, `recoverHistoryCollections`): o worker não cerca nem invalida `dashboard`; (3) resultado degradado por conversão indisponível. Para os três, `dashboardCacheFreshness` volta a 60 s: o dashboard principal decide pelo próprio `consolidation` (`unavailable`, `forecastAvailable`, estados das coletas, `publishedDates` < dia UTC); a comparação devolve do worker, junto com os períodos, o mesmo estado (`ComparisonJobResult.inputs`, capturado pelo novo callback opcional `onCurrencyContext` de `getDashboardComparison`). Coleta só `COMPLETED` conta como assentada; `COMPLETED_WITH_GAPS` mantém 60 s (pode ter unidades que falharam e são retentadas sem invalidação). Cotações de ativos (`AssetQuoteSnapshot`) são gravadas uma vez por dia e relidas do banco, então não se movem depois da primeira leitura; falha de cotação cai em "conversão indisponível" (60 s).
    - Dependência para o outro agente (rotas/worker): se `currency-rate-history-fetch`/`recoverHistoryCollections` ou o `latest` do câmbio passarem a invalidar `dashboard` (cerca + geração, como `writeCommand`), a regra de 60 s para esses casos pode ser removida em `dashboard-cache-freshness.ts`. Enquanto isso o teste "an unsettled exchange rate or history keeps the 60 s validity" fixa o comportamento atual.
- Testes (registrados em `scripts/testing/test-manifest.json`): `DistributedCache.test.ts` (unidade: teto por chamada, 60 s padrão preservado inclusive para entrada gravada com validade longa, `freshnessFor`, invalidação, env do prazo) e `dashboard/tests/dashboard-cache-validity.integration.test.ts` (Postgres e Valkey reais, controllers reais com `GlobalPlugin` + `DataConsistencyPlugin`, relógios de cache e de negócio injetados): (a) leitura depois de >60 s sem evento continua HIT, ETag e 304 com `x-cache: HIT`; (b) criar ajuste de saldo invalida e a leitura seguinte é MISS com corpo e ETag novos; (c) virada do dia de negócio gera MISS e o mesmo dia continua HIT; (d) outros namespaces continuam expirando em 60 s; (e) o prazo de segurança configurado expira a entrada; (f) visão compartilhada `x-zaimu-view: all`: mutação do dono invalida a entrada do destinatário; mais o gate de "assentado".
- Medição local (PostgreSQL 16-alpine e Valkey locais descartáveis, 6.000 transações num usuário, host não ocioso; build de desenvolvimento, não release; relógios injetados, sem espera real). Comparação (worker descartável): leitura fria 6.567 ms MISS; +0 s 11,8 ms HIT; +61 s 20,6 ms HIT (antes: MISS de ~6,5 s); +1 h 10,9 ms HIT; após mutação 4.523 ms MISS e depois 12,4 ms HIT; novo dia 3.247 ms MISS e depois 5,4 ms HIT. Dashboard principal: fria 425 ms MISS; +0 s 3,7 ms; +61 s 3,4 ms HIT; +1 h 4,4 ms HIT; após mutação 430 ms MISS e depois 3,5 ms HIT; novo dia 300 ms MISS e depois 2,5 ms HIT. Ou seja, depois do primeiro cálculo, só evento ou virada do dia (ou 24 h) custam um novo cálculo.
- Riscos residuais: (1) entradas de longa validade ficam no Redis até a próxima invalidação do usuário (não há TTL no Redis; o registro por geração já limpava entradas de 60 s da mesma forma, mas agora ficam mais tempo), crescimento limitado a um registro por usuário/consulta/dia; (2) uma invalidação esquecida em uma rota nova deixa o dashboard desatualizado até 24 h (antes 60 s): é o motivo de isto só ir à produção depois que as lacunas de rotas/worker do agente paralelo estiverem integradas; (3) `COMPLETED_WITH_GAPS` permanente (sem dados no provedor) mantém 60 s para esse usuário; (4) o gate usa o estado visto no momento do cálculo; uma coleta que termine logo depois mantém a validade curta até o próximo miss, nunca longa por engano.
- Validação em produção (após integrar as lacunas de invalidação do agente paralelo): taxa de acerto por `cache_operations_total` (resultado `hit`/`miss`/`bypass`, namespace `dashboard`), esperada bem acima dos ~27% atuais, e a média de `/dashboard/comparison` no Grafana, que deve cair com o aumento de acertos. Não executado: nada foi enviado a produção nem consultado; sem push nem deploy.

### Rótulo `namespace` em `cache_operations_total` (2026-12-09)

- Problema: o contador `cache_operations_total` só tinha `result`, então a produção não conseguia isolar a taxa de acerto do namespace `dashboard` (a validação descrita acima dependia disso).
- Mudança: `recordCacheResult(result, namespace)` (`packages/observability`) agora emite `{ namespace, result }`. Todas as emissões (`hit`, `miss`, `bypass`, inclusive o desvio por trava e a falha de Redis) passam por `logCacheOperation` em `DistributedCache.ts`, único ponto de chamada, então o rótulo está sempre presente. Cardinalidade limitada: `cacheMetricNamespace` mantém os namespaces fixos e reduz os por entidade (`transactions:detail:<id>`, `imports:detail:<id>`, `credit-cards:<id>:statements`) à família correspondente; nunca entram ids de usuário nem chaves.
- Teste: `DistributedCache.test.ts` (já registrado em `scripts/testing/test-manifest.json`) fixa o mapeamento. Documentado em `docs/engineering-rules.md`.
- Consulta de acerto do dashboard: `sum(rate(cache_operations_total{namespace="dashboard",result="hit"}[5m])) / sum(rate(cache_operations_total{namespace="dashboard"}[5m]))`. Séries antigas (sem o rótulo) deixam de receber amostras após o deploy; as consultas existentes `sum by(result)` seguem válidas. Não executado: nada enviado a produção; sem push nem deploy.

### Otimizações adicionais de renderização e bundle (2026-12-09)

- Code-splitting do Recharts: `LoanPlannerChart` (rota de empréstimos) e `LoanComparisonChart` (ferramenta de comparação) eram importados de forma estática, levando o Recharts para os chunks dessas rotas e para o shell mobile. Agora são carregados com `lazy` + `Suspense` (fallback `Skeleton` de `h-72`, a mesma altura do gráfico). O gráfico da comparação só monta o `Suspense` quando há ao menos uma oferta `OK`, então nada pisca quando ele não existe. O reexport `LoanPlannerChart` foi removido do barrel `routes/loans/components/index.ts`, porque o barrel anularia a divisão. O gráfico do painel já era `lazy`.
- `CreditPurchaseListItem` (linhas da fatura de cartão e da revisão de importação) ganhou `content-visibility: auto` com `contain-intrinsic-size: auto 96px`, o mesmo padrão de `LoanCard` e `RecurringListItem`: linhas fora da tela não calculam layout nem pintura. Sem mudança visual.
- Avaliado e deixado de fora: `BudgetItem`/`BudgetList` e `CreditPurchaseRow` recebem `children` ou callbacks criados a cada render, então `memo` não teria efeito sem reescrever os pais (risco maior que o ganho); o `staleTime` global já é de 5 min e os demais `staleTime: 0` são intencionais (revisão de importação).
- Verificação: type-check e build do pré-commit passaram (após `bun install` no worktree). Não houve captura de tela com dados reais nem medição do tamanho dos chunks; a mudança visual se limita ao fallback de carregamento dos gráficos.

### Dashboard: buscas por id repetidas em laços (2026-12-09)

- Otimizado: em `dashboardFinancialContext`, `dashboardCurrencyContext` e `loadDashboardRows` havia `Array.find` por linha (conta por linha de saldo, cartão por extrato/recorrência) e, em `historicalMonetaryBalances`, uma busca de conta e duas formatações de data por par (data x conta). Agora há mapas por id construídos uma vez (primeiro vence, como o `find`), um mapa de saldos históricos por data (`balanceAt`/`balanceBreakdownAt`/`balancesAtRangeEnd`) e a chave da data é reaproveitada. Saída idêntica por construção; custo passa de O(linhas x contas) para O(linhas).
- Teste: `dashboard-financial-context-lookups.test.ts` (40 contas x 200 datas; totais por data e detalhamento; registrado em `scripts/testing/test-manifest.json`) e os 47 testes existentes de `dashboard/application` passam; o novo teste também passa com o código antigo, provando equivalência. Ganho medido é pequeno com a fixture sintética (arquivo de teste 537 ms -> 380 ms, ruidoso); o efeito cresce com contas e datas.
- Não feito por ser inconclusivo ou arriscado: `Promise.all` entre as consultas do loader e os saldos por dono compartilhado (todas usam a mesma conexão da transação, então o `pg` as enfileira e não há ganho de espera; paralelizar exigiria perder o snapshot único); laço orçamentos x fluxos em `dashboardCurrencyContext` (inerente, chama `matchesBudgetCommitment`); carregamento tardio de módulos só do worker no startup (não medido; o runner de integração não estava disponível e não toquei nos exports compartilhados de `packages/sql`).

### Payloads de estorno e cobrança sem `to_jsonb(row)` no overview de cartões e no dashboard (2026-12-09)

- Escopo: substituir as serializações de linha inteira que sobraram nos caminhos SQL do overview de cartões (`credit-overview.ts`) e do dashboard (`load-dashboard-data.ts`) por `jsonb_build_object` só com as colunas consumidas. Feito: `refund` (overview e dashboard) e `charge` (dashboard; o overview já era explícito). Novas constantes compartilhadas `creditOverviewRefundJson` e `creditOverviewChargeJson`, no mesmo padrão de `creditOverviewPurchaseJson`, então overview e dashboard não divergem.
- Auditoria dos consumidores: as linhas `refund`/`charge` só são lidas por `replayOverviewStatements` (também exportada como `replayDashboardStatements`); nenhum outro código lê esses `kind`, e as linhas não chegam ao DTO nem ao frontend. Estorno lê `amount`, `canceledInstallmentNumbers`, `cancellationEligible`, `createdAt`, `creditDate`, `deletedAt`, `externalId`, `id`, `policy`, `purchaseId`, `statementId`, `time`, `updatedAt` e `creditCardId` (da compra); fica de fora só `currency`. Cobrança lê `amount`, `chargeDate`, `description`, `externalId`, `id`, `isSettled`, `settledByPurchaseId`, `statementId`, `time` e `creditCardId` (do extrato); ficam de fora `currency`, `createdAt`, `updatedAt`.
- Prova (estendi os testes existentes, já registrados em `scripts/testing/test-manifest.json`): `credit-overview-purchase-fields.integration.test.ts` agora compara o SQL antigo (`to_jsonb`) com o novo em 12 usuários x 4 datas (hash idêntico do replay), remove as colunas não lidas dos dados antigos e confirma replay idêntico, e confere que cada chave do payload novo é igual à chave da linha completa; `dashboard-purchase-payload.integration.test.ts` mantém a comparação byte a byte de `loadDashboardRows` (dashboard e comparison, 3 intervalos x 12 usuários) com compra, estorno e cobrança revertidos ao formato antigo. Ambos passaram em PostgreSQL 18 local descartável (5 e 1 testes); o runner oficial não foi usado porque as variáveis `*_DEV_URL` apontam para servidores remotos e não há imagem local de postgres/valkey.
- Não alterado, auditoria inconclusiva: `recurrence` e `budget` em `schedulesSql`. As linhas completas entram em `normalizeRecurrence`/`{...row}` e depois em projeções de `@zaimu/finance` (`recurrence-projection`, `card-forecast`, `monthly-budget`) e no `DashboardController`, que espalham o objeto (`...recurrence`, `...budget`); sem fechar a lista de campos lidos por todo esse grafo não dá para garantir que nenhuma coluna visível seja perdida. Também não mexi nos usos de `to_jsonb(row)` de snapshots (transferência de conta, bank-sync), nas funções de propriedade (`zaimu_record_owner`, `zaimu_shared_access`) nem em `balance-adjustment-reconciliation`, que precisam da linha inteira por contrato.
- Ganho esperado: pequeno (a medição anterior de estorno/cobrança deu ~0,96%); aplicado pela regra de otimização por reduzir bytes serializados, decodificados e lidos por `JSON.parse` por linha, sem mudança de comportamento.

### Leituras adicionais (2026-12-09)

- Otimizado em `getFinancialAccountBalances`: a resolução do ativo fiat era uma consulta por conta (`resolveAccountAsset` em laço, N+1); agora `selectFiatAssetCodes` resolve todas em uma consulta (mesma regra: exatamente um ativo fiat, dono da conta conferido, zero ou vários ficam de fora). Os saldos por dono eram lidos em série; agora `Promise.all` entre donos (conexões separadas, fora de transação compartilhada). Teste: `accounts/tests/account-balances-batching.integration.test.ts` (compara com `resolveAccountAsset` conta a conta, 1 consulta, dono divergente, saldos de vários donos), registrado em `scripts/testing/test-manifest.json`.
- Otimizado em `listTransactionsPage`: `items.filter` por dia (O(dias x itens)) virou agrupamento único `groupItemsByDate` (ordem da página preservada). Teste de unidade equivalente em `list-transactions-page.test.ts`.
- Auditado e sem mudança: `import-duplicates.ts` (já indexa candidatos por mapa e busca etiquetas/divisões só dos correspondentes), `monthly-budgets.ts` (consultas únicas; escopo por índices existentes), `recurrences.ts` (etiquetas e divisões em lote), módulo de notificações (a entrega é um laço de worker com no máximo 20 itens e I/O externo; sem leitura quente). Paralelizar consultas dentro de `listTransactionsPage` já existe. Nenhum índice novo: sem EXPLAIN em dados realistas nesta sessão, inconclusivo.
- Validação: PostgreSQL 18 local descartável (removido ao final), variáveis `*_DEV_URL` removidas do ambiente; testes novos e `account-options`, `shared-transactions` passaram. Runner oficial não usado.

### Validação do code-splitting do Recharts e do `content-visibility` (2026-12-09)

- Escopo: validar o commit `a14a967b` (`LoanPlannerChart`/`LoanComparisonChart` com `lazy`; `content-visibility` em `CreditPurchaseListItem`). Build com `vite build` (esbuild, mesmas configurações) do pai `a14a967b~1` e do commit, SDK gerado localmente (`export` de `packages/sql` e `backend`, depois `generate`).
- Chunks (bytes, minificados): antes 145 arquivos JS / 4.015.257 B; depois 149 / 4.019.382 B (+4 KB, são os quatro novos chunks pequenos). Antes, `EmpréstimosPage` (62.996 B) e `LoanComparisonPage` (30.315 B) importavam estaticamente o chunk compartilhado do Recharts (`use-chart-animation`, 361 KB) e `LoanContractEditor` (24.473 B) também. Depois, nenhum desses três o importa de forma estática: `EmpréstimosPage` 63.517 B, `LoanComparisonPage` 30.923 B, `LoanContractEditor` 16.798 B; novos `LoanPlannerChart` (1.244 B), `LoanComparisonChart` (1.291 B) e `LineChart` (7.711 B) carregam sob demanda. O `index.html` não pré-carrega o chunk do Recharts antes nem depois, e o entry quase não muda (295.538 -> 295.652 B); só o `DashboardPeriodChart` (já `lazy`) continua dependendo dele. Resultado: o Recharts (361 KB) saiu do caminho de carregamento das rotas de empréstimos e de ferramentas.
- Navegador (Chrome headless, sem `DISPLAY`): a especificação `loan-comparison.spec.ts` rodou com capturas em `/tmp/zaimu-shots/` (`public-desktop.png`, `payoff-desktop.png`, `guest-mobile.png`). Na tela de comparação o gráfico renderiza abaixo da tabela, sem faixa vazia, sem salto de layout e sem esqueleto preso; o shell mobile do convidado renderiza normalmente. 2 cenários passaram e 4 falharam por `Test timeout of 180000ms` em `waitFor` do título, com a máquina em carga média 50-76 (vários agentes e builds em paralelo) e servidor Vite de desenvolvimento servindo centenas de módulos; não houve erro de asserção nem `pageerror`. Não consegui provar que são só lentidão e, por isso, a execução deve ser repetida com o host ocioso.
- Não validado, por limitação de ambiente: resultados do planejador de empréstimos (exigem sessão e backend), extrato de cartão e revisão de importação com linhas reais (exigem dados e backend), e os specs de `tests/performance` (exigem Chrome com tela, build de preview e backend). O `content-visibility: auto` com `contain-intrinsic-size: auto 96px` é o mesmo padrão já usado em `LoanCard` e `RecurringListItem`, sem mudança visual por construção; a validação visual dessas linhas segue pendente.
- Regressões: nenhuma encontrada, nenhuma correção feita. Outras vitórias de bundle: os pesados restantes já são carregados sob demanda (`pdf-parse` 480 KB e `onnxruntime-web` por `import()` dinâmico; `api` 678 KB é o SDK gerado, intocável); nenhuma importação estática de biblioteca pesada restante em chunks de rotas foi encontrada, então nada mais foi alterado.
