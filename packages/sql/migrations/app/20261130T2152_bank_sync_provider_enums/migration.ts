#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/17d66c966758dd5b30071d330179ca8ca0d2521b6d01fdcffb3d2c2826ea76aa/contract';
import endContract from '../../snapshots/17d66c966758dd5b30071d330179ca8ca0d2521b6d01fdcffb3d2c2826ea76aa/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/2d1c5310171f16b38afd3749ffcf2b0d4700c9d36c8df394480a8b9500432b1d/contract';
import startContract from '../../snapshots/2d1c5310171f16b38afd3749ffcf2b0d4700c9d36c8df394480a8b9500432b1d/contract.json' with { type: 'json' };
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
