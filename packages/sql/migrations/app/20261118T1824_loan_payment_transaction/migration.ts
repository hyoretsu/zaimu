#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7546754d011cecead96d7050f942cd6a9eae7c0faa7eeabd7ed1a880acda9a33/contract';
import endContract from '../../snapshots/7546754d011cecead96d7050f942cd6a9eae7c0faa7eeabd7ed1a880acda9a33/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/5a854056099693d44d1f64f7b40a01bd9a615c1b28069b8c721ccdefd5f43acd/contract';
import startContract from '../../snapshots/5a854056099693d44d1f64f7b40a01bd9a615c1b28069b8c721ccdefd5f43acd/contract.json' with { type: 'json' };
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
