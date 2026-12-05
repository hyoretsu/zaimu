#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5278afb3ed95dc3c12e173b4f79d7ccc4ee34c97d27c7a97cf0abd91469d4582/contract';
import endContract from '../../snapshots/5278afb3ed95dc3c12e173b4f79d7ccc4ee34c97d27c7a97cf0abd91469d4582/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/69964220f43f6dd421d5a17de983b1cb0c80067debb985029619971213e290a0/contract';
import startContract from '../../snapshots/69964220f43f6dd421d5a17de983b1cb0c80067debb985029619971213e290a0/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Transaction',
        column: col('linkedByUserId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
