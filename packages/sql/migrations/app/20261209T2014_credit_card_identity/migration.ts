#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/04e7d77282c9d7c8695e9bcb2abadc6deed5455c0b3437dd0992c953e4334539/contract';
import endContract from '../../snapshots/04e7d77282c9d7c8695e9bcb2abadc6deed5455c0b3437dd0992c953e4334539/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/7118d90a6e9f0cf605a50a3d3022c37a629d2638588278170a95722a04e918f1/contract';
import startContract from '../../snapshots/7118d90a6e9f0cf605a50a3d3022c37a629d2638588278170a95722a04e918f1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'CreditCard',
        column: col('cardNetwork', 'character varying(16)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 16 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'CreditCard',
        column: col('lastFourDigits', 'character varying(4)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 4 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
