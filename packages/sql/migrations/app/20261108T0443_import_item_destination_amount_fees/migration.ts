#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/434e1674dcd86f89d6072942e6b4acf5e4ffe1b28c78a33d840d57a0f204cd1a/contract';
import startContract from '../../snapshots/434e1674dcd86f89d6072942e6b4acf5e4ffe1b28c78a33d840d57a0f204cd1a/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/017a43e74c468986ae08ffe62d066eb8272cad4de1c1d149eafbf6a39430ffba/contract';
import endContract from '../../snapshots/017a43e74c468986ae08ffe62d066eb8272cad4de1c1d149eafbf6a39430ffba/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'TransactionImportItem',
        column: col('destinationAmount', 'numeric(38,18)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 38, scale: 18 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'TransactionImportItem',
        column: col('fees', 'json', {
          notNull: true,
          default: fn(sql`'[]'::json`),
          codecRef: { codecId: 'pg/json@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
