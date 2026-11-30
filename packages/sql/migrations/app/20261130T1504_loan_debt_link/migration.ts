#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/05628f4cf0e1d154264744fd55aca062959536f842adf80028500cce0bd2ae57/contract';
import startContract from '../../snapshots/05628f4cf0e1d154264744fd55aca062959536f842adf80028500cce0bd2ae57/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/1855a9c93fb661dff9229240c4feb35b8c562045edda1a4df69172eb6b2a9fdf/contract';
import endContract from '../../snapshots/1855a9c93fb661dff9229240c4feb35b8c562045edda1a4df69172eb6b2a9fdf/contract.json' with { type: 'json' };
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
