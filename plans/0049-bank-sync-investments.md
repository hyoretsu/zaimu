# Sincronização bancária: investimentos (caixinhas, CDB/RDB, LCI/LCA)

Estende `bank-sync` (plano `done/0046-bank-sync-polp.md`) para trazer posições de renda fixa do Open Finance, como as caixinhas do Mercado Pago. Implementação local; sem push, migração externa nem chamadas reais à Polp.

## Investigação

- Hoje `PolpClient.connection()` lista só `/consents/{id}/accounts` e `/consents/{id}/credit-cards`. O consentimento já pede todos os produtos (`connect()` omite `products`), então **nenhuma nova autorização é necessária**.
- A Polp expõe (docs `polp.com.br/docs/celcoin`): `GET /consents/{id}/bank-fixed-incomes` (CDB, RDB, LCI, LCA bancários), `/credit-fixed-incomes`, `/funds`, `/treasure-titles`, `/variable-incomes`, mais `GET /bank-fixed-incomes/{id}` e `/bank-fixed-incomes/{id}/transactions` (cursor, `per_page` até 500, filtros `fromCreatedAt`/`fromUpdatedAt`/`fromDate`).
- Posição (`bank-fixed-incomes`): `id`, `investment_type`, `issuer_institution_cnpj_number`, `remuneration { indexer, post_fixed_indexer_percentage, pre_fixed_rate }`, `due_date`, `balance { gross_amount, net_amount, income_tax, financial_transaction_tax, blocked_balance, updated_at }`.
- Transação: `type` (ENTRADA/SAIDA), `transaction_type` (APLICACAO, RESGATE, VENCIMENTO, PAGAMENTO_JUROS, AMORTIZACAO, ...), `transaction_gross_value`, `transaction_net_value`, `income_tax`, `financial_transaction_tax`.
- Webhooks `bank_fixed_incomes`, `credit_fixed_incomes`, `funds`, `treasure_titles`, `variable_incomes` e `*.transactions` já são validados em `packages/polp-api`, mas `parseWebhookBody` os descarta.
- **Leitura real (2026-12-09, somente GET, com autorização do usuário):**
    - **Mercado Pago:** o consentimento está `AUTHORISED` com o produto `INVESTMENTS` solicitado, mas `/resources` lista apenas `ACCOUNT`, `CREDIT_CARD_ACCOUNT` e 7 `LOAN`. Não há `BANK_FIXED_INCOME`; `bank-fixed-incomes`, `credit-fixed-incomes`, `funds`, `treasure-titles` e `variable-incomes` retornam 200 com lista vazia. **As caixinhas do Mercado Pago não são expostas pelo Open Finance via Polp**; o que existe é o rendimento já recebido na conta (`RENDIMENTO_APLIC_FINANCEIRA`).
    - **PicPay:** `/resources` lista 14 `BANK_FIXED_INCOME`, todos CDB (100% a 102% do CDI, alguns 200%), cada aplicação sendo um título próprio com `quantity` e `updated_unit_price` (o saldo é `gross_amount`, `net_amount` com IR/IOF). Cerca de metade tem saldo zero (resgatados). Portanto a feature tem valor para o PicPay, mas como lotes minúsculos que devem ser agregados.
    - O Mercado Pago também tem 7 empréstimos disponíveis que não coletamos (fora deste plano).

## Decisões propostas

- Escopo da primeira entrega: **renda fixa bancária e de crédito** (`bank-fixed-incomes`, `credit-fixed-incomes`). Fundos, Tesouro e renda variável ficam para depois (mesmo formato de adaptador).
- Posições de uma conexão são **agregadas** em um único `RemoteAccount` de investimento por conexão e produto (somando só títulos com saldo > 0); um lote por conta geraria dezenas de contas. Destino local `FinancialAccount` do tipo `SAVINGS` (renda fixa no dashboard; `INVESTMENT` é renda variável).
- Saldo (decidido: o adequado ao sistema): o produto tem modo "imposto só no resgate", com saldo bruto e líquido exibido; a conta vinculada recebe `gross_amount` somado e o modo de imposto no resgate, de modo que o líquido (`net_amount`) apareça como já calculado pelo sistema.
- Movimentos: `APLICACAO`/`RESGATE` são transferências com a conta corrente do mesmo banco, não receita/despesa. Rendimentos (`PAGAMENTO_JUROS`, variação de saldo) entram como rendimento (`YIELD`).
- Desduplicação com a conta corrente: reconciliar pela regra existente de transferência interna com vários `externalId` (aplicação na caixinha aparece como saída na conta e `APLICACAO` na posição).
- A conta continua opt-in: sem vínculo, não importa (regra atual).

## Etapas

- [x] Leitura real dos consentimentos Mercado Pago e PicPay (ver Investigação).
- [ ] Domínio: `RemoteAccountKind` ganha `"INVESTMENT"`; `RemoteAccount` ganha saldo opcional; `WebhookKind` ganha `bank_fixed_incomes`, `credit_fixed_incomes` e as respectivas `.transactions`.
- [ ] `mapping.ts`: `mapFixedIncome` (nome `investment_type` + emissor/identificação, moeda BRL) e `mapFixedIncomeTransaction`, com testes de mapeamento.
- [ ] `PolpClient`: coletar `/consents/{id}/bank-fixed-incomes` e `/credit-fixed-incomes` em `connection()`, e `transactions()` para `/bank-fixed-incomes/{id}/transactions`; tolerar 404/403 por produto não consentido.
- [ ] `configuration.ts` e `sync.ts`: vincular `INVESTMENT` a `SAVINGS`; incluir `INVESTMENT` na checagem de tipo/compatibilidade do binding.
- [ ] `process-record.ts`: tratar aplicação/resgate como transferência interna e juros como rendimento; ajuste de saldo pelo `balance` quando divergir; recálculo de rendimento via `YieldRecalculations`.
- [ ] `signals.ts` e webhook: consumir os novos eventos.
- [ ] Teste de integração em `backend/tests`/`bank-sync/tests`; frontend: rótulo "Investimento" na tela de vínculos e i18n (`en-US` e `pt-BR` se existirem).
- [ ] Docs: `docs/bank-sync.md` e `docs/business-rules.md`.

## Pendências de validação humana

- Mercado Pago não expõe caixinhas: decidir se o escopo continua só para PicPay (agregado) e se a alternativa abaixo vale a pena.
- Alternativa para o Mercado Pago: capturar apenas os `RENDIMENTO_APLIC_FINANCEIRA` já recebidos na conta (hoje `YIELD`) e/ou importar o saldo por extrato.
