-- One transactional cutover: crypto becomes its own account type with balances keyed by (account, asset, network).
-- History is rewritten owner-neutrally, so the ownership guard is bypassed exactly like an account transfer does.
-- A value added to an enum is unusable until its transaction commits, and `migrate` applies the whole pending
-- graph in one transaction. Replace the type instead: a type created here can be used immediately.
ALTER TYPE public."FinancialAccountType" RENAME TO "FinancialAccountType_before_crypto";
CREATE TYPE public."FinancialAccountType" AS ENUM ('CHECKING','SAVINGS','INVESTMENT','CASH','CREDIT_CARD','REWARDS','CRYPTO');
ALTER TABLE public."FinancialAccount" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE public."FinancialAccount" ALTER COLUMN "type" TYPE public."FinancialAccountType" USING "type"::text::public."FinancialAccountType";
ALTER TABLE public."FinancialAccount" ALTER COLUMN "type" SET DEFAULT 'CHECKING';
DROP TYPE public."FinancialAccountType_before_crypto";

SELECT set_config('zaimu.account_transfer','on',true);

-- 1. Shared networks and the native network of every known crypto asset.
INSERT INTO public."CryptoNetwork" ("id","name","normalizedName","status") VALUES
 ('crypto-network-bitcoin','Bitcoin','bitcoin','APPROVED'),
 ('crypto-network-ethereum','Ethereum','ethereum','APPROVED'),
 ('crypto-network-solana','Solana','solana','APPROVED'),
 ('crypto-network-polygon','Polygon','polygon','APPROVED'),
 ('crypto-network-bnb-chain','BNB Chain','bnb chain','APPROVED'),
 ('crypto-network-arbitrum','Arbitrum','arbitrum','APPROVED'),
 ('crypto-network-optimism','Optimism','optimism','APPROVED'),
 ('crypto-network-base','Base','base','APPROVED'),
 ('crypto-network-avalanche','Avalanche','avalanche','APPROVED'),
 ('crypto-network-tron','Tron','tron','APPROVED'),
 ('crypto-network-litecoin','Litecoin','litecoin','APPROVED'),
 ('crypto-network-xrp-ledger','XRP Ledger','xrp ledger','APPROVED'),
 ('crypto-network-cardano','Cardano','cardano','APPROVED'),
 ('crypto-network-dogecoin','Dogecoin','dogecoin','APPROVED'),
 ('crypto-network-polkadot','Polkadot','polkadot','APPROVED'),
 ('crypto-network-bitcoin-cash','Bitcoin Cash','bitcoin cash','APPROVED'),
 ('crypto-network-stellar','Stellar','stellar','APPROVED'),
 ('crypto-network-cosmos','Cosmos Hub','cosmos hub','APPROVED'),
 ('crypto-network-near','NEAR','near','APPROVED'),
 ('crypto-network-ton','TON','ton','APPROVED'),
 ('crypto-network-sui','Sui','sui','APPROVED'),
 ('crypto-network-aptos','Aptos','aptos','APPROVED')
ON CONFLICT ("id") DO NOTHING;

