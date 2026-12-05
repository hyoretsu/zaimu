#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b2dc67cc55192295befe42b7cca2af824bc3d3c6f4027cf36d07798e35b94af4/contract';
import startContract from '../../snapshots/b2dc67cc55192295befe42b7cca2af824bc3d3c6f4027cf36d07798e35b94af4/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/f3d4acdd3eccd80e2db13b41589da7365ad6921c511752f2464136179dd89fe0/contract';
import endContract from '../../snapshots/f3d4acdd3eccd80e2db13b41589da7365ad6921c511752f2464136179dd89fe0/contract.json' with { type: 'json' };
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
