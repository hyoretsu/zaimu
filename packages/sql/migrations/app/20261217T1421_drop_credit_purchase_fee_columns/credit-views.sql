CREATE VIEW public."CreditConsumption" AS  SELECT p.id,
    p.id AS "purchaseId",
    'INSTALLMENT'::text AS "entryKind",
    p."userId",
    p."creditCardId",
    i."statementId",
    p.description,
    p."storeName",
    p."purchaseDate",
    i."occurrenceDate",
    p."time",
    p."totalAmount" - COALESCE(( SELECT sum(r.amount) AS sum
           FROM "CreditRefundRecord" r
          WHERE r."purchaseId"::text = p.id::text AND r."deletedAt" IS NULL AND r."creditDate" <= CURRENT_DATE), 0::numeric) AS "totalAmount",
    ( SELECT count(*)::smallint AS count
           FROM "CreditInstallmentPlan" plan
          WHERE plan."purchaseId"::text = p.id::text) AS installments,
    1::smallint AS "currentInstallment",
    COALESCE(i.amount, ( SELECT "CreditInstallmentPlan".amount
           FROM "CreditInstallmentPlan"
          WHERE "CreditInstallmentPlan"."purchaseId"::text = p.id::text AND "CreditInstallmentPlan".number = 1)) AS "installmentAmount",
    i."hasImportedAmount",
    NULL::character varying AS "parentId",
    false AS "isRefund",
    false AS "isStatementCharge",
    NULL::character varying AS "refundOfPurchaseId",
    i."isSettled",
    i."settledByPurchaseId",
    p."refinancingFeeAmount",
    p."cashbackAccountId",
    p."cashbackAmount",
    p."cashbackYieldPeriod",
    p."cashbackYieldReferencePercentage",
    p."cashbackYieldReferenceRate",
    p."recurrenceId",
    p."recurrenceOccurrenceDate",
    p."externalId",
    p."createdAt",
    p."updatedAt"
   FROM "CreditPurchaseRecord" p
     LEFT JOIN LATERAL ( SELECT i_1.amount,
            i_1."createdAt",
            i_1."hasImportedAmount",
            i_1.id,
            i_1.number,
            i_1."occurrenceDate",
            i_1."purchaseId",
            i_1."settledByPurchaseId",
            i_1."statementId",
            i_1."updatedAt",
            i_1."isSettled"
           FROM "CreditInstallmentRecord" i_1
          WHERE i_1."purchaseId"::text = p.id::text
          ORDER BY i_1.number
         LIMIT 1) i ON true
UNION ALL
 SELECT r.id,
    p.id AS "purchaseId",
    'REFUND'::text AS "entryKind",
    p."userId",
    p."creditCardId",
    r."statementId",
    p.description,
    p."storeName",
    r."creditDate" AS "purchaseDate",
    r."creditDate" AS "occurrenceDate",
    r."time",
    - (r.amount - r."canceledAmount") AS "totalAmount",
    1::smallint AS installments,
    1::smallint AS "currentInstallment",
    - (r.amount - r."canceledAmount") AS "installmentAmount",
    r."externalId" IS NOT NULL AS "hasImportedAmount",
    NULL::character varying AS "parentId",
    true AS "isRefund",
    false AS "isStatementCharge",
    p.id AS "refundOfPurchaseId",
    false AS "isSettled",
    NULL::character varying AS "settledByPurchaseId",
    NULL::numeric AS "refinancingFeeAmount",
    NULL::character varying AS "cashbackAccountId",
    NULL::numeric AS "cashbackAmount",
    p."cashbackYieldPeriod",
    p."cashbackYieldReferencePercentage",
    p."cashbackYieldReferenceRate",
    NULL::character varying AS "recurrenceId",
    NULL::date AS "recurrenceOccurrenceDate",
    r."externalId",
    r."createdAt",
    GREATEST(r."updatedAt", p."updatedAt") AS "updatedAt"
   FROM "CreditRefundEffect" r
     JOIN "CreditPurchaseRecord" p ON p.id::text = r."purchaseId"::text
UNION ALL
 SELECT ch.id,
    NULL::character varying AS "purchaseId",
    'CHARGE'::text AS "entryKind",
    a."userId",
    s."creditCardId",
    ch."statementId",
    ch.description,
    NULL::character varying AS "storeName",
    ch."chargeDate" AS "purchaseDate",
    ch."chargeDate" AS "occurrenceDate",
    ch."time",
    ch.amount AS "totalAmount",
    1::smallint AS installments,
    1::smallint AS "currentInstallment",
    ch.amount AS "installmentAmount",
    ch."externalId" IS NOT NULL AS "hasImportedAmount",
    NULL::character varying AS "parentId",
    false AS "isRefund",
    true AS "isStatementCharge",
    NULL::character varying AS "refundOfPurchaseId",
    ch."isSettled",
    ch."settledByPurchaseId",
    NULL::numeric AS "refinancingFeeAmount",
    NULL::character varying AS "cashbackAccountId",
    NULL::numeric AS "cashbackAmount",
    NULL::"CashbackYieldPeriod" AS "cashbackYieldPeriod",
    NULL::numeric AS "cashbackYieldReferencePercentage",
    NULL::numeric AS "cashbackYieldReferenceRate",
    NULL::character varying AS "recurrenceId",
    NULL::date AS "recurrenceOccurrenceDate",
    ch."externalId",
    ch."createdAt",
    ch."updatedAt"
   FROM "CreditStatementCharge" ch
     JOIN "CreditCardStatement" s ON s.id::text = ch."statementId"::text
     JOIN "CreditCard" c ON c.id::text = s."creditCardId"::text
     JOIN "FinancialAccount" a ON a.id::text = c."financialAccountId"::text;

