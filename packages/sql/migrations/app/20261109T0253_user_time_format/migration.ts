#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/eda32232159ab1145f6353f62cad4135a0fb6c156f28ed766b6186ceffb3041d/contract';
import endContract from '../../snapshots/eda32232159ab1145f6353f62cad4135a0fb6c156f28ed766b6186ceffb3041d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/017a43e74c468986ae08ffe62d066eb8272cad4de1c1d149eafbf6a39430ffba/contract';
import startContract from '../../snapshots/017a43e74c468986ae08ffe62d066eb8272cad4de1c1d149eafbf6a39430ffba/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'user',
        column: col('timeFormat', 'character varying(3)', {
          notNull: true,
          default: lit('12h'),
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
