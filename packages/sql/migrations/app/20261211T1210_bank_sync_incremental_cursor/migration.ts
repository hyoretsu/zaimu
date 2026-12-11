#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/18b478451cdd92d3e024ef3bcb2015d6ee24c071e92ace937d42ee159c3b6f0b/contract';
import startContract from '../../snapshots/18b478451cdd92d3e024ef3bcb2015d6ee24c071e92ace937d42ee159c3b6f0b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/59a63934d03fb739c91d14552ad82a00119d3a2516da2baa7a701b7ccb841631/contract';
import endContract from '../../snapshots/59a63934d03fb739c91d14552ad82a00119d3a2516da2baa7a701b7ccb841631/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'BankSyncBinding',
        column: col('syncedThrough', 'timestamp(3)', {
          codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'BankSyncRun',
        column: col('full', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
