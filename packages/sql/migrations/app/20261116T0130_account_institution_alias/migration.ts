#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3af1a2601f67e50aefd081419667164237a5636b91cafd73517fea72ff7532f4/contract';
import startContract from '../../snapshots/3af1a2601f67e50aefd081419667164237a5636b91cafd73517fea72ff7532f4/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/04799cb6c58c5f07097cd26a463240b8be487fbaa7bc31bd3b2c165cf318ea4d/contract';
import endContract from '../../snapshots/04799cb6c58c5f07097cd26a463240b8be487fbaa7bc31bd3b2c165cf318ea4d/contract.json' with { type: 'json' };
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
