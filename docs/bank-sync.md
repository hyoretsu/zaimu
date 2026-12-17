# Sincronização bancária

Módulo `backend/src/modules/bank-sync`. Um provedor de sincronização é uma implementação de `BankSyncProvider` (`domain/provider.ts`) registrada em `infra/providers/index.ts`; API e interface só falam em `provider`. Hoje existe um provedor, `POLP` (Open Finance brasileiro via Polp/Celcoin v2). Outros países entram implementando a mesma interface e declarando seus `countries`.

## Configuração (Polp)

Credenciais pertencem à instância, não ao usuário. Defina no backend e no worker (`backend/.env.example`):

| Variável                              | Uso                                                                                                       |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `POLP_API_CLIENT` / `POLP_API_SECRET` | Credenciais do Dashboard Polp (`x-api-client`, `x-api-secret`). Sem elas o provedor fica indisponível.    |
| `POLP_SANDBOX`                        | `true` usa `/api/v2/sandbox`: consentimentos nascem autorizados, com dados fictícios, sem custo.          |
| `POLP_WEBHOOK_SECRET`                 | Signing secret do webhook (HMAC-SHA256), exibido uma única vez pela Polp. Sem ele o webhook responde 404. |

No Dashboard Polp, em Webhooks (provider Celcoin), cadastre `https://<backend>/webhooks/polp` com **Assinatura HMAC-SHA256** ativada e copie o secret exibido para `POLP_WEBHOOK_SECRET` (ele só aparece nessa hora; perdeu, rotacione). Pode assinar todos os eventos: hoje consumimos `consents`, `accounts`, `credit_cards`, `bills`, `accounts.transactions` e `credit_cards.transactions`; os demais (investimentos, empréstimos, financiamentos) são confirmados com 200 e ignorados.