CREATE TEMP TABLE crypto_asset_network ("assetCode" text PRIMARY KEY, "networkId" text NOT NULL) ON COMMIT DROP;
INSERT INTO crypto_asset_network ("assetCode","networkId") VALUES
 ('BTC','bitcoin'),('ETH','ethereum'),('SOL','solana'),('POL','polygon'),('MATIC','polygon'),('BNB','bnb-chain'),
 ('ARB','arbitrum'),('OP','optimism'),('AVAX','avalanche'),('TRX','tron'),('LTC','litecoin'),('XRP','xrp-ledger'),
 ('ADA','cardano'),('DOGE','dogecoin'),('DOT','polkadot'),('BCH','bitcoin-cash'),('XLM','stellar'),('ATOM','cosmos'),
 ('NEAR','near'),('TON','ton'),('SUI','sui'),('APT','aptos'),
 -- Tokens without a network of their own were issued on Ethereum.
 ('USDC','ethereum'),('USDT','ethereum'),('DAI','ethereum'),('LINK','ethereum'),('UNI','ethereum'),('AAVE','ethereum'),
 ('SHIB','ethereum'),('PEPE','ethereum'),('WBTC','ethereum'),('MKR','ethereum'),('CRV','ethereum'),('LDO','ethereum'),
 ('COMP','ethereum'),('SNX','ethereum'),('GRT','ethereum'),('ENS','ethereum'),('BAT','ethereum'),('SAND','ethereum'),
 ('MANA','ethereum'),('APE','ethereum'),('FET','ethereum'),('RENDER','ethereum'),('ONDO','ethereum'),('PYUSD','ethereum'),
 ('EURC','ethereum'),('TUSD','ethereum'),('USDS','ethereum');
UPDATE crypto_asset_network SET "networkId"='crypto-network-'||"networkId";

-- 2. Every denomination an account touches, split by asset kind. Declared holdings without any ledger use are "bare".
CREATE TEMP TABLE account_ledger_usage ("accountId" text, "assetCode" text) ON COMMIT DROP;
INSERT INTO account_ledger_usage
SELECT DISTINCT "accountId","assetCode" FROM (
 SELECT "financialAccountId" AS "accountId","assetCode" FROM public."BalanceAdjustment"
 UNION SELECT "originFinancialAccountId","bookingCurrency" FROM public."Transaction" WHERE "originFinancialAccountId" IS NOT NULL
 UNION SELECT "destinationFinancialAccountId",COALESCE("destinationCurrency","bookingCurrency") FROM public."Transaction" WHERE "destinationFinancialAccountId" IS NOT NULL
 UNION SELECT t."originFinancialAccountId",upper(fee->>'assetCode') FROM public."Transaction" t CROSS JOIN LATERAL jsonb_array_elements(t."fees"::jsonb) fee WHERE t."originFinancialAccountId" IS NOT NULL AND fee->>'assetCode' IS NOT NULL
 UNION SELECT "financialAccountId",COALESCE("accountCurrency","currency") FROM public."LoanPayment" WHERE "financialAccountId" IS NOT NULL
 UNION SELECT "financialAccountId","assetCode" FROM public."FinancialAccountYield"
 UNION SELECT "financialAccountId","assetCode" FROM public."DetachedRewardCredit"
) usage WHERE "accountId" IS NOT NULL AND "assetCode" IS NOT NULL;

CREATE TEMP TABLE account_crypto_usage ("accountId" text, "assetCode" text) ON COMMIT DROP;
INSERT INTO account_crypto_usage
SELECT DISTINCT usage."accountId",usage."assetCode" FROM (
 SELECT "accountId","assetCode" FROM account_ledger_usage
 UNION SELECT "financialAccountId","assetCode" FROM public."FinancialAccountAsset"
) usage JOIN public."Asset" asset ON asset."code"=usage."assetCode" AND asset."kind"='CRYPTO';

