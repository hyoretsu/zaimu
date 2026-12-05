#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/04799cb6c58c5f07097cd26a463240b8be487fbaa7bc31bd3b2c165cf318ea4d/contract';
import startContract from '../../snapshots/04799cb6c58c5f07097cd26a463240b8be487fbaa7bc31bd3b2c165cf318ea4d/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/5a854056099693d44d1f64f7b40a01bd9a615c1b28069b8c721ccdefd5f43acd/contract';
import endContract from '../../snapshots/5a854056099693d44d1f64f7b40a01bd9a615c1b28069b8c721ccdefd5f43acd/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('recurrenceId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'Loan',
        index: 'Loan_recurrenceId_idx',
        columns: ['recurrenceId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Loan',
        foreignKey: {
          name: 'Loan_recurrence_fkey',
          columns: ['recurrenceId'],
          references: { schema: 'public', table: 'Recurrence', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
