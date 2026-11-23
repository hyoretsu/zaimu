-- Tags are plain text: sharing rules, budgets and assignments match an owner's tag by its exact text.
ALTER TABLE public."DataShareRule" DROP CONSTRAINT IF EXISTS "DataShareRule_scope_check", ADD CONSTRAINT "DataShareRule_scope_check" CHECK (
 ("scope"='ALL' AND "resourceType" IS NULL AND "institutionId" IS NULL AND "entityType" IS NULL AND "entityId" IS NULL AND "tag" IS NULL)
 OR ("scope"='RESOURCE_TYPE' AND "resourceType" IN ('CHECKING_ACCOUNTS','SAVINGS','INVESTMENTS','CREDIT_CARDS','REWARDS','LOANS','BUDGETS','RECURRING') AND "institutionId" IS NULL AND "entityType" IS NULL AND "entityId" IS NULL AND "tag" IS NULL)
 OR ("scope"='INSTITUTION' AND "institutionId" IS NOT NULL AND "resourceType" IS NULL AND "entityType" IS NULL AND "entityId" IS NULL AND "tag" IS NULL)
 OR ("scope"='ENTITY' AND "entityType" IN ('FINANCIAL_ACCOUNT','LOAN','BUDGET','RECURRENCE') AND "entityId" IS NOT NULL AND "resourceType" IS NULL AND "institutionId" IS NULL AND "tag" IS NULL)
 OR ("scope"='TAG' AND "tag" IS NOT NULL AND "resourceType" IS NULL AND "institutionId" IS NULL AND "entityType" IS NULL AND "entityId" IS NULL)
);
ALTER TABLE public."MonthlyBudget" DROP CONSTRAINT IF EXISTS "MonthlyBudget_values_check", ADD CONSTRAINT "MonthlyBudget_values_check" CHECK ((((((source)::text = 'UNCATEGORIZED'::text) AND (amount >= (0)::numeric)) OR (((source)::text <> 'UNCATEGORIZED'::text) AND (amount > (0)::numeric))) AND ((currency)::text ~ '^[A-Z]{3}$'::text) AND ((source)::text = ANY ((ARRAY['TAG'::character varying, 'STATEMENTS'::character varying, 'CUSTOM'::character varying, 'RESERVE'::character varying, 'UNCATEGORIZED'::character varying])::text[])) AND (((source)::text = 'TAG'::text) = ("tag" IS NOT NULL)) AND (("startMonth")::text ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text) AND (("endMonth" IS NULL) OR ((("endMonth")::text ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text) AND (("endMonth")::text >= ("startMonth")::text)))));

DROP FUNCTION IF EXISTS public.zaimu_shared_tags(text);
DROP FUNCTION IF EXISTS public.zaimu_share_grants(text);
CREATE OR REPLACE FUNCTION public.zaimu_share_grants(viewer text)
RETURNS TABLE("ownerId" text, "scope" text, "resourceType" text, "institutionId" text, "entityType" text, "entityId" text, "tag" text, "canEdit" boolean)
LANGUAGE sql STABLE AS $function$
 SELECT share."ownerId", rule."scope", rule."resourceType", rule."institutionId", rule."entityType", rule."entityId", rule."tag", rule."permission"='EDIT'
 FROM public."DataShare" share JOIN public."DataShareRule" rule ON rule."shareId"=share."id"
 WHERE share."recipientId"=viewer AND share."status"='ACCEPTED'
$function$;

-- Tags shared directly (TAG rules) or through an ALL rule: (owner, tag text) pairs.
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
  parent_table:=CASE record->>'entityType' WHEN 'TRANSACTION' THEN 'Transaction' WHEN 'CREDIT_PURCHASE' THEN 'CreditPurchaseRecord' WHEN 'RECURRING_PAYMENT' THEN 'Recurrence' WHEN 'RECURRENCE' THEN 'Recurrence' WHEN 'SUBSCRIPTION' THEN 'Recurrence' WHEN 'SALARY' THEN 'Recurrence' END;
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
