UPDATE public."CreditPurchaseRecord"
SET "fees" = json_build_array(json_build_object('amount', "feeAmount", 'name', COALESCE(NULLIF("feeDescription", ''), 'Taxa'), 'type', 'FIXED'))
WHERE COALESCE("feeAmount", 0) > 0
  AND NOT (jsonb_typeof("fees"::jsonb) = 'array' AND jsonb_array_length("fees"::jsonb) > 0);

-- Fire the deferred constraint triggers this UPDATE queued; Postgres refuses ALTER TABLE while any are pending.
SET CONSTRAINTS ALL IMMEDIATE;
