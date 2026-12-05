# Sincronização bancária

Módulo `backend/src/modules/bank-sync`. Um provedor de sincronização é uma implementação de `BankSyncProvider` (`domain/provider.ts`) registrada em `infra/providers/index.ts`; API e interface só falam em `provider`. Hoje existe um provedor, `POLP` (Open Finance brasileiro via Polp/Celcoin v2). Outros países entram implementando a mesma interface e declarando seus `countries`.

## Configuração (Polp)

Credenciais pertencem à instância, não ao usuário. Defina no backend e no worker (`backend/.env.example`):

| Variável                              | Uso                                                                                                       |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `POLP_API_CLIENT` / `POLP_API_SECRET` | Credenciais do Dashboard Polp (`x-api-client`, `x-api-secret`). Sem elas o provedor fica indisponível.    |
| `POLP_SANDBOX`                        | `true` usa `/api/v2/sandbox`: consentimentos nascem autorizados, com dados fictícios, sem custo.          |
| `POLP_WEBHOOK_SECRET`                 | Signing secret do webhook (HMAC-SHA256), exibido uma única vez pela Polp. Sem ele o webhook responde 404. |

No Dashboard Polp, em Webhooks (provider Celcoin), cadastre `https://<backend>/bank-sync/webhooks/polp` com **Assinatura HMAC-SHA256** ativada e copie o secret exibido para `POLP_WEBHOOK_SECRET` (ele só aparece nessa hora; perdeu, rotacione). Pode assinar todos os eventos: hoje consumimos `consents`, `accounts`, `credit_cards`, `bills`, `accounts.transactions` e `credit_cards.transactions`; os demais (investimentos, empréstimos, financiamentos) são confirmados com 200 e ignorados.

O handler segue [Webhooks Assinados](https://polp.com.br/docs/webhooks/signed): recebe o corpo como texto, compara `X-Webhook-Signature: sha256=<hex>` com o HMAC-SHA256 do corpo bruto em tempo constante e responde 401 sem processar nada quando o header falta ou não bate. Só depois o corpo é validado pelos schemas de `@zaimu/polp-api/webhooks` (`packages/polp-api`, que reúne o que é da API Polp: URL base, sandbox, autenticação e webhooks), que tipam os 18 eventos documentados em [Webhook Events](https://polp.com.br/docs/celcoin/webhooks/events). O corpo é só dica: o handler identifica o dono pelo nosso banco, ignora ids desconhecidos e busca os dados na Polp com as credenciais da instância. Entregas duplicadas ou fora de ordem são idempotentes. A assinatura não cobre timestamp, então um replay é possível, mas inofensivo pelo mesmo motivo.

Rotação: desative e reative a assinatura no Dashboard (ou `PATCH /api/webhooks/{id}` com `signing_enabled` `false` e depois `true`) e atualize `POLP_WEBHOOK_SECRET` no backend e no worker; entregas assinadas com o secret antigo recebem 401 durante a troca.

Cada consentimento é cobrado pela Polp à instância e há teto mensal por CPF/CNPJ; evite recriar conexões desnecessariamente (a API reaproveita o consentimento existente).

## Fluxo do usuário

1. Ajustes - Sincronização bancária: escolher provedor, banco e informar CPF (e CNPJ em conexão empresarial). CPF/CNPJ vão só na criação do consentimento; não são gravados nem registrados em log.
2. O app redireciona na hora para o link de autorização do banco (uso único, vale cerca de 1 minuto). Sem `redirectUrl` (planos Pro/Ultra), o usuário volta manualmente ao app.
3. Webhook `consents` com `AUTHORISED` busca contas e cartões; a tela consulta o próprio backend até o status mudar.
4. O usuário vincula cada conta/cartão remoto a um destino local compatível. Contas sem vínculo ou pausadas não são importadas.
5. Transações chegam por webhook (`*.transactions`, com a janela `fromUpdatedAt`…); o botão Buscar executa uma reconciliação completa e idempotente.

Desconectar revoga o consentimento na Polp e remove vínculos, preservando histórico, descartes e identidades externas.

## Contrato

- `GET /bank-sync`: provedores, conexões (com contas remotas e vínculos) e última consulta.
- `GET /bank-sync/providers/:provider/institutions`: instituições do provedor.
- `POST /bank-sync/connections`: cria consentimento e devolve `authorizeUrl`/`availableAt`.
- `POST /bank-sync/connections/:id/refresh`: atualiza status, contas e cartões sob demanda.
- `PUT /bank-sync/connections/:id/bindings`: configura, pausa ou remove vínculo; valida proprietário e compatibilidade.
- `DELETE /bank-sync/connections/:id` e `DELETE /bank-sync`: desconectam.
- `POST /bank-sync/sync` / `GET /bank-sync/sync?runId=...`: busca completa e progresso.
- `POST /bank-sync/webhooks/polp`: público, autenticado pela assinatura HMAC da Polp.

Execuções simultâneas por usuário são serializadas; sinais de webhook ficam em fila. Lease expirado volta à fila pelo worker. A API nunca devolve segredos. Falha da Polp (inclusive 429) não encerra a sessão Zaimu.

## Testes locais

Respostas Polp são simuladas; nenhuma chamada real é feita. O sandbox Polp só com credenciais fornecidas explicitamente para essa finalidade.

```sh
bun test packages/polp-api/src backend/src/modules/bank-sync/domain backend/src/modules/bank-sync/infra
bun run --cwd frontend test:bank-sync
```

Teste de integração em `backend/src/modules/bank-sync/tests/` usa banco descartável; teste de navegador usa Playwright com API simulada.
