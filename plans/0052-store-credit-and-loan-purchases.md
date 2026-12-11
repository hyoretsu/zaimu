# 0052 - Crédito de loja e empréstimos com atributos de compra

Status: em andamento.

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
5. **Loja e tags do empréstimo**: `storeName` livre (como na compra) resolvido por `resolveStore`; tags por `TagAssignment` com `entityType = "LOAN"`; `time` opcional.
6. **Cartão de loja**: `CreditCard.restrictedStoreId` opcional (FK para `Store`). Valida a loja nas compras do cartão e esconde campos de bandeira no cadastro.

## Passos

1. Regras de negócio em `docs/business-rules.md` (cashback, dívida de empréstimo, consumo, cartão de loja).
2. Módulo `rewards`: extrair o cálculo do snapshot de `creditCards/application/cashback-snapshot.ts`, mantendo o comportamento do cartão.
3. Migração SQL: colunas opcionais em `Loan` (`storeName`, `time`, `cashback*`, `cashbackSourceAmount`) e `CreditCard.restrictedStoreId`.
4. Backend de empréstimos: criação e edição aceitam loja, horário, tags e cashback; snapshot gravado na criação.
5. Saldos de recompensas leem compras e empréstimos pela fonte compartilhada.
6. Dívida: `loanChainCost` abate o cashback; testes de integração com o cenário 34,90 / 6% / quitação por 31,86 (dívida 29,77).
7. Consumo: empréstimos pelo total das parcelas.
8. Cartão de loja: campo, validação e DTOs.
9. SDK, frontend e i18n (todos os locales).
10. Testes de integração e, ao final, mover o plano para `plans/done/`.

## Riscos

- Os branches `feat/crypto-cashback` e `integrate/crypto-cashback` também mexem em cashback; integrar este trabalho pode conflitar com eles.
- Importadores de empréstimo por open finance (plano 0050) não conhecem os campos novos; permanecem opcionais.

## Pendente

Validação e aprovação pelos desenvolvedores após a implementação.
