DO $$
BEGIN
  PERFORM set_config('zaimu.account_transfer', 'on', true);
  WITH pairs AS (
    SELECT a."id" AS "aId", b."id" AS "bId",
           count(*) OVER (PARTITION BY a."id") AS "aCount",
           count(*) OVER (PARTITION BY b."id") AS "bCount"
    FROM "Transaction" a
    JOIN "Transaction" b
      ON a."id" < b."id"
     AND a."userId" <> b."userId"
     AND a."type" = 'TRANSFER' AND b."type" = 'TRANSFER'
     AND a."counterpartTransactionId" IS NULL AND b."counterpartTransactionId" IS NULL
     AND a."originFinancialAccountId" IS NOT NULL AND a."destinationFinancialAccountId" IS NULL
     AND b."destinationFinancialAccountId" IS NOT NULL AND b."originFinancialAccountId" IS NULL
     AND a."originFinancialAccountId" = b."counterpartFinancialAccountId"
     AND b."destinationFinancialAccountId" = a."counterpartFinancialAccountId"
     AND a."date" = b."date"
     AND a."time" IS NOT DISTINCT FROM b."time"
    UNION ALL
    SELECT b."id", a."id",
           count(*) OVER (PARTITION BY b."id"),
           count(*) OVER (PARTITION BY a."id")
    FROM "Transaction" a
    JOIN "Transaction" b
      ON a."id" > b."id"
     AND a."userId" <> b."userId"
     AND a."type" = 'TRANSFER' AND b."type" = 'TRANSFER'
     AND a."counterpartTransactionId" IS NULL AND b."counterpartTransactionId" IS NULL
     AND a."originFinancialAccountId" IS NOT NULL AND a."destinationFinancialAccountId" IS NULL
     AND b."destinationFinancialAccountId" IS NOT NULL AND b."originFinancialAccountId" IS NULL
     AND a."originFinancialAccountId" = b."counterpartFinancialAccountId"
     AND b."destinationFinancialAccountId" = a."counterpartFinancialAccountId"
     AND a."date" = b."date"
     AND a."time" IS NOT DISTINCT FROM b."time"
  ), unique_pairs AS (
    SELECT "aId", "bId" FROM pairs WHERE "aCount" = 1 AND "bCount" = 1
  ), links AS (
    SELECT "aId" AS "id", "bId" AS "other" FROM unique_pairs
    UNION ALL
    SELECT "bId", "aId" FROM unique_pairs
  )
  UPDATE "Transaction" t SET "counterpartTransactionId" = links."other"
  FROM links WHERE t."id" = links."id";
END $$;