-- 3. Cases the migration refuses to guess. Nothing has been written yet.
DO $$ DECLARE problem text; BEGIN
 SELECT string_agg(DISTINCT usage."assetCode",', ') INTO problem FROM account_crypto_usage usage
 LEFT JOIN crypto_asset_network native ON native."assetCode"=usage."assetCode" WHERE native."assetCode" IS NULL;
 IF problem IS NOT NULL THEN RAISE EXCEPTION 'Crypto assets without a native network mapping (add them to crypto_asset_network): %',problem; END IF;

 SELECT string_agg(DISTINCT account."id",', ') INTO problem FROM account_crypto_usage usage
 JOIN public."FinancialAccount" account ON account."id"=usage."accountId" WHERE account."type" IN ('CREDIT_CARD','REWARDS');
 IF problem IS NOT NULL THEN RAISE EXCEPTION 'Crypto held by card or rewards accounts cannot be migrated: %',problem; END IF;

 SELECT string_agg(DISTINCT usage."accountId",', ') INTO problem FROM account_crypto_usage usage
 WHERE EXISTS (SELECT 1 FROM public."LoanPayment" payment WHERE payment."financialAccountId"=usage."accountId" AND COALESCE(payment."accountCurrency",payment."currency")=usage."assetCode")
 OR EXISTS (SELECT 1 FROM public."FinancialAccountYield" yield WHERE yield."financialAccountId"=usage."accountId" AND yield."assetCode"=usage."assetCode")
 OR EXISTS (SELECT 1 FROM public."DetachedRewardCredit" credit WHERE credit."financialAccountId"=usage."accountId" AND credit."assetCode"=usage."assetCode");
 IF problem IS NOT NULL THEN RAISE EXCEPTION 'Loan payments, yields or reward credits denominated in crypto cannot be migrated (accounts): %',problem; END IF;

 -- The origin account is debited the booked asset and every third-asset fee: they must share one account kind.
 SELECT string_agg(t."id",', ') INTO problem FROM public."Transaction" t
 WHERE t."originFinancialAccountId" IS NOT NULL AND (
  SELECT count(DISTINCT COALESCE(asset."kind"='CRYPTO',false)) FROM (
   SELECT t."bookingCurrency" AS code
   UNION SELECT upper(fee->>'assetCode') FROM jsonb_array_elements(t."fees"::jsonb) fee WHERE fee->>'assetCode' IS NOT NULL
  ) debited LEFT JOIN public."Asset" asset ON asset."code"=debited.code
 ) > 1;
 IF problem IS NOT NULL THEN RAISE EXCEPTION 'Transactions debit crypto and fiat from the same origin (split their fees first): %',problem; END IF;
END $$;

-- 4. Account classes: crypto-only accounts change type in place; accounts that also have fiat ledger use are split.
CREATE TEMP TABLE crypto_account_class ("accountId" text PRIMARY KEY, "class" text NOT NULL, "userId" text, "institutionId" text) ON COMMIT DROP;
INSERT INTO crypto_account_class
SELECT account."id",
 CASE WHEN EXISTS (
  SELECT 1 FROM account_ledger_usage ledger JOIN public."Asset" asset ON asset."code"=ledger."assetCode"
  WHERE ledger."accountId"=account."id" AND asset."kind"='FIAT'
 ) THEN 'MIXED' ELSE 'CRYPTO_ONLY' END,
 account."userId",account."institutionId"
FROM public."FinancialAccount" account WHERE account."id" IN (SELECT "accountId" FROM account_crypto_usage);

-- A merged checkpoint would overwrite the balance contributed by a sibling account.
DO $$ DECLARE problem text; BEGIN
 SELECT string_agg(DISTINCT grouped."userId"||'/'||COALESCE(grouped."institutionId",'-'),', ') INTO problem FROM (
  SELECT "userId","institutionId" FROM crypto_account_class WHERE "class"='MIXED'
  GROUP BY "userId","institutionId" HAVING count(*) > 1
 ) grouped WHERE EXISTS (
  SELECT 1 FROM crypto_account_class source
  JOIN public."BalanceAdjustment" adjustment ON adjustment."financialAccountId"=source."accountId"
  JOIN public."Asset" asset ON asset."code"=adjustment."assetCode" AND asset."kind"='CRYPTO'
  WHERE source."class"='MIXED' AND source."userId"=grouped."userId" AND source."institutionId" IS NOT DISTINCT FROM grouped."institutionId"
 );
 IF problem IS NOT NULL THEN RAISE EXCEPTION 'Several mixed accounts of one institution carry crypto balance adjustments, which cannot be merged safely (user/institution): %',problem; END IF;
END $$;

