#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/17d66c966758dd5b30071d330179ca8ca0d2521b6d01fdcffb3d2c2826ea76aa/contract';
import startContract from '../../snapshots/17d66c966758dd5b30071d330179ca8ca0d2521b6d01fdcffb3d2c2826ea76aa/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c99182c7d6e873c0614c754818fdf222d1a569c7b03dcadefd87280c4de360b2/contract';
import endContract from '../../snapshots/c99182c7d6e873c0614c754818fdf222d1a569c7b03dcadefd87280c4de360b2/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Transaction',
        column: col('counterpartTransactionId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'Transaction',
        index: 'Transaction_counterpartTransactionId_idx',
        columns: ['counterpartTransactionId'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
