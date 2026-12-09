# 0049 - Assistência por IA (provedor abstrato, adaptador OpenAI)

Status: em andamento. Branch de trabalho: `feat/ai-assistance`.

## Objetivo

Adicionar recursos opcionais de IA que reduzem atrito de uso (categorização, entrada em linguagem natural, importação de PDFs não reconhecidos, perguntas sobre as finanças), sem violar as regras de negócio existentes. O backend depende de uma porta `LlmProvider`; o único adaptador entregue é o da **OpenAI** (Responses API). Trocar de provedor deve exigir apenas um novo adaptador e `AI_PROVIDER`.

## Princípios inegociáveis (derivados de `docs/business-rules.md`)

1. **IA só sugere.** Nada é gravado sem aprovação explícita do usuário. Lotes de importação continuam pendentes; itens com selo de IA nunca entram em aprovação em lote sem revisão.
2. **LLM nunca calcula dinheiro.** Valores vêm do usuário, do documento (conferidos de forma determinística) ou dos motores existentes (previsão, fatura, empréstimo). Quantias do modelo são sempre revalidadas em centavos/`Decimal`.
3. **Sem inferência silenciosa.** Toda sugestão exibe selo "IA" e pode ser recusada. Compras sem correspondência não são classificadas automaticamente por ausência de tags/horário/descrição (regra de importação de faturas); a sugestão de tags é opt-in e não altera o lote até o usuário aceitar.
4. **Tags são só texto** (1-50 caracteres, até 20 por registro). A IA escolhe do vocabulário já usado pelo usuário e só propõe texto novo marcado como novo.
5. **Privacidade.** Opt-in por usuário (padrão desligado), minimização e mascaramento antes do envio, sem conteúdo em logs, sem credenciais de Open Finance/bank-sync em prompts, escopo restrito ao próprio usuário (nunca dados compartilhados por terceiros além do que a visão dele já mostra).
6. **Modo visitante** não tem IA (dados só locais, sem sessão). A UI esconde os recursos e documenta o motivo.
7. **Sem inventar nomes de modelo.** Modelos vêm de variáveis de ambiente; sem elas o recurso fica indisponível.

## Contrato de fundação (Fase 0; todas as demais fases dependem dele)

### Backend `backend/src/modules/ai/`

```
ai/
  domain/
    llm-provider.ts        # porta LlmProvider + tipos (ver abaixo)
    ai-tasks.ts            # enum/TypeBox das tarefas: TAG_SUGGESTION | MERCHANT_NORMALIZATION | ENTRY_PARSING | PDF_EXTRACTION | ASSISTANT
    redact.ts              # mascara CPF/CNPJ, e-mail, telefone, números de conta/cartão, chaves Pix
    redact.test.ts
  application/
    ai-gateway.ts          # único ponto de entrada: consent -> quota -> redact -> provider -> log -> validação
    ai-usage.ts            # grava AiUsage, verifica cota diária
    ai-settings.ts         # lê/atualiza consentimento por usuário
    ai-cache.ts            # cache por usuário+tarefa+chave normalizada
  infra/
    openai/OpenAiProvider.ts   # adaptador (Responses API, structured outputs strict, tools)
    FakeProvider.ts            # determinístico para testes
    provider-registry.ts       # escolhe adaptador por AI_PROVIDER; indisponível sem chave/modelo
    AiController.ts            # prefixo /ai
    index.ts
  tests/                    # integração/E2E com FakeProvider
```

Porta (resumo; assinatura final em `llm-provider.ts`):

```ts
export type LlmTier = "fast" | "smart"; // mapeados em AI_MODEL_FAST / AI_MODEL_SMART
export interface LlmProvider {
	readonly name: string;
	generateObject<T>(req: {
		task: AiTask;
		tier: LlmTier;
		system: string;
		input: string | LlmContentPart[]; // texto, imagens (data URL) ou arquivos PDF
		schema: TSchema; // TypeBox -> JSON Schema strict
		maxOutputTokens: number;
		signal?: AbortSignal;
	}): Promise<{ data: T; usage: LlmUsage }>;
	runTools(req: {
		task: AiTask;
		tier: LlmTier;
		system: string;
		messages: LlmMessage[];
		tools: LlmTool[]; // somente leitura; handlers fornecidos pelo chamador
		maxSteps: number;
		signal?: AbortSignal;
	}): Promise<{ text: string; toolCalls: LlmToolTrace[]; usage: LlmUsage }>;
}
```

