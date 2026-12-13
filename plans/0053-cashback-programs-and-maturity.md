# 0053 - Cashback de programas, liberação futura e rendimento por conta

Status: planejado. Nada implementado. Estende o plano 0052 (cashback já extraído para `rewards`).

## Contexto

Hoje cada compra de cartão (`CreditPurchaseRecord`) e cada empréstimo (`Loan`) guarda **um** snapshot de cashback, com a taxa vinda do admin (cartão) ou informada no empréstimo, creditado na data da compra. O uso real é mais amplo:

- A mesma compra pode render **dois** cashbacks: o do cartão (regra da instituição, configurada pelo admin) e o de um programa próprio (Méliuz, Shopee, iFood...), cada um numa conta de recompensas.
- A recompensa nem sempre entra na hora: pode ser creditada no **fechamento da fatura**, ou ficar **pendente por N dias** (AliExpress no Nubank: 60 dias) e ser **materializada depois**, inclusive manualmente quando o programa avisa.
- Contas de cashback **rendem** (ou não) com taxas diferentes: na tela do banco, o cashback do cartão e o de marketplace são saldos distintos, cada um com seu percentual do CDI (200% e 102% na captura). O banco ainda separa "acumulado na fatura" e "outros cashbacks" como valores **a receber**.
- Compras normais (não só empréstimo) precisam escolher a conta de cashback.

## Decisões propostas (confirmar antes do passo 2)

1. **Tabela própria de recompensas** (`PurchaseReward`), no lugar de colunas na compra. Motivo: uma compra tem 0 a N recompensas, cada uma com origem, conta, estado e data de liberação. Isso substitui a decisão 2 do plano 0052 ("sem tabela nova"), que só servia a uma recompensa por registro. As colunas de snapshot atuais em `CreditPurchaseRecord` e `Loan` são migradas para linhas da tabela e depois removidas, em migração própria.
2. **Origem** (`source`): `CARD_RULE` (regra da instituição, só admin) ou `PROGRAM` (informada por compra: conta + taxa). A exceção à regra "benefícios só do admin" passa a valer para `PROGRAM` em compras de qualquer tipo; `CARD_RULE` continua exclusiva do admin.
3. **Estados**: `PENDING` (previsto, fora do saldo), `CREDITED` (no saldo), `CANCELLED` (compra excluída ou recompensa negada pelo programa).
4. **Liberação** (`release`): `AT_PURCHASE`, `ON_STATEMENT_CLOSE` (só cartão, usa o fechamento da fatura da parcela raiz), `AFTER_DAYS` (N dias após a compra) ou `MANUAL`. Calcula-se `availableOn` na criação; um job diário e a leitura de saldo tratam como creditado o que já venceu, e `MANUAL` só muda por ação do usuário, que pode informar valor real recebido (o programa pode pagar diferente do previsto).
5. **Rendimento por conta, não por recompensa.** Taxas diferentes vêm de contas diferentes, e o rendimento composto de conta já existe (CDI/Selic, percentual, impostos). O rendimento só incide sobre o que já está `CREDITED`, a partir da data de crédito. O snapshot de rendimento por recompensa (`cashbackYield*`) fica só como legado, lido na migração, sem uso novo.
6. **Pendente aparece como "a receber"**, nunca no saldo nem em totais monetários, com a data prevista. Dívida de empréstimo (`loan-debt.ts`) só abate a recompensa de moeda do contrato; recompensa `PENDING` abate igual, pois o valor é garantido pela contratação, e uma recompensa `CANCELLED` devolve o abatimento.
7. **Estorno**: reembolso reverte recompensas proporcionalmente (hoje só `CARD_RULE` via `cashbackReversalsSql`); passa a valer para todas as linhas da compra. Recompensa `PENDING` é reduzida no previsto, `CREDITED` gera reversão.

## Passos (um commit atômico cada)

1. [ ] `docs/business-rules.md`: regras de origem, estados, liberação, rendimento por conta, "a receber" e estorno.
2. [ ] Contrato Prisma + migração aditiva: `PurchaseReward` (`id`, `userId`, referência polimórfica a compra ou empréstimo, `source`, `accountId`, `rate`, `amount`, `currency`, `release`, `availableOn`, `status`, `creditedAt`, `actualAmount`). Sem remover colunas ainda.
3. [ ] Migração de dados e leitura dupla: linhas criadas a partir dos snapshots existentes, `status = CREDITED`, `availableOn` = data da compra; saldo lê da tabela. Depois, migração que remove as colunas antigas.
4. [ ] Módulo `rewards`: criação de várias recompensas por compra (regra do cartão + programa), cálculo de `availableOn`, regras de moeda e conversão já existentes, edição de compra recalcula as linhas `PENDING`/`CREDITED`.
5. [ ] Saldo e "a receber": `monetary-balances-sql.ts` e `get-financial-account-balances.ts` somam só `CREDITED`; consulta nova de pendentes por conta com data prevista.
6. [ ] Materialização: job diário idempotente que credita `AFTER_DAYS` e `ON_STATEMENT_CLOSE` vencidos; endpoint para confirmar `MANUAL` com valor real e para cancelar.
7. [ ] Rendimento da conta de cashback incidindo só sobre aportes creditados; teste com duas contas de taxas diferentes.
8. [ ] Estorno de reembolso para todas as linhas; abatimento da dívida do empréstimo por linhas `PENDING`/`CREDITED`.
9. [ ] SDK e frontend: seção "Cashback" nas compras de cartão e de crédito da loja (conta + taxa + quando cai), listas e telas de conta mostrando "a receber", ação de confirmar recebimento. Validação visual em desktop e celular.
10. [ ] Testes de integração: duas recompensas na mesma compra, liberação a 60 dias, fechamento da fatura, manual com valor diferente, estorno parcial, saldo e rendimento por conta.

## Riscos e dúvidas

- A migração de dados toca todas as compras com cashback: gerar em worktree, testar com banco descartável, nunca aplicar em banco remoto sem pedido explícito.
- Dúvida: recompensa `MANUAL` pendente por muito tempo deve expirar? Proposta: não, fica até o usuário confirmar ou cancelar.
- Dúvida: `ON_STATEMENT_CLOSE` para parcelas futuras, quando a recompensa nasce na parcela raiz? Proposta: usar o fechamento da fatura da parcela raiz.
- Pontos (não monetários) seguem as mesmas linhas, sem rendimento nem abatimento de dívida.
- O fluxo de crédito da loja (loja obrigatória, sem instituição) está fora deste plano: segue no plano 0052.