CREATE TEMP TABLE crypto_account_group ("userId" text, "institutionId" text, "accountId" text NOT NULL) ON COMMIT DROP;
INSERT INTO crypto_account_group
SELECT "userId","institutionId",cuid2() FROM crypto_account_class WHERE "class"='MIXED' GROUP BY "userId","institutionId";

INSERT INTO public."FinancialAccount" ("id","userId","name","type","isHidden","institutionId","countryCode")
SELECT target."accountId",target."userId",NULL,'CRYPTO',COALESCE(bool_and(account."isHidden"),false),target."institutionId",min(account."countryCode")
FROM crypto_account_group target
JOIN crypto_account_class source ON source."class"='MIXED' AND source."userId"=target."userId" AND source."institutionId" IS NOT DISTINCT FROM target."institutionId"
JOIN public."FinancialAccount" account ON account."id"=source."accountId"
GROUP BY target."accountId",target."userId",target."institutionId";

-- (source account, crypto asset) -> account that owns it from now on.
CREATE TEMP TABLE crypto_account_target ("sourceAccountId" text, "assetCode" text, "targetAccountId" text NOT NULL, "networkId" text NOT NULL, PRIMARY KEY ("sourceAccountId","assetCode")) ON COMMIT DROP;
INSERT INTO crypto_account_target
SELECT usage."accountId",usage."assetCode",COALESCE(target."accountId",usage."accountId"),native."networkId"
FROM account_crypto_usage usage
JOIN crypto_account_class source ON source."accountId"=usage."accountId"
JOIN crypto_asset_network native ON native."assetCode"=usage."assetCode"
LEFT JOIN crypto_account_group target ON source."class"='MIXED' AND target."userId"=source."userId" AND target."institutionId" IS NOT DISTINCT FROM source."institutionId";

-- 5. Move history and stamp the network of every crypto side and fee. A network depends only on the asset.
UPDATE public."BalanceAdjustment" adjustment SET "financialAccountId"=target."targetAccountId","networkId"=target."networkId"
FROM crypto_account_target target
WHERE target."sourceAccountId"=adjustment."financialAccountId" AND target."assetCode"=adjustment."assetCode";

UPDATE public."Transaction" t SET "originFinancialAccountId"=target."targetAccountId","originNetworkId"=target."networkId"
FROM crypto_account_target target
WHERE target."sourceAccountId"=t."originFinancialAccountId" AND target."assetCode"=t."bookingCurrency";

UPDATE public."Transaction" t SET "destinationFinancialAccountId"=target."targetAccountId","destinationNetworkId"=target."networkId"
FROM crypto_account_target target
WHERE target."sourceAccountId"=t."destinationFinancialAccountId" AND target."assetCode"=COALESCE(t."destinationCurrency",t."bookingCurrency");

UPDATE public."Transaction" t SET "fees"=(
 SELECT COALESCE(jsonb_agg(CASE WHEN native."networkId" IS NOT NULL THEN entry.fee || jsonb_build_object('networkId',native."networkId") ELSE entry.fee END ORDER BY entry.position),'[]'::jsonb)::json
 FROM jsonb_array_elements(t."fees"::jsonb) WITH ORDINALITY entry(fee,position)
 LEFT JOIN crypto_asset_network native ON native."assetCode"=COALESCE(upper(entry.fee->>'assetCode'),t."bookingCurrency")
)
WHERE t."originNetworkId" IS NOT NULL AND jsonb_array_length(t."fees"::jsonb) > 0;

-- 6. Accounts: crypto-only accounts change type; every crypto account is out of fiat defaults and yield.
UPDATE public."FinancialAccount" SET "type"='CRYPTO'
WHERE "id" IN (SELECT "accountId" FROM crypto_account_class WHERE "class"='CRYPTO_ONLY');

UPDATE public."FinancialAccount" SET "isPrimary"=false,"isDefaultForStatements"=false,"isDefaultCard"=false,
 "yieldReferenceType"=NULL,"yieldReferencePercentage"=NULL,"yieldFixedRate"=NULL,"yieldTaxIds"='{}',"yieldTaxRate"=NULL,
 "yieldPeriod"=NULL,"yieldTaxModes"=NULL,"yieldCurrency"=NULL,"historicalYieldSettings"=NULL,"legacyYieldCalendar"=NULL
