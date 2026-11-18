#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/cfef127ab3d27be4c047fb4fdc7658873954f9e9c4240f893997aed0351c7574/contract';
import startContract from '../../snapshots/cfef127ab3d27be4c047fb4fdc7658873954f9e9c4240f893997aed0351c7574/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d1a3105c018c84b2b997e13fb9ed29c8fc41e9219ec8708c644847f83c4269d6/contract';
import endContract from '../../snapshots/d1a3105c018c84b2b997e13fb9ed29c8fc41e9219ec8708c644847f83c4269d6/contract.json' with { type: 'json' };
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
