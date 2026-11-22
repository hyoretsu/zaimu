#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/6d057961134d696b9f4c33c7a1afcd35797ae504656bc73b367fcd97cb26cda9/contract';
import endContract from '../../snapshots/6d057961134d696b9f4c33c7a1afcd35797ae504656bc73b367fcd97cb26cda9/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f523781f7dd4b8e4d5426e1754a9334972475e94b0dae3fd57ec3f8ff8ba4f99/contract';
import startContract from '../../snapshots/f523781f7dd4b8e4d5426e1754a9334972475e94b0dae3fd57ec3f8ff8ba4f99/contract.json' with { type: 'json' };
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