WHERE "type"='CRYPTO';

-- 7. Holdings: crypto leaves the fiat table and is keyed by network.
INSERT INTO public."CryptoAccountHolding" ("financialAccountId","assetCode","networkId")
SELECT DISTINCT "targetAccountId","assetCode","networkId" FROM crypto_account_target;

DELETE FROM public."FinancialAccountAsset" holding USING public."Asset" asset
WHERE asset."code"=holding."assetCode" AND asset."kind"='CRYPTO';
DELETE FROM public."FinancialAccountAsset" holding USING public."FinancialAccount" account
WHERE account."id"=holding."financialAccountId" AND account."type"='CRYPTO';

-- 8. Institutions that restrict their account types start offering the new one.
UPDATE public."FinancialInstitution" institution SET "accountTypes"=array_append(institution."accountTypes",'CRYPTO'::varchar),"version"=institution."version"+1,"updatedAt"=now()
WHERE cardinality(institution."accountTypes") > 0 AND NOT 'CRYPTO' = ANY(institution."accountTypes")
AND EXISTS (SELECT 1 FROM public."FinancialAccount" account WHERE account."institutionId"=institution."id" AND account."type"='CRYPTO');

-- 9. Integrity: unique fiat checkpoints must still collide when the network is NULL.
DROP INDEX public."BalanceAdjustment_userId_account_network_date_key";
CREATE UNIQUE INDEX "BalanceAdjustment_userId_account_network_date_key"
 ON public."BalanceAdjustment" ("userId","financialAccountId","assetCode","networkId","date") NULLS NOT DISTINCT;

CREATE OR REPLACE FUNCTION public.zaimu_crypto_denomination_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE side text; account_id text; asset_code text; network_id text; account_type text; asset_kind text;
BEGIN
 FOR side IN SELECT unnest(CASE TG_TABLE_NAME
  WHEN 'Transaction' THEN ARRAY['origin','destination']
  ELSE ARRAY['holding'] END) LOOP
  IF TG_TABLE_NAME='Transaction' AND side='origin' THEN
   account_id:=NEW."originFinancialAccountId"; asset_code:=NEW."bookingCurrency"; network_id:=NEW."originNetworkId";
  ELSIF TG_TABLE_NAME='Transaction' THEN
   account_id:=NEW."destinationFinancialAccountId"; asset_code:=COALESCE(NEW."destinationCurrency",NEW."bookingCurrency"); network_id:=NEW."destinationNetworkId";
  ELSIF TG_TABLE_NAME='CryptoAccountHolding' THEN
   account_id:=NEW."financialAccountId"; asset_code:=NEW."assetCode"; network_id:=NEW."networkId";
  ELSIF TG_TABLE_NAME='BalanceAdjustment' THEN
   account_id:=NEW."financialAccountId"; asset_code:=NEW."assetCode"; network_id:=NEW."networkId";
  ELSE
   account_id:=NEW."financialAccountId"; asset_code:=NEW."assetCode"; network_id:=NULL;
  END IF;
  IF account_id IS NULL THEN
   IF network_id IS NOT NULL THEN RAISE EXCEPTION 'A network requires an account' USING ERRCODE='23514'; END IF;
   CONTINUE;
  END IF;
  SELECT "type"::text INTO account_type FROM public."FinancialAccount" WHERE "id"=account_id;
  SELECT "kind" INTO asset_kind FROM public."Asset" WHERE "code"=asset_code;
  IF account_type IS NULL THEN CONTINUE; END IF;
  IF account_type='CRYPTO' AND (asset_kind IS DISTINCT FROM 'CRYPTO' OR network_id IS NULL) THEN
   RAISE EXCEPTION 'Crypto accounts hold only crypto assets, each on a network' USING ERRCODE='23514';
  END IF;
  IF account_type<>'CRYPTO' AND (asset_kind IS NOT DISTINCT FROM 'CRYPTO' OR network_id IS NOT NULL) THEN
   RAISE EXCEPTION 'Only crypto accounts hold crypto assets and networks' USING ERRCODE='23514';
  END IF;
 END LOOP;
 RETURN NEW;
