#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b2dc67cc55192295befe42b7cca2af824bc3d3c6f4027cf36d07798e35b94af4/contract';
import endContract from '../../snapshots/b2dc67cc55192295befe42b7cca2af824bc3d3c6f4027cf36d07798e35b94af4/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/478caa80e284dc021cee0f40b571b008de6c83130d5ddaa5271bd70a9e49ea20/contract';
import startContract from '../../snapshots/478caa80e284dc021cee0f40b571b008de6c83130d5ddaa5271bd70a9e49ea20/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Transaction',
        column: col('counterpartFinancialAccountId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
