#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/6238654f5526a15a7402ffc389b94279c05e9b33d397058843d83e5023958272/contract';
import endContract from '../../snapshots/6238654f5526a15a7402ffc389b94279c05e9b33d397058843d83e5023958272/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d446385aca2fa83c8f8fa3035bb823b8aa74a9eecec7fdb6244d9c1913756ea2/contract';
import startContract from '../../snapshots/d446385aca2fa83c8f8fa3035bb823b8aa74a9eecec7fdb6244d9c1913756ea2/contract.json' with { type: 'json' };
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
