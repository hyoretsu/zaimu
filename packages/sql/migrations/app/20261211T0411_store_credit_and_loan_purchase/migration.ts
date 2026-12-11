#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/18b478451cdd92d3e024ef3bcb2015d6ee24c071e92ace937d42ee159c3b6f0b/contract';
import endContract from '../../snapshots/18b478451cdd92d3e024ef3bcb2015d6ee24c071e92ace937d42ee159c3b6f0b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/6238654f5526a15a7402ffc389b94279c05e9b33d397058843d83e5023958272/contract';
import startContract from '../../snapshots/6238654f5526a15a7402ffc389b94279c05e9b33d397058843d83e5023958272/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'CreditCard',
        column: col('restrictedStoreId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('cashbackAccountId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('cashbackAmount', 'numeric(38,18)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 38, scale: 18 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('cashbackCurrency', 'character varying(12)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 12 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('cashbackSourceAmount', 'numeric(20,6)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 20, scale: 6 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('cashbackYieldPeriod', '"CashbackYieldPeriod"', {
          codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'CashbackYieldPeriod' } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('cashbackYieldReferencePercentage', 'numeric(7,4)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 7, scale: 4 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('cashbackYieldReferenceRate', 'numeric(7,4)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 7, scale: 4 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('storeName', 'character varying(200)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Loan',
        column: col('time', 'time(3)', {
          codecRef: { codecId: 'pg/time-string@1', typeParams: { precision: 3 } },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'CreditCard',
        index: 'CreditCard_restrictedStoreId_idx',
        columns: ['restrictedStoreId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Loan',
        index: 'Loan_cashbackAccountId_idx',
        columns: ['cashbackAccountId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CreditCard',
        foreignKey: {
          name: 'CreditCard_restrictedStoreId_fkey',
          columns: ['restrictedStoreId'],
          references: { schema: 'public', table: 'Store', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Loan',
        foreignKey: {
          name: 'Loan_cashbackAccountId_fkey',
          columns: ['cashbackAccountId'],
          references: { schema: 'public', table: 'FinancialAccount', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
