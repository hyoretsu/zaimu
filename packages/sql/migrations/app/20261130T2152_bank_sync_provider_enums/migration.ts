#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7225b1331d72c211425fef035b8bfef7f8280a571c2b3b7b6b83e47b839af986/contract';
import endContract from '../../snapshots/7225b1331d72c211425fef035b8bfef7f8280a571c2b3b7b6b83e47b839af986/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cffbadbb5da7a8566bf8774814c6ff1fc9ec54deaf26de7c49cb3c12c2d861db/contract';
import startContract from '../../snapshots/cffbadbb5da7a8566bf8774814c6ff1fc9ec54deaf26de7c49cb3c12c2d861db/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      rawSql({
        id: 'bankSync.renameTransactionImportProviderValue',
        label: 'Rename TransactionImportProvider MEUPLUGGY to BANK_SYNC',
        operationClass: 'data', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Rename the enum value', sql: `ALTER TYPE public."TransactionImportProvider" RENAME VALUE 'MEUPLUGGY' TO 'BANK_SYNC'` }],
        postcheck: [{ description: 'The enum exposes BANK_SYNC and no MEUPLUGGY', sql: `SELECT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'TransactionImportProvider' AND e.enumlabel = 'BANK_SYNC') AND NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'TransactionImportProvider' AND e.enumlabel = 'MEUPLUGGY') AS result` }],
      }),
      rawSql({
        id: 'bankSync.renameCreditCardImportProviderValue',
        label: 'Rename CreditCardImportProvider MEUPLUGGY to BANK_SYNC',
        operationClass: 'data', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Rename the enum value', sql: `ALTER TYPE public."CreditCardImportProvider" RENAME VALUE 'MEUPLUGGY' TO 'BANK_SYNC'` }],
        postcheck: [{ description: 'The enum exposes BANK_SYNC and no MEUPLUGGY', sql: `SELECT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'CreditCardImportProvider' AND e.enumlabel = 'BANK_SYNC') AND NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'CreditCardImportProvider' AND e.enumlabel = 'MEUPLUGGY') AS result` }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
