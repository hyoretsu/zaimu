CREATE OR REPLACE FUNCTION public.zaimu_record_owner(entity text, record jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE parent_table text; parent_id text; parent_record jsonb;
BEGIN
 IF record IS NULL THEN RETURN NULL; END IF;
 IF record ? 'userId' THEN RETURN record->>'userId'; END IF;
 IF entity='CreditEntryReference' THEN
  IF record->>'purchaseId' IS NOT NULL THEN parent_table:='CreditPurchaseRecord'; parent_id:=record->>'purchaseId';
  ELSIF record->>'installmentId' IS NOT NULL THEN parent_table:='CreditInstallmentRecord'; parent_id:=record->>'installmentId';
  ELSIF record->>'refundId' IS NOT NULL THEN parent_table:='CreditRefundRecord'; parent_id:=record->>'refundId';
  ELSIF record->>'chargeId' IS NOT NULL THEN parent_table:='CreditStatementCharge'; parent_id:=record->>'chargeId';
  ELSE parent_table:='CreditRefundReview'; parent_id:=record->>'id'; END IF;
 ELSIF entity='RecurrenceOccurrence' THEN parent_table:='Recurrence'; parent_id:=record->>'recurrenceId';
 ELSIF entity='BankSyncIdentity' THEN parent_table:='BankSyncRecord'; parent_id:=record->>'recordId';
 ELSIF entity='UserInstitutionProfileChange' THEN parent_table:='UserFinancialInstitution'; parent_id:=record->>'linkId';
 ELSIF entity='TagAssignment' THEN parent_table:='Category'; parent_id:=record->>'categoryId';
 ELSIF entity='DebtSplitParticipant' THEN parent_table:='DebtSplit'; parent_id:=record->>'debtSplitId';
 ELSIF entity='LoanPayment' THEN parent_table:='Loan'; parent_id:=record->>'loanId';
 ELSIF entity='BankSyncBinding' THEN parent_table:='BankSyncConnection'; parent_id:=record->>'connectionId';
 ELSIF record ? 'financialAccountId' THEN parent_table:='FinancialAccount'; parent_id:=record->>'financialAccountId';
 ELSIF record ? 'creditCardId' THEN parent_table:='CreditCard'; parent_id:=record->>'creditCardId';
 ELSIF record ? 'purchaseId' THEN parent_table:='CreditPurchaseRecord'; parent_id:=record->>'purchaseId';
 ELSIF record ? 'creditPurchaseId' THEN parent_table:='CreditEntryReference'; parent_id:=record->>'creditPurchaseId';
 ELSIF record ? 'transactionId' THEN parent_table:='Transaction'; parent_id:=record->>'transactionId';
 ELSIF record ? 'transactionImportId' THEN parent_table:='TransactionImport'; parent_id:=record->>'transactionImportId';
 ELSIF record ? 'creditCardImportId' THEN parent_table:='CreditCardImport'; parent_id:=record->>'creditCardImportId';
 ELSIF record ? 'recurrenceId' THEN parent_table:='Recurrence'; parent_id:=record->>'recurrenceId';
 ELSIF record ? 'statementId' THEN parent_table:='CreditCardStatement'; parent_id:=record->>'statementId';
 END IF;
 IF parent_id IS NULL THEN RETURN NULL; END IF;
 EXECUTE format('SELECT to_jsonb(row) FROM public.%I row WHERE "id"=$1',parent_table) INTO parent_record USING parent_id;
 RETURN public.zaimu_record_owner(parent_table,parent_record);
END $function$
;