`AiGateway` é o único código autorizado a chamar um provedor. Ele: (1) exige `ai.enabled` do usuário e provedor disponível; (2) aplica cota diária por usuário/tarefa; (3) aplica `redact`; (4) chama o provedor com timeout e `AbortSignal`; (5) **revalida a saída contra o schema TypeBox**; (6) grava `AiUsage` (tarefa, modelo, tokens, latência, status; **nunca** conteúdo); (7) emite span OTel via `@zaimu/observability`. Erros viram `AiUnavailableError`, `AiConsentRequiredError`, `AiQuotaExceededError`, `AiInvalidOutputError` (enum de erros traduzível no frontend).

### Configuração (`backend/.env.example`)

```
# Recursos de IA (opcional). Sem chave e modelos, o recurso fica indisponível.
AI_PROVIDER=openai
OPENAI_API_KEY=
AI_MODEL_FAST=      # classificação/normalização/extração curta
AI_MODEL_SMART=     # PDF, assistente
AI_DAILY_REQUEST_LIMIT=200
AI_REQUEST_TIMEOUT_MS=60000
```

### Dados (`packages/sql/src/prisma/contract.prisma` + migração em `packages/sql/migrations/app`)

- `user.aiEnabled Boolean @default(false)` e `user.aiConsentAt TimestampJsDate(3)?`.
- `AiUsage { id, userId, task, provider, model, inputTokens, outputTokens, latencyMs, status, createdAt }` com índice `(userId, createdAt)`; sem texto de entrada/saída.
- `AiSuggestionCache { id, userId, task, key, result Json, createdAt }` único em `(userId, task, key)`; `key` é o texto normalizado (nunca o original completo da transação).
- Propriedade/ownership e RLS-guard seguem o padrão das demais tabelas; usuário excluído remove cache e uso (cascade).
- Migração só é planejada/criada localmente (`migration plan`); **nunca aplicada em banco remoto**.

### Endpoints base (`backend-endpoint-sdk`)

- `GET /ai/settings` -> `{ available: boolean, enabled: boolean, consentAt: string | null }`.
- `PATCH /ai/settings` `{ enabled: boolean }` (ativar grava `aiConsentAt`).
- Demais endpoints abaixo, todos exigindo `enabled`.

### Frontend base

- Hook `useAiSettings` em `frontend/src/lib/api/` (enquanto o SDK não expõe) e componente `AiSuggestionBadge` (selo "IA" + aceitar/recusar) em `frontend/src/components/ui/`.
- `AiSettings` na tela de Ajustes (`frontend/src/routes/settings/components/`): interruptor, explicação do que sai do dispositivo, indisponível para visitante.
- Atualizar `frontend/src/routes/privacy.tsx` e a seção de consentimento. i18n ainda não foi adotado no frontend: textos seguem o idioma atual do app e **não criam estrutura de locale nova** (regra do `AGENTS.md`).

## Fases

Cada fase termina com commit atômico (`feat(backend)`, `feat(frontend)`, `docs`, `feat(sql)`), cada uma validada pelo hook de pré-commit. Marque `[x]` ao concluir.

### Fase 0 - Fundação [x] (validação visual e teste de integração pendentes)

- [ ] Schema + migração (`aiEnabled`, `aiConsentAt`, `AiUsage`, `AiSuggestionCache`).
- [ ] Porta `LlmProvider`, `AiGateway`, `redact`, `ai-usage`, `ai-settings`, `ai-cache`.
- [ ] `OpenAiProvider` (Responses API; structured outputs `strict`; tool calling; entrada de imagem/PDF) e `FakeProvider`.
- [ ] `AiController` com `/ai/settings`; registro em `backend/src/server.ts`; `.env.example`.
- [ ] Regeneração do SDK (`backend-endpoint-sdk`), `AiSettings` + `AiSuggestionBadge` no frontend.
- [ ] Documentação: seção "Assistência por IA" em `docs/business-rules.md` e `docs/engineering-rules.md`; `docs/development/ai.md` (como adicionar tarefa/provedor).

### Fase 1 - Tags e estabelecimentos [x] parcial (falta job `ai-categorize-import`, lote na fatura de cartão e recorrências)

Backend (`backend/src/modules/ai/application/tag-suggestions.ts`, `merchant-normalization.ts`):

