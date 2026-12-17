#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/59a63934d03fb739c91d14552ad82a00119d3a2516da2baa7a701b7ccb841631/contract';
import startContract from '../../snapshots/59a63934d03fb739c91d14552ad82a00119d3a2516da2baa7a701b7ccb841631/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e8789812b3bda23469cde81fc51d23e54f052d4ed0e4b6b5e5776bffba91a5fb/contract';
import endContract from '../../snapshots/e8789812b3bda23469cde81fc51d23e54f052d4ed0e4b6b5e5776bffba91a5fb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

const file = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      // Rows from before `fees` existed hold their one fee only in the columns that are dropped below.
      rawSql({
        id: 'creditPurchase.feesFromLegacyColumns',
        label: 'Move the legacy purchase fee into fees',
        operationClass: 'data', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Backfill CreditPurchaseRecord.fees from feeAmount/feeDescription', sql: file('./backfill-fees.sql') }],
        postcheck: [{ description: 'No purchase keeps a fee only in the legacy columns', sql: `SELECT NOT EXISTS (SELECT 1 FROM public."CreditPurchaseRecord" WHERE COALESCE("feeAmount", 0) > 0 AND NOT (jsonb_typeof("fees"::jsonb) = 'array' AND jsonb_array_length("fees"::jsonb) > 0)) AS result` }],
      }),
      // The views expose the columns, so they go first and come back without them.
      rawSql({
        id: 'credit.dropViewsOverFeeColumns',
        label: 'Drop the credit views that expose the fee columns',
        operationClass: 'destructive', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Drop CreditConsumption and CreditEntry', sql: file('./drop-credit-views.sql') }],
        postcheck: [{ description: 'The views are gone', sql: `SELECT to_regclass('public."CreditEntry"') IS NULL AND to_regclass('public."CreditConsumption"') IS NULL AS result` }],
      }),
      this.dropColumn({ schema: 'public', table: 'CreditPurchaseRecord', column: 'feeAmount' }),
      this.dropColumn({
        schema: 'public',
        table: 'CreditPurchaseRecord',
        column: 'feeDescription',
      }),
      rawSql({
        id: 'credit.createViewsWithoutFeeColumns',
        label: 'Recreate CreditConsumption and CreditEntry without the fee columns',
        operationClass: 'data', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Create CreditConsumption and CreditEntry', sql: file('./credit-views.sql') }],
        postcheck: [{ description: 'The views exist and no longer expose the fee columns', sql: `SELECT to_regclass('public."CreditEntry"') IS NOT NULL AND to_regclass('public."CreditConsumption"') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('CreditEntry', 'CreditConsumption') AND column_name IN ('feeAmount', 'feeDescription')) AS result` }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
