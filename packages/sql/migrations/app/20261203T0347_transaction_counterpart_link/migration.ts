#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7225b1331d72c211425fef035b8bfef7f8280a571c2b3b7b6b83e47b839af986/contract';
import startContract from '../../snapshots/7225b1331d72c211425fef035b8bfef7f8280a571c2b3b7b6b83e47b839af986/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/69964220f43f6dd421d5a17de983b1cb0c80067debb985029619971213e290a0/contract';
import endContract from '../../snapshots/69964220f43f6dd421d5a17de983b1cb0c80067debb985029619971213e290a0/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Transaction',
        column: col('counterpartTransactionId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'Transaction',
        index: 'Transaction_counterpartTransactionId_idx',
        columns: ['counterpartTransactionId'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
