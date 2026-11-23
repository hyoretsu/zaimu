-- A credit purchase holds one debt rule per user. The rule belongs to its creator, who may be an editor of the card
-- owner (or the owner writing for another user while the purchase total changes), so it may reference the purchase
-- of another owner like DebtPurchaseLink does.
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
 IF caller IS NOT NULL AND owner_id IS NOT NULL AND owner_id<>caller AND TG_TABLE_NAME NOT IN ('DebtTransactionLink','DebtPurchaseLink','DebtSplitParticipant') AND NOT (TG_TABLE_NAME='DebtSplit' AND record->>'creditPurchaseId' IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM public."user" actor WHERE actor."id"=caller AND actor."role"='ADMIN') AND NOT public.zaimu_shared_write_allowed(caller,TG_TABLE_NAME,record,CASE WHEN TG_OP='UPDATE' THEN old_record END) THEN RAISE EXCEPTION 'Financial ownership changed' USING ERRCODE='42501'; END IF;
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
   IF reference_owner IS NOT NULL AND owner_id IS NOT NULL AND reference_owner<>owner_id AND TG_TABLE_NAME NOT IN ('DebtTransactionLink','DebtPurchaseLink') AND NOT (TG_TABLE_NAME='DebtSplit' AND key='creditPurchaseId') THEN RAISE EXCEPTION 'Cross-owner financial reference' USING ERRCODE='42501'; END IF;
  END LOOP;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $function$;
