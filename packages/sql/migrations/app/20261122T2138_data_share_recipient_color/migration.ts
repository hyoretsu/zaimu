#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/738fe1b96837b2fd7635b9039e98ac2688d41bd79ffee4c7737decd929b3b546/contract';
import startContract from '../../snapshots/738fe1b96837b2fd7635b9039e98ac2688d41bd79ffee4c7737decd929b3b546/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/478caa80e284dc021cee0f40b571b008de6c83130d5ddaa5271bd70a9e49ea20/contract';
import endContract from '../../snapshots/478caa80e284dc021cee0f40b571b008de6c83130d5ddaa5271bd70a9e49ea20/contract.json' with { type: 'json' };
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
