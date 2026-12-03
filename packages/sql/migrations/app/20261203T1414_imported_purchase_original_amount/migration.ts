#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/190df1f6049b92f91aa719d5f1881c0bedcaa53c62eea3570394f48649a69a9b/contract';
import endContract from '../../snapshots/190df1f6049b92f91aa719d5f1881c0bedcaa53c62eea3570394f48649a69a9b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/7a768887a7bdd10c5b83a642019a6683531dbecddbaa87c631415839e50c3cd7/contract';
import startContract from '../../snapshots/7a768887a7bdd10c5b83a642019a6683531dbecddbaa87c631415839e50c3cd7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'CreditCardImportItem',
        column: col('originalAmount', 'numeric(20,6)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 20, scale: 6 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
