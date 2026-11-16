#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8f717b82424c7ad73f4eb88be0cea9bcf62470b45902844236752bf99611f3f4/contract';
import startContract from '../../snapshots/8f717b82424c7ad73f4eb88be0cea9bcf62470b45902844236752bf99611f3f4/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cfef127ab3d27be4c047fb4fdc7658873954f9e9c4240f893997aed0351c7574/contract';
import endContract from '../../snapshots/cfef127ab3d27be4c047fb4fdc7658873954f9e9c4240f893997aed0351c7574/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'FinancialAccount',
        column: col('institutionAlias', 'character varying(100)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
