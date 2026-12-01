-- Current data-sharing SQL (sharing.sql plus the text-tags changes) for fixtures that build the schema from the contract.
-- Data sharing between Zaimu users: rule constraints, scope resolution and the shared write barrier.
-- Every function only considers ACCEPTED shares; rules are evaluated dynamically on each call.

ALTER TABLE public."DataShare" DROP CONSTRAINT IF EXISTS "DataShare_status_check", ADD CONSTRAINT "DataShare_status_check" CHECK ("status" IN ('PENDING','ACCEPTED','DECLINED','REVOKED'));
ALTER TABLE public."DataShare" DROP CONSTRAINT IF EXISTS "DataShare_distinct_users_check", ADD CONSTRAINT "DataShare_distinct_users_check" CHECK ("ownerId"<>"recipientId");
CREATE UNIQUE INDEX IF NOT EXISTS "DataShare_active_pair_key" ON public."DataShare" ("ownerId","recipientId") WHERE "status" IN ('PENDING','ACCEPTED');
ALTER TABLE public."DataShareRule" DROP CONSTRAINT IF EXISTS "DataShareRule_permission_check", ADD CONSTRAINT "DataShareRule_permission_check" CHECK ("permission" IN ('VIEW','EDIT'));
ALTER TABLE public."DataShareRule" DROP CONSTRAINT IF EXISTS "DataShareRule_scope_check", ADD CONSTRAINT "DataShareRule_scope_check" CHECK (
 ("scope"='ALL' AND "resourceType" IS NULL AND "institutionId" IS NULL AND "entityType" IS NULL AND "entityId" IS NULL AND "tag" IS NULL)
 OR ("scope"='RESOURCE_TYPE' AND "resourceType" IN ('CHECKING_ACCOUNTS','SAVINGS','INVESTMENTS','CREDIT_CARDS','REWARDS','LOANS','BUDGETS','RECURRING') AND "institutionId" IS NULL AND "entityType" IS NULL AND "entityId" IS NULL AND "tag" IS NULL)
 OR ("scope"='INSTITUTION' AND "institutionId" IS NOT NULL AND "resourceType" IS NULL AND "entityType" IS NULL AND "entityId" IS NULL AND "tag" IS NULL)
 OR ("scope"='ENTITY' AND "entityType" IN ('FINANCIAL_ACCOUNT','LOAN','BUDGET','RECURRENCE') AND "entityId" IS NOT NULL AND "resourceType" IS NULL AND "institutionId" IS NULL AND "tag" IS NULL)
 OR ("scope"='TAG' AND "tag" IS NOT NULL AND "resourceType" IS NULL AND "institutionId" IS NULL AND "entityType" IS NULL AND "entityId" IS NULL)
);

CREATE OR REPLACE FUNCTION public.zaimu_share_grants(viewer text)
RETURNS TABLE("ownerId" text, "scope" text, "resourceType" text, "institutionId" text, "entityType" text, "entityId" text, "tag" text, "canEdit" boolean)
LANGUAGE sql STABLE AS $function$
 SELECT share."ownerId", rule."scope", rule."resourceType", rule."institutionId", rule."entityType", rule."entityId", rule."tag", rule."permission"='EDIT'
 FROM public."DataShare" share JOIN public."DataShareRule" rule ON rule."shareId"=share."id"
 WHERE share."recipientId"=viewer AND share."status"='ACCEPTED'
$function$;

-- Tags shared directly (TAG rules, including descendants) or through an ALL rule.
CREATE OR REPLACE FUNCTION public.zaimu_shared_tags(viewer text)
RETURNS TABLE("ownerId" text, "tag" text, "canEdit" boolean)
LANGUAGE sql STABLE AS $function$
 WITH grants AS (SELECT * FROM public.zaimu_share_grants(viewer))
 SELECT shared."ownerId", shared."tag", bool_or(shared."canEdit") FROM (
  SELECT grants."ownerId"::text AS "ownerId", grants."tag"::text AS "tag", grants."canEdit" FROM grants WHERE grants."scope"='TAG'
  UNION ALL
  SELECT DISTINCT assignment."userId"::text, assignment."tag"::text, grants."canEdit"
  FROM grants JOIN public."TagAssignment" assignment ON assignment."userId"=grants."ownerId" WHERE grants."scope"='ALL'
 ) shared GROUP BY 1, 2
