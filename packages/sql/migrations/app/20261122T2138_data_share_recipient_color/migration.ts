#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/4abad705f5f9f83160a70ecd2a8b6b333298aae017e0cad5918ca810ef2c191b/contract';
import startContract from '../../snapshots/4abad705f5f9f83160a70ecd2a8b6b333298aae017e0cad5918ca810ef2c191b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/f523781f7dd4b8e4d5426e1754a9334972475e94b0dae3fd57ec3f8ff8ba4f99/contract';
import endContract from '../../snapshots/f523781f7dd4b8e4d5426e1754a9334972475e94b0dae3fd57ec3f8ff8ba4f99/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'DataShare',
        column: col('recipientColor', 'character varying(16)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 16 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
