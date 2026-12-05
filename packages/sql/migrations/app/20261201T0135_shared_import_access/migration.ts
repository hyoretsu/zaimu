#!/usr/bin/env -S node
import type {
  Contract as End,
  Contract as Start,
} from '../../snapshots/7225b1331d72c211425fef035b8bfef7f8280a571c2b3b7b6b83e47b839af986/contract';
import endContract from '../../snapshots/7225b1331d72c211425fef035b8bfef7f8280a571c2b3b7b6b83e47b839af986/contract.json' with { type: 'json' };
import startContract from '../../snapshots/7225b1331d72c211425fef035b8bfef7f8280a571c2b3b7b6b83e47b839af986/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      rawSql({
        id: 'sharing.importAccess',
        invariantId: 'sharing.importAccess.v1',
        label: 'Let editors of a shared card write the import rows and item tags the card owns',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [{ description: 'Replace the shared access resolver', sql: readFileSync(new URL('./access.sql', import.meta.url), 'utf8') }],
        postcheck: [{ description: 'Shared access resolves import items through their import', sql: `SELECT COALESCE(pg_get_functiondef(to_regprocedure('public.zaimu_shared_access(text,text,jsonb)')) LIKE '%creditCardImportId%', false) AS result` }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