$function$;

-- Root-entity rule matching works on row images so it also authorizes inserts of new entities.
CREATE OR REPLACE FUNCTION public.zaimu_account_grant(viewer text, account jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $function$
 SELECT bool_or(grants."canEdit") FROM public.zaimu_share_grants(viewer) grants
 WHERE grants."ownerId"=account->>'userId' AND (
  grants."scope"='ALL'
  OR (grants."scope"='RESOURCE_TYPE' AND (
   (grants."resourceType"='CHECKING_ACCOUNTS' AND account->>'type' IN ('CHECKING','CASH'))
   OR (grants."resourceType"='SAVINGS' AND account->>'type'='SAVINGS')
   OR (grants."resourceType"='INVESTMENTS' AND account->>'type'='INVESTMENT')
   OR (grants."resourceType"='CREDIT_CARDS' AND account->>'type'='CREDIT_CARD')
   OR (grants."resourceType"='REWARDS' AND account->>'type'='REWARDS')))
  OR (grants."scope"='INSTITUTION' AND account->>'type'<>'REWARDS' AND grants."institutionId"=account->>'institutionId')
  OR (grants."scope"='ENTITY' AND grants."entityType"='FINANCIAL_ACCOUNT' AND grants."entityId"=account->>'id'))
$function$;

CREATE OR REPLACE FUNCTION public.zaimu_loan_grant(viewer text, loan jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $function$
 SELECT bool_or(grants."canEdit") FROM public.zaimu_share_grants(viewer) grants
 WHERE grants."ownerId"=loan->>'userId' AND (
  grants."scope"='ALL'
  OR (grants."scope"='RESOURCE_TYPE' AND grants."resourceType"='LOANS')
  OR (grants."scope"='ENTITY' AND grants."entityType"='LOAN' AND grants."entityId"=loan->>'id'))
$function$;

CREATE OR REPLACE FUNCTION public.zaimu_budget_grant(viewer text, budget jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $function$
 SELECT bool_or(matched."canEdit") FROM (
  SELECT grants."canEdit" FROM public.zaimu_share_grants(viewer) grants
  WHERE grants."ownerId"=budget->>'userId' AND (
   grants."scope"='ALL'
   OR (grants."scope"='RESOURCE_TYPE' AND grants."resourceType"='BUDGETS')
   OR (grants."scope"='ENTITY' AND grants."entityType"='BUDGET' AND grants."entityId" IN (budget->>'id', budget->>'parentBudgetId')))
  UNION ALL
  SELECT tags."canEdit" FROM public.zaimu_shared_tags(viewer) tags WHERE tags."ownerId"=budget->>'userId' AND tags."tag"=budget->>'tag'
 ) matched
$function$;

-- Accounts linked to a recurrence or recurrences tagged with a shared tag also expose it.
CREATE OR REPLACE FUNCTION public.zaimu_recurrence_grant(viewer text, recurrence jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $function$
 SELECT bool_or(matched."canEdit") FROM (
  SELECT grants."canEdit" FROM public.zaimu_share_grants(viewer) grants
  WHERE grants."ownerId"=recurrence->>'userId' AND (
   grants."scope"='ALL'
   OR (grants."scope"='RESOURCE_TYPE' AND grants."resourceType"='RECURRING')
   OR (grants."scope"='ENTITY' AND grants."entityType"='RECURRENCE' AND grants."entityId"=recurrence->>'id'))
  UNION ALL
  SELECT public.zaimu_account_grant(viewer, to_jsonb(account)) FROM public."FinancialAccount" account
  WHERE account."id" IN (recurrence->>'originFinancialAccountId', recurrence->>'destinationFinancialAccountId')
   OR account."id"=(SELECT card."financialAccountId" FROM public."CreditCard" card WHERE card."id"=recurrence->>'creditCardId')
  UNION ALL
  SELECT tags."canEdit" FROM public."TagAssignment" assignment JOIN public.zaimu_shared_tags(viewer) tags ON tags."ownerId"=assignment."userId" AND tags."tag"=assignment."tag"
  WHERE assignment."entityType" IN ('RECURRING_PAYMENT','RECURRENCE','SUBSCRIPTION','SALARY') AND assignment."entityId"=recurrence->>'id'
 ) matched
$function$;

-- Visible root entities, for reads. canEdit mirrors the strongest matching rule.
CREATE OR REPLACE FUNCTION public.zaimu_shared_accounts(viewer text)
RETURNS TABLE("ownerId" text, "accountId" text, "canEdit" boolean)
LANGUAGE sql STABLE AS $function$
 WITH direct AS (
  SELECT account."userId"::text AS "ownerId", account."id"::text AS "accountId", public.zaimu_account_grant(viewer, to_jsonb(account)) AS "canEdit"
  FROM public."FinancialAccount" account WHERE account."userId" IN (SELECT DISTINCT grants."ownerId" FROM public.zaimu_share_grants(viewer) grants)
 ), visible AS (SELECT * FROM direct WHERE "canEdit" IS NOT NULL),
 linked AS (
  SELECT visible."ownerId", card."cashbackAccountId"::text AS "accountId", visible."canEdit"
  FROM visible JOIN public."CreditCard" card ON card."financialAccountId"=visible."accountId" WHERE card."cashbackAccountId" IS NOT NULL
 )
 SELECT "ownerId", "accountId", bool_or("canEdit") FROM (SELECT * FROM visible UNION ALL SELECT * FROM linked) rows GROUP BY 1, 2
$function$;

CREATE OR REPLACE FUNCTION public.zaimu_shared_loans(viewer text)
RETURNS TABLE("ownerId" text, "loanId" text, "canEdit" boolean)
LANGUAGE sql STABLE AS $function$
 SELECT * FROM (
  SELECT loan."userId"::text, loan."id"::text, public.zaimu_loan_grant(viewer, to_jsonb(loan)) AS "canEdit"
  FROM public."Loan" loan WHERE loan."userId" IN (SELECT DISTINCT grants."ownerId" FROM public.zaimu_share_grants(viewer) grants)
 ) rows WHERE "canEdit" IS NOT NULL
$function$;

CREATE OR REPLACE FUNCTION public.zaimu_shared_budgets(viewer text)
RETURNS TABLE("ownerId" text, "budgetId" text, "canEdit" boolean)
LANGUAGE sql STABLE AS $function$
 SELECT * FROM (
  SELECT budget."userId"::text, budget."id"::text, public.zaimu_budget_grant(viewer, to_jsonb(budget)) AS "canEdit"
  FROM public."MonthlyBudget" budget WHERE budget."userId" IN (SELECT DISTINCT grants."ownerId" FROM public.zaimu_share_grants(viewer) grants)
 ) rows WHERE "canEdit" IS NOT NULL
$function$;

CREATE OR REPLACE FUNCTION public.zaimu_shared_recurrences(viewer text)
RETURNS TABLE("ownerId" text, "recurrenceId" text, "canEdit" boolean)
LANGUAGE sql STABLE AS $function$
 SELECT * FROM (
  SELECT recurrence."userId"::text, recurrence."id"::text, public.zaimu_recurrence_grant(viewer, to_jsonb(recurrence)) AS "canEdit"
  FROM public."Recurrence" recurrence WHERE recurrence."userId" IN (SELECT DISTINCT grants."ownerId" FROM public.zaimu_share_grants(viewer) grants)
 ) rows WHERE "canEdit" IS NOT NULL
$function$;

-- Access level of any owned row for a viewer: NULL (none), false (view) or true (edit).
CREATE OR REPLACE FUNCTION public.zaimu_shared_access(viewer text, entity text, record jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $function$
DECLARE parent_table text; parent_id text; parent_record jsonb; owner_id text; result boolean; candidate boolean;
BEGIN
 IF record IS NULL OR viewer IS NULL THEN RETURN NULL; END IF;
 owner_id:=public.zaimu_record_owner(entity,record);
 IF owner_id IS NULL OR owner_id=viewer THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public."DataShare" share WHERE share."ownerId"=owner_id AND share."recipientId"=viewer AND share."status"='ACCEPTED') THEN RETURN NULL; END IF;
 IF entity='FinancialAccount' THEN
  SELECT accounts."canEdit" INTO result FROM public.zaimu_shared_accounts(viewer) accounts WHERE accounts."accountId"=record->>'id';
  RETURN COALESCE(result, public.zaimu_account_grant(viewer, record));
 ELSIF entity='Loan' THEN RETURN public.zaimu_loan_grant(viewer, record);
 ELSIF entity='MonthlyBudget' THEN RETURN public.zaimu_budget_grant(viewer, record);
 ELSIF entity='Recurrence' THEN RETURN public.zaimu_recurrence_grant(viewer, record);
  ELSIF entity='TagAssignment' THEN
  parent_table:=CASE record->>'entityType' WHEN 'TRANSACTION' THEN 'Transaction' WHEN 'CREDIT_PURCHASE' THEN 'CreditPurchaseRecord' WHEN 'RECURRING_PAYMENT' THEN 'Recurrence' WHEN 'RECURRENCE' THEN 'Recurrence' WHEN 'SUBSCRIPTION' THEN 'Recurrence' WHEN 'SALARY' THEN 'Recurrence' WHEN 'CREDIT_CARD_IMPORT_ITEM' THEN 'CreditCardImportItem' END;
  IF parent_table IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT to_jsonb(row) FROM public.%I row WHERE "id"=$1',parent_table) INTO parent_record USING record->>'entityId';
  RETURN public.zaimu_shared_access(viewer,parent_table,parent_record);
 ELSIF entity IN ('Transaction','CreditPurchaseRecord') THEN
  FOR parent_table, parent_id IN SELECT * FROM (VALUES
   ('FinancialAccount', record->>'originFinancialAccountId'),
   ('FinancialAccount', record->>'destinationFinancialAccountId'),
   ('CreditCard', COALESCE(record->>'paymentCreditCardId', record->>'creditCardId')),
   ('Recurrence', record->>'recurrenceId')) refs(t, id) WHERE id IS NOT NULL LOOP
   EXECUTE format('SELECT to_jsonb(row) FROM public.%I row WHERE "id"=$1',parent_table) INTO parent_record USING parent_id;
   candidate:=public.zaimu_shared_access(viewer,parent_table,parent_record);
   IF candidate IS NOT NULL THEN result:=COALESCE(result,false) OR candidate; END IF;
  END LOOP;
  SELECT bool_or(tags."canEdit") INTO candidate FROM public."TagAssignment" assignment JOIN public.zaimu_shared_tags(viewer) tags ON tags."ownerId"=assignment."userId" AND tags."tag"=assignment."tag"
  WHERE assignment."entityType"=CASE WHEN entity='Transaction' THEN 'TRANSACTION' ELSE 'CREDIT_PURCHASE' END AND assignment."entityId"=record->>'id';
  IF candidate IS NOT NULL THEN result:=COALESCE(result,false) OR candidate; END IF;
  RETURN result;
 END IF;
 IF record->>'loanId' IS NOT NULL THEN parent_table:='Loan'; parent_id:=record->>'loanId';
 ELSIF entity='CreditEntryReference' THEN
  IF record->>'purchaseId' IS NOT NULL THEN parent_table:='CreditPurchaseRecord'; parent_id:=record->>'purchaseId';
  ELSIF record->>'installmentId' IS NOT NULL THEN parent_table:='CreditInstallmentRecord'; parent_id:=record->>'installmentId';
  ELSIF record->>'refundId' IS NOT NULL THEN parent_table:='CreditRefundRecord'; parent_id:=record->>'refundId';
  ELSIF record->>'chargeId' IS NOT NULL THEN parent_table:='CreditStatementCharge'; parent_id:=record->>'chargeId';
  END IF;
 ELSIF entity='RecurrenceOccurrence' THEN parent_table:='Recurrence'; parent_id:=record->>'recurrenceId';
 ELSIF record ? 'financialAccountId' THEN parent_table:='FinancialAccount'; parent_id:=record->>'financialAccountId';
 ELSIF record ? 'creditCardId' THEN parent_table:='CreditCard'; parent_id:=record->>'creditCardId';
 ELSIF record ? 'purchaseId' THEN parent_table:='CreditPurchaseRecord'; parent_id:=record->>'purchaseId';
 ELSIF record ? 'creditPurchaseId' THEN parent_table:='CreditEntryReference'; parent_id:=record->>'creditPurchaseId';
 ELSIF record ? 'transactionId' THEN parent_table:='Transaction'; parent_id:=record->>'transactionId';
 ELSIF record ? 'recurrenceId' THEN parent_table:='Recurrence'; parent_id:=record->>'recurrenceId';
 ELSIF record ? 'statementId' THEN parent_table:='CreditCardStatement'; parent_id:=record->>'statementId';
 ELSIF record ? 'creditCardImportId' THEN parent_table:='CreditCardImport'; parent_id:=record->>'creditCardImportId';
 ELSIF record ? 'transactionImportId' THEN parent_table:='TransactionImport'; parent_id:=record->>'transactionImportId';
 END IF;
 IF parent_id IS NULL THEN RETURN NULL; END IF;
 EXECUTE format('SELECT to_jsonb(row) FROM public.%I row WHERE "id"=$1',parent_table) INTO parent_record USING parent_id;
 IF parent_record IS NULL AND parent_table='CreditEntryReference' THEN
  SELECT to_jsonb(purchase) INTO parent_record FROM public."CreditPurchaseRecord" purchase WHERE purchase."id"=parent_id;
  parent_table:='CreditPurchaseRecord';
 END IF;
 RETURN public.zaimu_shared_access(viewer,parent_table,parent_record);
END $function$;

-- Editors may create, change and remove owned rows only inside an EDIT rule, before and after the change.
CREATE OR REPLACE FUNCTION public.zaimu_shared_write_allowed(viewer text, entity text, record jsonb, old_record jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $function$
 SELECT COALESCE(public.zaimu_shared_access(viewer, entity, record), false)
  AND (old_record IS NULL OR COALESCE(public.zaimu_shared_access(viewer, entity, old_record), false))
$function$;

CREATE OR REPLACE FUNCTION public.zaimu_ownership_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE record jsonb; old_record jsonb; owner_id text; previous_owner text; caller text; reference_owner text; key text; referenced_table text;
BEGIN
 record:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 old_record:=CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;
 owner_id:=public.zaimu_record_owner(TG_TABLE_NAME,record);
 previous_owner:=public.zaimu_record_owner(TG_TABLE_NAME,old_record);
 IF owner_id IS NOT NULL THEN PERFORM pg_advisory_xact_lock_shared(hashtextextended('account-owner:'||owner_id,0)); END IF;
 IF current_setting('zaimu.account_transfer',true)='on' THEN
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
 END IF;
 caller:=nullif(current_setting('zaimu.request_user',true),'');
 IF caller IS NOT NULL AND owner_id IS NOT NULL AND owner_id<>caller AND TG_TABLE_NAME NOT IN ('DebtTransactionLink','DebtPurchaseLink','DebtSplitParticipant') AND NOT EXISTS(SELECT 1 FROM public."user" actor WHERE actor."id"=caller AND actor."role"='ADMIN') AND NOT public.zaimu_shared_write_allowed(caller,TG_TABLE_NAME,record,CASE WHEN TG_OP='UPDATE' THEN old_record END) THEN RAISE EXCEPTION 'Financial ownership changed' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND previous_owner IS DISTINCT FROM owner_id THEN RAISE EXCEPTION 'Ownership requires account transfer' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME='FinancialAccount' AND TG_OP<>'DELETE' AND record->'transferredProfileContext' IS DISTINCT FROM COALESCE(old_record->'transferredProfileContext','null'::jsonb) THEN
  RAISE EXCEPTION 'Transferred financial context is protected' USING ERRCODE='42501';
 END IF;
 IF TG_TABLE_NAME='TagAssignment' AND TG_OP<>'DELETE' THEN
  referenced_table:=CASE record->>'entityType' WHEN 'TRANSACTION' THEN 'Transaction' WHEN 'CREDIT_PURCHASE' THEN 'CreditPurchaseRecord' WHEN 'RECURRING_PAYMENT' THEN 'Recurrence' END;
  IF referenced_table IS NOT NULL THEN
   EXECUTE format('SELECT public.zaimu_record_owner($1,to_jsonb(row)) FROM public.%I row WHERE "id"=$2',referenced_table) INTO reference_owner USING referenced_table,record->>'entityId';
   IF reference_owner IS NULL AND record->>'entityType'='CREDIT_PURCHASE' THEN SELECT public.zaimu_record_owner('CreditEntryReference',to_jsonb(entry)) INTO reference_owner FROM public."CreditEntryReference" entry WHERE entry."id"=record->>'entityId'; END IF;
   IF reference_owner IS NOT NULL AND owner_id IS NOT NULL AND reference_owner<>owner_id THEN RAISE EXCEPTION 'Cross-owner tag reference' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
 IF TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM public."DetachedFinancialRecord" WHERE "entityType"=TG_TABLE_NAME AND "entityId"=record->>'id') THEN
  RAISE EXCEPTION 'Separated financial history is protected' USING ERRCODE='42501';
 END IF;
 IF TG_OP<>'DELETE' THEN
  FOREACH key IN ARRAY ARRAY['originFinancialAccountId','destinationFinancialAccountId','financialAccountId','paymentAccountId','cashbackAccountId','creditCardId','paymentCreditCardId','recurrenceId','categoryId','outgoingFinancialAccountId','incomingFinancialAccountId','firstTransactionId','secondTransactionId','reconciledImportItemId','reconciledCreditPurchaseId','reconciledTransactionId','transactionId','creditPurchaseId','purchaseId','statementId'] LOOP
   IF record->>key IS NULL THEN CONTINUE; END IF;
   referenced_table:=CASE WHEN key IN ('creditCardId','paymentCreditCardId') THEN 'CreditCard' WHEN key='recurrenceId' THEN 'Recurrence' WHEN key='categoryId' THEN 'Category' WHEN key IN ('firstTransactionId','secondTransactionId','reconciledTransactionId','transactionId') THEN 'Transaction' WHEN key='reconciledImportItemId' THEN 'TransactionImportItem' WHEN key IN ('reconciledCreditPurchaseId','creditPurchaseId') THEN 'CreditEntryReference' WHEN key='purchaseId' THEN 'CreditPurchaseRecord' WHEN key='statementId' THEN 'CreditCardStatement' ELSE 'FinancialAccount' END;
   EXECUTE format('SELECT public.zaimu_record_owner($1,to_jsonb(row)) FROM public.%I row WHERE "id"=$2',referenced_table) INTO reference_owner USING referenced_table,record->>key;
   IF reference_owner IS NOT NULL AND owner_id IS NOT NULL AND reference_owner<>owner_id AND TG_TABLE_NAME NOT IN ('DebtTransactionLink','DebtPurchaseLink') THEN RAISE EXCEPTION 'Cross-owner financial reference' USING ERRCODE='42501'; END IF;
  END LOOP;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $function$;

-- Loan and MonthlyBudget were never guarded: without the trigger, only application code decided who may write them,
-- and a VIEW recipient could create rows for the owner. Fixtures that lack zaimu_record_owner skip this step.
DO $$ DECLARE entity text; BEGIN
 IF to_regprocedure('public.zaimu_record_owner(text,jsonb)') IS NULL THEN RETURN; END IF;
 FOREACH entity IN ARRAY ARRAY['Loan','MonthlyBudget'] LOOP
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='zaimu_ownership_guard' AND tgrelid=format('public.%I',entity)::regclass) THEN
   EXECUTE format('CREATE TRIGGER zaimu_ownership_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.zaimu_ownership_guard()',entity);
  END IF;
 END LOOP;
END $$;
