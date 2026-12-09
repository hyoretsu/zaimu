# Sincronização bancária: empréstimos e financiamentos (pendências)

Pendência registrada a partir de `0049-bank-sync-investments.md`. Não implementado: exige um sistema de conciliação com os empréstimos locais (módulo `loans`), não só um novo tipo de conta remota.

## Investigação (2026-12-09, somente leitura)

- Mercado Pago: `/consents/{id}/resources` lista 7 recursos `LOAN` disponíveis. PicPay lista 18, todos indisponíveis.
- A Polp expõe `GET /consents/{id}/loans`, `GET /consents/{id}/financings`, `GET /loans/{id}` e `GET /financings/{id}` (hoje `loans` e `financings` já chegam como evento `consents` no webhook e são ignorados). O formato dos campos ainda não foi inspecionado.

## Por que não é igual a conta/cartão/investimento

- Um empréstimo remoto é um contrato com parcelas, saldo devedor, taxa e vencimentos; o sistema já tem empréstimos locais (cadastro manual, renegociação, portabilidade, vínculo com dívida e recorrência, ver `docs/business-rules.md`).
- Importar sem conciliar duplicaria contratos que o usuário já cadastrou e as parcelas pagas pela conta corrente (que já aparecem como transações importadas).

## Questões a decidir

- Chave de conciliação: número do contrato/identificador remoto x empréstimo local (campo novo `externalId` + conta de origem, como em transações).
- Fluxo: sugerir vínculo a um empréstimo local existente, ou criar um novo a partir do remoto, com revisão do usuário antes de gravar.
- Parcelas: usar o cronograma do banco ou recalcular localmente; como tratar parcelas pagas (a transação importada da conta deve ser vinculada à parcela, não duplicar).
- Saldo devedor: dado do banco como checkpoint (como o ajuste de saldo das contas) e divergências como alerta.
- Eventos: `loans`, `financings` e `*.transactions` (se existirem) no webhook.

## Etapas (a detalhar)

- [ ] Inspecionar `GET /consents/{id}/loans` e `/financings` e um contrato real (sanitizado).
- [ ] Modelar a conciliação e o contrato SQL (migração), com plano próprio antes de implementar.
- [ ] Implementar leitura, revisão e vínculo; i18n e docs.