O handler segue [Webhooks Assinados](https://polp.com.br/docs/webhooks/signed): recebe o corpo como texto, compara `X-Webhook-Signature: sha256=<hex>` com o HMAC-SHA256 do corpo bruto em tempo constante e responde 401 sem processar nada quando o header falta ou não bate. Só depois o corpo é validado pelos schemas de `@zaimu/polp-api/webhooks` (`packages/polp-api`, que reúne o que é da API Polp: URL base, sandbox, autenticação e webhooks), que tipam os 18 eventos documentados em [Webhook Events](https://polp.com.br/docs/celcoin/webhooks/events). O corpo é só dica: o handler identifica o dono pelo nosso banco, ignora ids desconhecidos e busca os dados na Polp com as credenciais da instância. Entregas duplicadas ou fora de ordem são idempotentes. A assinatura não cobre timestamp, então um replay é possível, mas inofensivo pelo mesmo motivo.

A rota pertence ao módulo genérico `backend/src/modules/webhooks`: `POST /webhooks/<origem>` escolhe o handler pelo segmento do caminho em `infra/handlers.ts`, entrega o corpo bruto, responde 404 para origem desconhecida ou não configurada e 401 quando a verificação da origem falha. A origem fica no caminho, não num header: provedores nem sempre permitem headers customizados e um header de roteamento não autentica nada. O handler da Polp fica em `bank-sync/infra/polp-webhook.ts`; um novo provedor (ex.: Pluggy) só implementa `WebhookHandler` e se registra no mapa.

### Recebimento na borda (Lambda + SQS, opcional)

Para que nenhum webhook se perca com a API lenta ou fora do ar, aponte o webhook da Polp para uma Lambda em vez da API. `backend/src/lambda/webhooks.ts` valida a assinatura HMAC (mesmo `POLP_WEBHOOK_SECRET`), grava `{source, body, headers, receivedAt}` no SQS e responde 200; se o `SendMessage` falhar responde 503 (a Polp reenvia) e nunca confirma uma entrega que não ficou na fila. A fonte vem do último segmento do caminho (`/webhooks/polp`), igual à API. Sem banco, sem broker.

- **Bundle:** `bun run export` em `backend/` gera `out/lambda/<arquivo>/index.mjs` para cada `src/lambda/*.ts` (um arquivo = uma função exportando `handler`; `@aws-sdk/*` fica externo, o runtime Node da Lambda já traz o SDK v3). Handler: `index.handler`, runtime Node 20+, Function URL ou API Gateway HTTP API (payload v2). Env da Lambda: `WEBHOOK_QUEUE_URL`, `POLP_WEBHOOK_SECRET`. Permissão: `sqs:SendMessage` na fila.
- **Consumo:** com `WEBHOOK_QUEUE_URL` definido no worker, `WebhookQueueConsumer` faz long polling (lotes de 10) e entrega cada mensagem ao mesmo `WebhookHandler` da rota, que reverifica a assinatura. A mensagem só é apagada após o handler concluir (ou quando nunca poderia concluir: malformada, origem desconhecida, assinatura inválida); em falha ela volta após o _visibility timeout_. Configure uma DLQ com redrive (`maxReceiveCount` ~5) e alarmes de idade da mensagem mais antiga e tamanho da DLQ. O worker precisa de credenciais AWS com `sqs:ReceiveMessage` e `sqs:DeleteMessage`.
- A rota `POST /webhooks/polp` da API continua funcionando; use uma ou outra no cadastro da Polp.

Rotação: desative e reative a assinatura no Dashboard (ou `PATCH /api/webhooks/{id}` com `signing_enabled` `false` e depois `true`) e atualize `POLP_WEBHOOK_SECRET` no backend e no worker; entregas assinadas com o secret antigo recebem 401 durante a troca.

Cada consentimento é cobrado pela Polp à instância e há teto mensal por CPF/CNPJ; evite recriar conexões desnecessariamente (a API reaproveita o consentimento existente).

## Países e instituições

Cada provedor declara em `credentials` os países atendidos e os documentos que o consentimento exige em cada um (rótulo, quantidade de dígitos e máscara). `GET /bank-sync` devolve o país do usuário (`preferredCountry`) e, por provedor, `available` só quando ele está configurado **e** atende esse país, além dos `credentials` do país. `GET /bank-sync/countries` (público) lista os países com algum provedor configurado; a interface usa essa lista para esconder a entrada de Ajustes. A criação de conexão recusa (403) usuários de países não atendidos e valida os documentos pelo tamanho declarado.

O consentimento não envia `products`: a Polp então pede todos os produtos (`ACCOUNT`, `CREDIT_CARD_ACCOUNT`, `CREDIT_OPERATIONS`, `INVESTMENTS`, `EXCHANGE`).

`application/institution-links.ts` mapeia as instituições do provedor (`FinancialInstitutionProviderLink`, único por provedor e id externo) para `FinancialInstitution`: nome normalizado ou apelido de instituição aprovada; sem correspondência, cria uma instituição `RESERVED` com `incomplete=true` e configuração nula (ver regras de negócio, "Instituições reservadas"). Roda em segundo plano ao listar instituições, no máximo a cada 10 minutos por processo, sob `pg_try_advisory_xact_lock` para que só um processo trabalhe por vez. Logos HTTPS de até 512 KB (PNG, JPEG, WebP, GIF) são copiados para o S3 com chave por hash do conteúdo; sem S3 configurado ou se a cópia falhar, guarda-se a URL do provedor e a cópia é tentada de novo quando o S3 estiver disponível. O logo da instituição só é preenchido quando vazio ou quando veio do mesmo vínculo.

## Armazenamento de logos (S3, opcional)

| Variável                                                                  | Uso                                                                            |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `S3_BUCKET` / `S3_PUBLIC_URL`                                             | Bucket e URL pública de leitura (CDN ou bucket público). Ambos ativam a cópia. |
| `S3_ENDPOINT` / `S3_REGION` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Lidos pelo cliente S3 do Bun (R2, MinIO e AWS funcionam).                      |
| `S3_PREFIX`                                                               | Pasta opcional dentro de um bucket compartilhado.                              |

## Fluxo do usuário

1. Ajustes - Sincronização bancária (só em países atendidos): escolher provedor, banco e informar o documento do país (no Brasil, CPF; CNPJ em conexão empresarial; o CPF é sempre exigido, pois a Polp aceita CPF ou CPF + CNPJ, nunca só CNPJ). Instituições `BUSINESS` exigem CPF do representante + CNPJ e a opção empresarial vem marcada e travada; `PERSONAL` rejeita CNPJ. Documentos vão só na criação do consentimento; não são gravados nem registrados em log.
2. O app redireciona na hora para o link de autorização do banco (uso único, vale cerca de 1 minuto). Sem `redirectUrl` (planos Pro/Ultra), o usuário volta manualmente ao app.
3. Webhook `consents` com `AUTHORISED` busca contas e cartões; a tela consulta o próprio backend até o status mudar.
4. Para reconhecer cada conta/cartão remoto, "Ver transações" mostra as últimas 15 transações dos últimos 60 dias que o banco informa (lidas na hora da Polp, sem gravar nada; indisponível para renda fixa). O usuário vincula cada conta/cartão remoto a um destino local compatível. Contas sem vínculo ou pausadas não são importadas.
5. Transações chegam por webhook (`*.transactions`, com a janela `fromUpdatedAt`…); o botão Buscar agora lê só o que a Polp alterou desde a última leitura completa do vínculo e Reconsultar tudo executa a reconciliação completa e idempotente do histórico.

**Busca incremental.** Cada vínculo guarda `syncedThrough`: o instante em que começou sua última leitura completa e sem falhas. A próxima busca sem `full` pede à Polp só as transações com `fromUpdatedAt` 24 h antes desse instante (a folga absorve atraso e relógio). Leem tudo: vínculo sem marco (novo, religado ou movido) e `full: true` (botão Reconsultar tudo). **Webhooks:** a janela do aviso é só uma dica; a busca do sinal começa no marco do vínculo (ou na dica, se for mais antiga), então uma transação cujo webhook se perdeu é recuperada pelo próximo aviso da mesma conta. A busca do sinal também avança o marco. Leituras com falha não o avançam. A deduplicação segue idempotente, então reler é seguro; só custa mais.

**Renda fixa.** Se o banco expõe renda fixa (`GET /consents/{id}/bank-fixed-incomes` e `/credit-fixed-incomes`), os títulos do consentimento aparecem como **uma única conta remota "Renda fixa"** (`kind: INVESTMENT`, id sintético `fixed-income:{consent}`), vinculável apenas a uma conta local do tipo poupança (Renda fixa no dashboard). Não há extrato: cada busca (completa ou por sinal `bank_fixed_incomes`/`credit_fixed_incomes`) soma o saldo **bruto** (`balance.gross_amount`) dos títulos em BRL e grava um ajuste de saldo na data da leitura mais recente (dia civil em São Paulo), atualizando o da mesma data. Usa-se o bruto porque o sistema aplica os próprios impostos da conta (diários ou no resgate); o líquido do banco não é gravado. Bancos sem renda fixa (hoje o Mercado Pago não expõe as caixinhas) não geram a conta. Fundos, Tesouro e renda variável não são lidos.

**Saldo das contas.** Ao fim do processamento de cada conta bancária vinculada (busca completa ou sinal), o sync lê o saldo atual (`GET /accounts/{id}`, `balance.available_amount`) e grava um **ajuste de saldo** na data da leitura (dia civil em São Paulo), atualizando o ajuste da mesma data. Assim o saldo final fica correto mesmo com histórico importado parcial: a Polp importa o histórico de forma progressiva e a janela não é configurável pela API (o cronograma do consentimento só expõe `account.transactions.backfill`, somente leitura). O ajuste é descartado automaticamente quando o saldo calculado coincide com ele. Cartões não têm saldo na Polp; moeda diferente da conta é ignorada. A leitura usa o saldo já sincronizado pela Polp, sem `balance/sync`, que consome cota.

Desconectar revoga o consentimento na Polp e remove vínculos, preservando histórico, descartes e identidades externas.

## Contrato

- `GET /bank-sync`: país do usuário, provedores (disponibilidade e documentos do país), conexões (com logo, contas remotas e vínculos) e última consulta.
- `GET /bank-sync/countries`: público; países com provedor configurado.
- `GET /bank-sync/providers/:provider/institutions`: instituições do provedor, com a instituição Zaimu mapeada (`financialInstitutionId`) e o logo armazenado.
- `POST /bank-sync/connections`: cria consentimento e devolve `authorizeUrl`/`availableAt`.
- `POST /bank-sync/connections/:id/refresh`: atualiza status, contas e cartões sob demanda.
- `GET /bank-sync/connections/:id/accounts/:accountId/transactions`: prévia somente leitura das transações recentes da conta remota, direto do provedor.
- `PUT /bank-sync/connections/:id/bindings`: configura, pausa ou remove vínculo; valida proprietário e compatibilidade.
- `DELETE /bank-sync/connections/:id` e `DELETE /bank-sync`: desconectam.
- `POST /bank-sync/sync` (`force`, `full`) / `GET /bank-sync/sync?runId=...`: busca e progresso. A busca é incremental por padrão; `full: true` lê todo o histórico.
- `POST /webhooks/polp`: público, autenticado pela assinatura HMAC da Polp (módulo `webhooks`, ver abaixo).

Execuções simultâneas por usuário são serializadas; sinais de webhook ficam em fila. Lease expirado volta à fila pelo worker. A API nunca devolve segredos. Falha da Polp (inclusive 429) não encerra a sessão Zaimu.

## Testes locais

Respostas Polp são simuladas; nenhuma chamada real é feita. O sandbox Polp só com credenciais fornecidas explicitamente para essa finalidade.

```sh
bun test packages/polp-api/src backend/src/modules/bank-sync/domain backend/src/modules/bank-sync/infra
bun run --cwd frontend test:bank-sync
```

Teste de integração em `backend/src/modules/bank-sync/tests/` usa banco descartável; teste de navegador usa Playwright com API simulada.

## Correção de conciliações já gravadas

`bun run --cwd backend bank-sync:repair [--user-id ID] [--apply]` (`backend/src/scripts/repair-bank-sync-reconciliation.ts`): sem `--apply` apenas relata. Com `--apply`, desvincula de um lançamento de conta os registros extras da mesma conta do banco que ele absorveu (mantém o de mesmo horário e as edições do lançamento), reprocessa esses registros para que cada um gere seu lançamento e reavalia as pendências da sincronização não editadas. Usa os registros já guardados (`BankSyncRecord.snapshot`); não chama a Polp.

## Compras internacionais sem moeda

Alguns bancos (Inter) informam uma compra estrangeira com `amount` rotulado como BRL e o valor convertido em `brazilian_amount`, sem a moeda original. Quando o rótulo BRL contradiz um `brazilian_amount` diferente, a moeda **não é presumida**: a compra vai para a revisão com o valor cobrado na fatura (`brazilian_amount`) e o campo `currency` pendente em `metadataMissing`. Ela nunca é vinculada nem aprovada automaticamente; o usuário informa a moeda e o valor original na edição da compra, o que resolve a pendência.

## Compras de cartão já lançadas

Uma compra do banco que bate com **uma única** compra do cartão (mesmo dia, mesmo parcelamento, valor dentro da tolerância de R$ 0,50 por parcela e nenhum outro registro do banco ocupando aquela parcela) é vinculada a ela na própria sincronização, mesmo que o banco dê outro nome à compra. Com duas ou mais candidatas, ou com a candidata já ocupada por outro registro, segue para revisão. Um rascunho de cartão sem edições do usuário (sem campos editados, rateio ou tags próprias) que passa a ter exatamente uma candidata é descartado e vinculado na leitura seguinte, sem esperar a revisão.

Um rascunho de cartão que a revisão já conciliou com uma compra ("Conciliada") e que o usuário não editou (sem campos editados) é vinculado a essa compra na leitura seguinte e some da revisão, sem precisar ser excluído. A conciliação copia loja, tags e rateio da compra para o rascunho, então esses dados não contam como edição. Isso também acontece na própria leitura da revisão: assim que a conciliação automática liga o rascunho a uma única compra, o registro do banco é vinculado a ela na hora, sem esperar a próxima sincronização.

Um rascunho sem edições do usuário que fica sem nenhuma candidata (nem de conta, nem de cartão) deixa de esperar a revisão: na leitura seguinte é descartado e o registro do banco é importado como novo e aprovado. Só os ambíguos (duas ou mais candidatas, ou candidata não segura) permanecem pendentes na tela de sincronização bancária e como importação nos cartões das outras telas. Registros que já estiveram vinculados a um lançamento (a correção do banco virou rascunho) e cartões sem o calendário da fatura continuam na revisão.

## Total da fatura

Ao fim da leitura de um cartão sem erros, o total que o banco informa em cada fatura (`bill_total_amount`, com `total_amount` como alternativa) é gravado como o valor da fatura (`manualTotalAmount`), no lugar da soma das compras sincronizadas. O nome do campo segue o padrão do Open Finance e ainda não foi confirmado contra a resposta real da Polp; sem o campo a fatura continua calculada.
