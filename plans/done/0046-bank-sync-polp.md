# Sincronização bancária com Polp (substitui Meu Pluggy)

Substitui o plano descartado `discarded/0020-meu-pluggy-open-finance.md`. Implementação local; sem push, migração externa nem chamadas reais à Polp.

## Decisões

- Credenciais Polp na instância (`POLP_API_CLIENT`, `POLP_API_SECRET`, `POLP_SANDBOX`, `POLP_WEBHOOK_SECRET`); usuário só escolhe banco, informa CPF/CNPJ e autoriza.
- Pluggy removido por completo (cliente, assistente, imagens, docs, chave de cifragem). Sem dados a preservar.
- "Open Finance" generalizado em "Sincronização bancária": módulo `bank-sync`, rotas `/bank-sync`, tabelas `BankSync*` com `provider`, enum `BANK_SYNC`, interface `BankSyncProvider` para outros países.
- Webhook como caminho principal (sem assinatura documentada: segredo no caminho, payload só como dica, dados buscados na Polp); Buscar agora para reconciliação completa.

## Etapas

- [x] Contrato SQL e migração preparada (renomes, `provider`, `scope`, `BANK_SYNC`), referências SQL cruas.
- [x] Backend: interface de provedor, tipos neutros, remoção do Pluggy.
- [x] Backend: `PolpClient`, mapeamento, rotas de conexão.
- [x] Backend: webhook, fila de sinais, runs com `scope`.
- [x] Frontend: nova tela, SDK regenerado, remoção do assistente.
- [x] Docs (`docs/bank-sync.md`, regras de negócio).

## Pendências de validação humana

- Conferir no sandbox Polp o mapeamento de parcelas (`charge_identificator` / `charge_number`) e o sinal de `amount` em cartão.
- Pedir à Polp assinatura/HMAC de webhook e substituir o segredo no caminho.
- Conferir no sandbox os nomes de campos Polp inferidos em `infra/providers/polp/mapping.ts` e o `resource_id` dos webhooks `accounts`, `credit_cards` e `bills`.
- Confirmar que o link `url_to_authenticate` fica em `polp.com.br` (capability Tauri restrita a esse domínio).
- Aplicar a migração (não aplicada por esta tarefa).
