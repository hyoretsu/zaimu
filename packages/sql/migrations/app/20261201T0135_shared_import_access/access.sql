-- Import rows have no card/account column of their own: resolve their access through the import they belong to.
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
