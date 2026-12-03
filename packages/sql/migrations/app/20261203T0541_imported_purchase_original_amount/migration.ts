#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/a952afa6433835e16a5e791d4cccdaa4d71b4baf3b1acca45371c5ac06d41371/contract';
import endContract from '../../snapshots/a952afa6433835e16a5e791d4cccdaa4d71b4baf3b1acca45371c5ac06d41371/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c99182c7d6e873c0614c754818fdf222d1a569c7b03dcadefd87280c4de360b2/contract';
import startContract from '../../snapshots/c99182c7d6e873c0614c754818fdf222d1a569c7b03dcadefd87280c4de360b2/contract.json' with { type: 'json' };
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
