#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b52110d335bdb5161cb6adab76fa7872ed63c8da2db994c6caf13520dd83d5b7/contract';
import endContract from '../../snapshots/b52110d335bdb5161cb6adab76fa7872ed63c8da2db994c6caf13520dd83d5b7/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d1a3105c018c84b2b997e13fb9ed29c8fc41e9219ec8708c644847f83c4269d6/contract';
import startContract from '../../snapshots/d1a3105c018c84b2b997e13fb9ed29c8fc41e9219ec8708c644847f83c4269d6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'LoanPayment',
        column: col('transactionId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'LoanPayment',
        index: 'LoanPayment_transactionId_idx',
        columns: ['transactionId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'LoanPayment',
        foreignKey: {
          name: 'LoanPayment_transactionId_fkey',
          columns: ['transactionId'],
          references: { schema: 'public', table: 'Transaction', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
