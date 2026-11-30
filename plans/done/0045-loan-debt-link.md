# 0045 — Empréstimos associados a dívidas

Status: código concluído em 2026-11-30. Validação e aprovação do desenvolvedor pendentes (tela do vínculo no modal do empréstimo não validada visualmente).

## Contexto

Quem contrata um empréstimo no próprio nome para outra pessoa quer que o custo total com juros vire dívida dela e que antecipações, quitações e estornos ajustem o valor sozinhos.

## Decisões

- Valor da dívida = custo do contrato: pagamentos líquidos (estornos cancelam; liquidação `REFINANCE` excluída) + total ainda devido (`loanContractCost`, `packages/finance/src/loan-contract.ts`). Pagar parcela em dia não altera; antecipação com desconto, quitação, estorno e edição de condições alteram.
- Encargos de atraso são repassados (entram no valor do recibo).
- Uma pessoa, 100% do contrato. Rateio fica para depois.
- Um evento `LOAN` gerenciado e atualizado no lugar, para um ajuste nunca aparecer como "Te pagou". Vínculo em `Loan.debtPersonId` / `Loan.debtEventId` (único).
- Todo caminho que muda o contrato passa por `saveLoanBook`, que chama `syncLoanDebtEvent` na mesma transação (idempotente). Renegociação/portabilidade transferem o vínculo ao sucessor, e o custo da cadeia soma o que os contratos anteriores efetivamente custaram.
- `PATCH /loans/:id/debt` vincula ou remove (`null`). Remover apaga o evento; pagamentos da pessoa permanecem.
- Fora de escopo: modo visitante (sem evento `LOAN`).

## Entregas

- [x] Schema e migração `loan_debt_link`.
- [x] `loanContractCost`, `syncLoanDebtEvent`, `setLoanDebtPerson`, endpoint, cache, contratos de transporte.
- [x] Teste de integração `loan-debt.integration.test.ts`.
- [x] Seletor de pessoa no editor do contrato e rótulos do evento `LOAN`.
- [x] `docs/business-rules.md`.
