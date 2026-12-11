# 0052 - Crédito de loja e empréstimos com atributos de compra

Status: em andamento (backend entregue; ver passos 7 e 9 pendentes).

## Contexto

Dois produtos de loja precisam caber no modelo:

- **Peça Agora, Pague Depois (iFood)**: cartão de crédito restrito a uma loja. Fatura, limite, pagamento e compras à vista ou parceladas já funcionam em `CreditCard`.
- **SParcelado (Shopee)**: empréstimo literal, cada compra é um contrato com parcelas próprias. O lado financeiro já é o `Loan` (antecipação com valor efetivo, vínculo com pessoa de dívidas). Falta dar ao `Loan` os atributos de uma compra: loja, horário, tags e cashback.

Juros e CET não entram: o contrato tem sempre um valor final e uma quantidade de parcelas. O SParcelado é lançado à mão; o `Loan` também pode ser sincronizado por open finance de outros bancos, então todo campo novo é opcional.

## Decisões

1. **Cashback extraído** do cartão para um módulo próprio `rewards`, usado por `CreditPurchaseRecord` e `Loan`. O cálculo do snapshot (conta, quantidade, moeda, rendimento) deixa de depender de regras de cartão: recebe taxa e conta explícitas. Cartões continuam resolvendo a taxa pelas regras da instituição; empréstimos recebem a taxa e a conta no cadastro. Isso foi confirmado com o usuário e abre exceção à regra de benefícios exclusivos do admin, valendo só para empréstimos (registrada em `docs/business-rules.md`).
2. **Sem tabela nova de recompensas.** `Loan` ganha as mesmas colunas de snapshot da compra. As duas consultas de saldo de recompensas (`monetary-balances-sql.ts` e `get-financial-account-balances.ts`) passam a ler uma fonte compartilhada (`UNION` de compras e empréstimos). Evita migrar dados existentes. Empréstimo não tem estorno, então não entra em `cashbackReversalsSql`.
3. **Dívida do empréstimo = custo do contrato - cashback.** O cashback é calculado sobre o valor original (soma das parcelas na contratação) e permanece mesmo que a quitação antecipada seja mais barata. Guarda-se o valor do cashback na moeda do contrato (`cashbackSourceAmount`) para abater da dívida sem reconverter.
4. **Consumo**: o empréstimo entra pelo valor total das parcelas, na data da compra, não pelo valor à vista.
5. **Loja e tags do empréstimo**: `storeName` livre, gravado como texto (como na compra); tags por `TagAssignment` com `entityType = "LOAN"`; `time` opcional.
6. **Cartão de loja**: `CreditCard.restrictedStoreId` opcional (FK para `Store`). Valida a loja nas compras do cartão e esconde campos de bandeira no cadastro.

## Passos

1. [x] Regras de negócio em `docs/business-rules.md`.
2. [x] Módulo `rewards`: snapshot extraído de `creditCards/application/cashback-snapshot.ts`; teste do cartão segue passando.
3. [x] Migração SQL `20261211T0411_store_credit_and_loan_purchase` (aditiva, não aplicada em nenhum banco).
4. [x] Backend de empréstimos: `POST /loans` aceita loja, horário, tags e cashback; snapshot gravado na criação. Edição de empréstimo existente ainda não aceita esses campos.
5. [x] Saldos de recompensas leem compras e empréstimos.
6. [x] Dívida abate o cashback em moeda do contrato (`loan-debt.ts`).
7. [ ] Consumo: pendente. Não existe hoje relatório de consumo que leia compras no backend ou frontend (`purchaseSpending` em `packages/finance` não tem consumidor); o empréstimo deve entrar nele pelo total das parcelas quando existir.
8. [x] Cartão de loja: `restrictedStoreId` em criação/edição de conta e validação nas compras manuais.
9. [~] Frontend: criação de empréstimo com loja, horário, tags e cashback (`LoanContractEditor`). Sem i18n no projeto ainda, então não há chaves. Pendente: tela do cartão de loja (o `StorePicker` trabalha com nome, `restrictedStoreId` exige id), edição de empréstimo existente e SDK gerado (a chamada usa `loanContractsApi` manual).
10. [x] Teste de integração `loan-purchase.integration.test.ts` (4 casos, incluindo dívida 34,90 - 2,09) e `loan-debt` seguem passando, rodados em Postgres descartável. Suíte completa não rodou: RabbitMQ/Valkey indisponíveis neste ambiente.

## Riscos

- Os branches `feat/crypto-cashback` e `integrate/crypto-cashback` também mexem em cashback; integrar este trabalho pode conflitar com eles.
- Importadores de empréstimo por open finance (plano 0050) não conhecem os campos novos; permanecem opcionais.

## Pendente

Validação e aprovação pelos desenvolvedores após a implementação.
