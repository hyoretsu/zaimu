#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3890690c890713bfd5448c01a23f8b8857075129c22dffcc9fa11c10ad765085/contract';
import startContract from '../../snapshots/3890690c890713bfd5448c01a23f8b8857075129c22dffcc9fa11c10ad765085/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b35d0ccf9ac6c304e7011b2c7fe71fc3b63e4d6e092ec35464eecdb37d3b3973/contract';
import endContract from '../../snapshots/b35d0ccf9ac6c304e7011b2c7fe71fc3b63e4d6e092ec35464eecdb37d3b3973/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addNativeEnumValue({ schema: 'public', typeName: 'DebtEventKind', value: 'LOAN' }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('debtEventId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('debtPersonId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'Loan',
        constraint: 'Loan_debtEventId_key',
        columns: ['debtEventId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Loan',
        index: 'Loan_debtPersonId_idx',
        columns: ['debtPersonId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Loan',
        foreignKey: {
          name: 'Loan_debtEventId_fkey',
          columns: ['debtEventId'],
          references: { schema: 'public', table: 'DebtEvent', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Loan',
        foreignKey: {
          name: 'Loan_debtPersonId_fkey',
          columns: ['debtPersonId'],
          references: { schema: 'public', table: 'DebtPerson', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
