# Sincronização bancária

Módulo `backend/src/modules/bank-sync`. Um provedor de sincronização é uma implementação de `BankSyncProvider` (`domain/provider.ts`) registrada em `infra/providers/index.ts`; API e interface só falam em `provider`. Hoje existe um provedor, `POLP` (Open Finance brasileiro via Polp/Celcoin v2). Outros países entram implementando a mesma interface e declarando seus `countries`.

## Configuração (Polp)

Credenciais pertencem à instância, não ao usuário. Defina no backend e no worker (`backend/.env.example`):

| Variável                              | Uso                                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `POLP_API_CLIENT` / `POLP_API_SECRET` | Credenciais do Dashboard Polp (`x-api-client`, `x-api-secret`). Sem elas o provedor fica indisponível. |
| `POLP_SANDBOX`                        | `true` usa `/api/v2/sandbox`: consentimentos nascem autorizados, com dados fictícios, sem custo.       |
| `POLP_WEBHOOK_SECRET`                 | Segredo imprevisível (ex.: `openssl rand -hex 32`) usado no caminho do webhook.                        |

No Dashboard Polp, em Webhooks (provider Celcoin), cadastre `https://<backend>/bank-sync/webhooks/polp/<POLP_WEBHOOK_SECRET>` para os eventos `consents`, `accounts`, `credit_cards`, `bills`, `accounts.transactions` e `credit_cards.transactions`. A doc da Polp não descreve assinatura nem retentativas: por isso o segredo vai no caminho e o corpo é tratado só como dica. O handler identifica o dono pelo nosso banco, ignora ids desconhecidos e busca os dados na Polp com as credenciais da instância. Entregas duplicadas ou fora de ordem são idempotentes. Quando a Polp documentar uma assinatura, valide-a além do segredo.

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
- `POST /bank-sync/webhooks/polp/:secret`: público, só para a Polp.

Execuções simultâneas por usuário são serializadas; sinais de webhook ficam em fila. Lease expirado volta à fila pelo worker. A API nunca devolve segredos. Falha da Polp (inclusive 429) não encerra a sessão Zaimu.

## Testes locais

Respostas Polp são simuladas; nenhuma chamada real é feita. O sandbox Polp só com credenciais fornecidas explicitamente para essa finalidade.

```sh
bun test backend/src/modules/bank-sync/domain backend/src/modules/bank-sync/infra
bun run --cwd frontend test:bank-sync
```

Teste de integração em `backend/src/modules/bank-sync/tests/` usa banco descartável; teste de navegador usa Playwright com API simulada.
