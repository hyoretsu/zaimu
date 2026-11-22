#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/6d057961134d696b9f4c33c7a1afcd35797ae504656bc73b367fcd97cb26cda9/contract';
import startContract from '../../snapshots/6d057961134d696b9f4c33c7a1afcd35797ae504656bc73b367fcd97cb26cda9/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/7c87b3dcb6f642de0c6c03a8f8a57e606fe136931ae5d9e1435b6cd39fd6bc0b/contract';
import endContract from '../../snapshots/7c87b3dcb6f642de0c6c03a8f8a57e606fe136931ae5d9e1435b6cd39fd6bc0b/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'DebtSplit',
        constraint: 'DebtSplit_creditPurchaseId_key',
      }),
      this.createIndex({
        schema: 'public',
        table: 'DebtSplit',
        index: 'DebtSplit_creditPurchaseId_userId_key',
        columns: ['creditPurchaseId', 'userId'],
        extras: { unique: true },
      }),
      rawSql({
        id: 'debtSplit.perUserGuard',
        label: 'Let a user keep a debt rule on a credit purchase owned by someone else',
        operationClass: 'additive', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Replace the ownership guard function', sql: readFileSync(new URL('./guard.sql', import.meta.url), 'utf8') }],
        postcheck: [{ description: 'Ownership guard allows debt splits on another owner purchase', sql: `SELECT COALESCE(pg_get_functiondef(to_regprocedure('public.zaimu_ownership_guard()')) LIKE '%key=''creditPurchaseId''%', false) AS result` }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