CREATE VIEW public."CreditEntry" AS  SELECT i.id,
    p.id AS "purchaseId",
    'INSTALLMENT'::text AS "entryKind",
    p."userId",
    p."creditCardId",
    i."statementId",
    p.description,
    p."storeName",
    p."purchaseDate",
    i."occurrenceDate",
    p."time",
    p."totalAmount",
    ( SELECT count(*)::smallint AS count
           FROM "CreditInstallmentPlan" plan
          WHERE plan."purchaseId"::text = p.id::text) AS installments,
    i.number AS "currentInstallment",
    i.amount AS "installmentAmount",
    i."hasImportedAmount",
        CASE
            WHEN i.id::text = p.id::text THEN NULL::character varying
            ELSE p.id
        END AS "parentId",
    false AS "isRefund",
    false AS "isStatementCharge",
    NULL::character varying AS "refundOfPurchaseId",
    i."isSettled",
    i."settledByPurchaseId",
    p."refinancingFeeAmount",
        CASE
            WHEN i.id::text = p.id::text THEN p."cashbackAccountId"
            ELSE NULL::character varying
        END AS "cashbackAccountId",
        CASE
            WHEN i.id::text = p.id::text THEN p."cashbackAmount"
            ELSE NULL::numeric
        END AS "cashbackAmount",
    p."cashbackYieldPeriod",
    p."cashbackYieldReferencePercentage",
    p."cashbackYieldReferenceRate",
    p."recurrenceId",
    p."recurrenceOccurrenceDate",
    p."externalId",
    i."createdAt",
    GREATEST(i."updatedAt", p."updatedAt") AS "updatedAt"
   FROM "CreditInstallmentRecord" i
     JOIN "CreditPurchaseRecord" p ON p.id::text = i."purchaseId"::text
     JOIN "CreditCardStatement" s ON s.id::text = i."statementId"::text
  WHERE NOT (EXISTS ( SELECT 1
           FROM "CreditRefundEffect" r
             JOIN "CreditCardStatement" rs ON rs.id::text = r."statementId"::text
          WHERE r."purchaseId"::text = p.id::text AND r."canceledAmount" > 0::numeric AND s."statementDate" > rs."statementDate" AND NOT i."isSettled" AND i."settledByPurchaseId" IS NULL))
UNION ALL
 SELECT r.id,
    p.id AS "purchaseId",
    'REFUND'::text AS "entryKind",
    p."userId",
    p."creditCardId",
    r."statementId",
    p.description,
    p."storeName",
    r."creditDate" AS "purchaseDate",
    r."creditDate" AS "occurrenceDate",
    r."time",
    - r.amount AS "totalAmount",
    1::smallint AS installments,
    1::smallint AS "currentInstallment",
    - (r.amount - r."canceledAmount") AS "installmentAmount",
    r."externalId" IS NOT NULL AS "hasImportedAmount",
    NULL::character varying AS "parentId",
    true AS "isRefund",
    false AS "isStatementCharge",
    p.id AS "refundOfPurchaseId",
    false AS "isSettled",
    NULL::character varying AS "settledByPurchaseId",
    NULL::numeric AS "refinancingFeeAmount",
    NULL::character varying AS "cashbackAccountId",
    NULL::numeric AS "cashbackAmount",
    p."cashbackYieldPeriod",
    p."cashbackYieldReferencePercentage",
    p."cashbackYieldReferenceRate",
    NULL::character varying AS "recurrenceId",
    NULL::date AS "recurrenceOccurrenceDate",
    r."externalId",
    r."createdAt",
    GREATEST(r."updatedAt", p."updatedAt") AS "updatedAt"
   FROM "CreditRefundEffect" r
     JOIN "CreditPurchaseRecord" p ON p.id::text = r."purchaseId"::text
UNION ALL
 SELECT ch.id,
    NULL::character varying AS "purchaseId",
    'CHARGE'::text AS "entryKind",
    a."userId",
    s."creditCardId",
    ch."statementId",
    ch.description,
    NULL::character varying AS "storeName",
    ch."chargeDate" AS "purchaseDate",
    ch."chargeDate" AS "occurrenceDate",
    ch."time",
    ch.amount AS "totalAmount",
    1::smallint AS installments,
    1::smallint AS "currentInstallment",
    ch.amount AS "installmentAmount",
    ch."externalId" IS NOT NULL AS "hasImportedAmount",
    NULL::character varying AS "parentId",
    false AS "isRefund",
    true AS "isStatementCharge",
    NULL::character varying AS "refundOfPurchaseId",
    ch."isSettled",
    ch."settledByPurchaseId",
    NULL::numeric AS "refinancingFeeAmount",
    NULL::character varying AS "cashbackAccountId",
    NULL::numeric AS "cashbackAmount",
    NULL::"CashbackYieldPeriod" AS "cashbackYieldPeriod",
    NULL::numeric AS "cashbackYieldReferencePercentage",
    NULL::numeric AS "cashbackYieldReferenceRate",
    NULL::character varying AS "recurrenceId",
    NULL::date AS "recurrenceOccurrenceDate",
    ch."externalId",
    ch."createdAt",
    ch."updatedAt"
   FROM "CreditStatementCharge" ch
     JOIN "CreditCardStatement" s ON s.id::text = ch."statementId"::text
     JOIN "CreditCard" c ON c.id::text = s."creditCardId"::text
     JOIN "FinancialAccount" a ON a.id::text = c."financialAccountId"::text;