- `POST /ai/suggest-tags` `{ items: [{ key, description, merchant?, amountMinor?, currency? }] (<=100) }` -> `{ suggestions: [{ key, tags: [{ text, isNew }], merchantName? }] }`. O prompt recebe o vocabulário de tags do próprio usuário (mais usadas primeiro, truncado) e exemplos de aceitações anteriores (descrição normalizada -> tags).
- Saída revalidada: tags normalizadas por `tag-text.ts`, no máximo 20, texto novo só se `isNew`.
- Cache por `normalizeStoreName(...)`: o mesmo estabelecimento não é reenviado.
- `POST /ai/normalize-merchants` `{ names: string[] }` -> `{ results: [{ original, name, confidence }] }`, reusando `normalizeStoreName` para a chave e `resolveStore` apenas após aceitação.
- Job em worker: `ai-categorize-import` (fila nova) para categorizar um lote inteiro de importação sem bloquear a UI; marca itens com sugestão **sem** alterar `TransactionImportItem` (sugestões ficam em tabela/estrutura separada e só aplicam ao aceitar).

Frontend: chips de sugestão no seletor de tags do formulário de transação/compra e na revisão de importação (`frontend/src/routes/transactions/components`, componentes de importação), com "Aceitar todas" apenas para itens sem pendências; selo `AiSuggestionBadge`.

### Fase 2 - Fallback de PDF não reconhecido [x] parcial (só extrato bancário; lote marcado com provider GENERIC; falta fatura de cartão)

- Em `transaction-imports` e `credit-card-imports`, quando o leitor determinístico falha por layout não reconhecido **e** o usuário tem IA ativa, oferecer "Tentar leitura por IA" (nunca automático, nunca troca silenciosa de leitor).
- `POST /ai/extract-statement` envia o PDF (após remoção de senha/metadados) ao provedor `smart`, com schema equivalente aos itens de importação.
- **Verificação determinística obrigatória** (`ai-extraction-verifier.ts`): soma dos itens vs. total declarado no documento, datas dentro do período, valores em centavos, sem itens duplicados. Falhou: rejeita o lote com erro explicável; passou: cria lote pendente marcado `extractedByAi`, que **não participa de aprovação em lote**.
- O fluxo posterior (conciliação, antecipação, reembolso) é o mesmo dos parsers existentes.

### Fase 3 - Entrada em linguagem natural [x]

- `POST /ai/parse-entry` `{ text, locale, today, timezone }` -> rascunho tipado: `kind` (`EXPENSE | INCOME | TRANSFER | CARD_PURCHASE | RECURRENCE`), descrição, valor (string decimal), moeda, data, conta/cartão **como texto candidato** (resolvido contra as contas do usuário no servidor, ambíguo -> lista de candidatos), parcelas, rateio de dívida (pessoa + método), tags.
- O servidor resolve nomes para IDs reais com as contas do próprio usuário; o cliente recebe o rascunho para pré-preencher o formulário existente. Salvar usa os endpoints atuais.
- Entrada opcional por voz (Web Speech API no cliente, sem enviar áudio ao backend) e por foto de recibo (imagem -> mesmo endpoint com `image`).
- Frontend: campo "Descrever com IA" no topo dos formulários de transação, compra no cartão e recorrência.

### Fase 4 - Assistente de perguntas [x]

- `POST /ai/assistant` com `runTools` e ferramentas **somente leitura** sobre o escopo do usuário: `get_dashboard_summary`, `get_period_comparison`, `list_transactions(filters)`, `get_card_statements`, `get_forecast`, `get_debt_balances`. As ferramentas chamam os serviços/consultas já existentes, sem SQL novo.
- Resposta: texto + `citations` (ferramenta, parâmetros, rota da tela). Todo número da resposta deve vir de resultado de ferramenta; o servidor rejeita respostas que citem valores ausentes dos resultados (verificação por extração de números).
- Limites: máximo de passos, de linhas por ferramenta e de tokens; sem escrita, sem acesso a credenciais, respeitando compartilhamento (`sharing`).
- Frontend: painel "Perguntar" (modal compartilhado `Dialog`, histórico de navegação respeitado).

### Fase 5 - Recorrências, anomalias e planejamento assistido [ ]

- Detecção **determinística** de padrões (mesmo estabelecimento/valor em ciclo regular) em `domain/`; a IA apenas nomeia e explica. Sugestão -> pré-preenche `Recurrence`; usuário confirma.
- Anomalias (cobrança duplicada, assinatura que subiu): regras determinísticas geram o achado, IA redige a explicação opcional.
- Planejamento: sugerir reservas de `budget` a partir do histórico; a regra de não sobreposição de vigências continua validada pelo backend.

