#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/421efa682ab18afecd75b6e820f8ed1bd24aaa168dddd3a2ef8178f716698467/contract';
import endContract from '../../snapshots/421efa682ab18afecd75b6e820f8ed1bd24aaa168dddd3a2ef8178f716698467/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f12d2ac44bf618c868e30224355278539bb7c18f5156c05260bb2e1882f1fba1/contract';
import startContract from '../../snapshots/f12d2ac44bf618c868e30224355278539bb7c18f5156c05260bb2e1882f1fba1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'CreditRefundInstitutionPolicy',
        members: ['ANTICIPATE_INSTALLMENTS', 'CANCEL_FUTURE_INSTALLMENTS', 'KEEP_INSTALLMENTS'],
      }),
      rawSql({
        id: 'creditRefund.dropImmutableInstitutionPolicy',
        label: 'Drop the write-once institution refund policy guard',
        operationClass: 'destructive', target: { id: 'postgres' }, precheck: [],
        execute: [
          { description: 'Drop the immutability trigger', sql: `DROP TRIGGER IF EXISTS "FinancialInstitution_refund_policy" ON public."FinancialInstitution"` },
          { description: 'Drop the immutability function', sql: `DROP FUNCTION IF EXISTS public.enforce_credit_refund_policy()` },
        ],
        postcheck: [{ description: 'The guard no longer exists', sql: `SELECT to_regprocedure('public.enforce_credit_refund_policy()') IS NULL AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'FinancialInstitution_refund_policy') AS result` }],
      }),
      this.dropColumn({
        schema: 'public',
        table: 'FinancialInstitution',
        column: 'creditRefundPolicy',
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinancialInstitution',
        column: col('creditRefundLaterStatementPolicy', '"CreditRefundInstitutionPolicy"', {
          codecRef: {
            codecId: 'pg/enum@1',
            typeParams: { typeName: 'CreditRefundInstitutionPolicy' },
          },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinancialInstitution',
        column: col('creditRefundSameStatementPolicy', '"CreditRefundInstitutionPolicy"', {
          codecRef: {
            codecId: 'pg/enum@1',
            typeParams: { typeName: 'CreditRefundInstitutionPolicy' },
          },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