END $$;

CREATE TRIGGER "CryptoAccountHolding_denomination" BEFORE INSERT OR UPDATE ON public."CryptoAccountHolding" FOR EACH ROW EXECUTE FUNCTION public.zaimu_crypto_denomination_guard();
CREATE TRIGGER "FinancialAccountAsset_denomination" BEFORE INSERT OR UPDATE ON public."FinancialAccountAsset" FOR EACH ROW EXECUTE FUNCTION public.zaimu_crypto_denomination_guard();
CREATE TRIGGER "BalanceAdjustment_denomination" BEFORE INSERT OR UPDATE ON public."BalanceAdjustment" FOR EACH ROW EXECUTE FUNCTION public.zaimu_crypto_denomination_guard();
CREATE TRIGGER "Transaction_denomination" BEFORE INSERT OR UPDATE ON public."Transaction" FOR EACH ROW EXECUTE FUNCTION public.zaimu_crypto_denomination_guard();

CREATE OR REPLACE FUNCTION public.zaimu_crypto_account_type_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD."type"='CRYPTO') IS DISTINCT FROM (NEW."type"='CRYPTO') THEN
  RAISE EXCEPTION 'An account cannot enter or leave the crypto type' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "FinancialAccount_crypto_type" BEFORE UPDATE OF "type" ON public."FinancialAccount" FOR EACH ROW EXECUTE FUNCTION public.zaimu_crypto_account_type_guard();

-- 10. Self-check before committing: no crypto on fiat accounts, no fiat or networkless crypto on crypto accounts.
DO $$ DECLARE problem text; BEGIN
 SELECT string_agg(DISTINCT account."id",', ') INTO problem FROM public."FinancialAccount" account
 WHERE account."type"='CRYPTO' AND (
  EXISTS (SELECT 1 FROM public."FinancialAccountAsset" holding WHERE holding."financialAccountId"=account."id")
  OR EXISTS (SELECT 1 FROM public."BalanceAdjustment" adjustment WHERE adjustment."financialAccountId"=account."id" AND adjustment."networkId" IS NULL)
  OR EXISTS (SELECT 1 FROM public."Transaction" t WHERE t."originFinancialAccountId"=account."id" AND t."originNetworkId" IS NULL)
  OR EXISTS (SELECT 1 FROM public."Transaction" t WHERE t."destinationFinancialAccountId"=account."id" AND t."destinationNetworkId" IS NULL)
 );
 IF problem IS NOT NULL THEN RAISE EXCEPTION 'Crypto accounts with fiat or networkless rows after cutover: %',problem; END IF;
 SELECT string_agg(DISTINCT account."id",', ') INTO problem FROM public."FinancialAccount" account
 JOIN public."CryptoAccountHolding" holding ON holding."financialAccountId"=account."id" WHERE account."type"<>'CRYPTO';
 IF problem IS NOT NULL THEN RAISE EXCEPTION 'Crypto holdings on fiat accounts after cutover: %',problem; END IF;
 SELECT string_agg(DISTINCT t."id",', ') INTO problem FROM public."Transaction" t
 WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(t."fees"::jsonb) fee JOIN public."Asset" asset ON asset."code"=COALESCE(upper(fee->>'assetCode'),t."bookingCurrency") AND asset."kind"='CRYPTO' WHERE fee->>'networkId' IS NULL);
 IF problem IS NOT NULL THEN RAISE EXCEPTION 'Crypto fees without a network after cutover: %',problem; END IF;
END $$;
