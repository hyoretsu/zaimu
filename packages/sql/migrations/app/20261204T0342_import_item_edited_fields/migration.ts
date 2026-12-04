#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/190df1f6049b92f91aa719d5f1881c0bedcaa53c62eea3570394f48649a69a9b/contract';
import startContract from '../../snapshots/190df1f6049b92f91aa719d5f1881c0bedcaa53c62eea3570394f48649a69a9b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c2a5e92629a13d390bef8f719a1396115622f9709efba3d006a5da1c1c89ab59/contract';
import endContract from '../../snapshots/c2a5e92629a13d390bef8f719a1396115622f9709efba3d006a5da1c1c89ab59/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'CreditCardImportItem',
        column: col('editedFields', 'json', {
          notNull: true,
          default: fn(sql`'[]'::json`),
          codecRef: { codecId: 'pg/json@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
