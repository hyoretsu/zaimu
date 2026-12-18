#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/4c28ec2ee427634f1e455645ad6d75c4622ccbfdef98b4a557758e6e2af951eb/contract';
import endContract from '../../snapshots/4c28ec2ee427634f1e455645ad6d75c4622ccbfdef98b4a557758e6e2af951eb/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e8789812b3bda23469cde81fc51d23e54f052d4ed0e4b6b5e5776bffba91a5fb/contract';
import startContract from '../../snapshots/e8789812b3bda23469cde81fc51d23e54f052d4ed0e4b6b5e5776bffba91a5fb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'FinancialAccount',
        column: col('accountNumber', 'character varying(34)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 34 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinancialAccount',
        column: col('branchCode', 'character varying(20)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