### Fase 6 - Empréstimos e instituições [ ]

- `tools/loan-comparison`: extrair oferta de texto/PDF para pré-preencher o comparador.
- Fila "Sugerir à equipe": pré-preencher campos de instituição a partir de página/PDF oficial; fila de aprovação de admins inalterada.

## Execução em paralelo

Sequência: **Fase 0 sozinha primeiro** (fixa o contrato e o SDK), depois fan-out com propriedade de arquivos disjunta, cada agente em seu próprio worktree/branch a partir do commit da Fase 0, integração por cherry-pick no branch de tarefa:

| Agente | Escopo                                             | Arquivos próprios                                                                                    |
| ------ | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| A      | Fase 1 backend (tags, estabelecimentos, job)       | `ai/application/tag-suggestions.ts`, `merchant-normalization.ts`, rotas em `ai/infra/routes/tags.ts` |
| B      | Fase 3 backend (parse-entry + resolução de contas) | `ai/application/entry-parsing.ts`, `ai/infra/routes/entry.ts`                                        |
| C      | Fase 2 backend (extração + verificador)            | `ai/application/statement-extraction.ts`, `ai-extraction-verifier.ts`                                |
| D      | Fase 4 backend (ferramentas + assistente)          | `ai/application/assistant/*`, `ai/infra/routes/assistant.ts`                                         |
| E      | Frontend das Fases 1 e 3                           | componentes de chips/"Descrever com IA"                                                              |
| F      | Frontend da Fase 4 + docs/privacidade              | painel "Perguntar", `privacy.tsx`, docs                                                              |

Contrato compartilhado: `ai/infra/AiController.ts` apenas monta sub-rotas de arquivos próprios de cada agente (um arquivo por rota), evitando conflito. Regeneração do SDK é serializada pelo coordenador após integrar o backend. O coordenador publica relatório de progresso a cada agente concluído.

## Testes

Seguem as regras do repositório: unitários ao lado do arquivo, integração/E2E em `tests/` do módulo; nenhum teste chama a OpenAI (sempre `FakeProvider`). Cobrir: consentimento obrigatório, cota diária, redação de dados sensíveis, rejeição de saída fora do schema, verificador de PDF (soma divergente), isolamento por usuário, ausência de conteúdo em `AiUsage`, e que nenhuma rota de IA grava entidades financeiras.

## Riscos e mitigações

- Alucinação de valores: revalidação do schema + verificações determinísticas + citação de ferramentas.
- Privacidade (LGPD): opt-in, mascaramento, sem conteúdo em logs, retenção zero configurada na conta do provedor (ação operacional do dono, não do código), política de privacidade atualizada.
- Custo: cache por estabelecimento normalizado, tier `fast` para classificação, cota diária, lotes.
- Divergência com regras de importação: itens por IA nunca aprovados em lote; PDFs seguem aprovação manual.

## Pendências de validação

- Operação: obter `OPENAI_API_KEY`, definir `AI_MODEL_FAST`/`AI_MODEL_SMART` e habilitar retenção zero na conta OpenAI (fora do repositório).
- Revisão jurídica do texto de consentimento e da política de privacidade.
- Validação manual das fases de interface com capturas de tela (`ui-screenshot-validation`).

## Estado de execução (2026-12-09)

Fases 0 a 4 implementadas em `feat/ai-assistance` (backend, frontend, SQL, docs), sem push. Pendente de validação humana:

- Validação visual (`ui-screenshot-validation`) de AiSettings, "Descrever com IA", chips de tags, painel "Perguntar" e leitura de PDF por IA; exige backend, banco e provedor com chave.
- Testes de integração do módulo `ai` e das rotas HTTP nunca rodaram contra banco (o runner precisa de `valkey/valkey:latest` local); só testes unitários e a integração da Fase 2 num Postgres descartável.
- Conferir na documentação da OpenAI `text.format`, `usage` e `store` (escritos de memória em `OpenAiProvider`).
- Decisão: manter `provider = "GENERIC"` como marca de lote lido por IA ou criar coluna `extractedByAi` (exige migração).
- O cliente HTTP troca qualquer 429 por "Muitas solicitações"; a mensagem específica de cota diária (`AI_QUOTA_EXCEEDED`) não aparece.
- O botão "Tentar leitura por IA" aparece para qualquer falha de PDF na importação de extrato, pois o backend não expõe um código estável de layout não reconhecido.
- Fases 5 e 6 não iniciadas.
