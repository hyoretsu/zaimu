#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7a768887a7bdd10c5b83a642019a6683531dbecddbaa87c631415839e50c3cd7/contract';
import endContract from '../../snapshots/7a768887a7bdd10c5b83a642019a6683531dbecddbaa87c631415839e50c3cd7/contract.json' with { type: 'json' };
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
        table: 'Transaction',
        column: col('linkedByUserId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
