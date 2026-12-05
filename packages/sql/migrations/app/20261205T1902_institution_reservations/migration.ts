#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/421efa682ab18afecd75b6e820f8ed1bd24aaa168dddd3a2ef8178f716698467/contract';
import startContract from '../../snapshots/421efa682ab18afecd75b6e820f8ed1bd24aaa168dddd3a2ef8178f716698467/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/7118d90a6e9f0cf605a50a3d3022c37a629d2638588278170a95722a04e918f1/contract';
import endContract from '../../snapshots/7118d90a6e9f0cf605a50a3d3022c37a629d2638588278170a95722a04e918f1/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'FinancialInstitutionProviderLink',
        columns: [
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('externalId', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('id', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('institutionId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('logoSourceUrl', 'character varying(2048)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 2048 } },
          }),
          col('logoUrl', 'character varying(2048)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 2048 } },
          }),
          col('name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('provider', 'character varying(32)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 32 } },
          }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'], { name: 'FinancialInstitutionProviderLink_pkey' })],
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinancialInstitution',
        column: col('incomplete', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinancialInstitution',
        column: col('logoUrl', 'character varying(2048)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 2048 } },
        }),
      }),
      this.dropNotNull({ schema: 'public', table: 'FinancialInstitution', column: 'accountTypes' }),
      this.dropNotNull({
        schema: 'public',
        table: 'FinancialInstitution',
        column: 'creditInstallmentRemainderOnFirst',
      }),
      this.dropNotNull({
        schema: 'public',
        table: 'FinancialInstitution',
        column: 'creditStatementClosingInclusive',
      }),
      this.dropNotNull({
        schema: 'public',
        table: 'FinancialInstitution',
        column: 'operatingCountryCodes',
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinancialInstitutionProviderLink',
        index: 'FinancialInstitutionProviderLink_institution_idx',
        columns: ['institutionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'FinancialInstitutionProviderLink',
        index: 'FinancialInstitutionProviderLink_provider_external_key',
        columns: ['provider', 'externalId'],
        extras: { unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'FinancialInstitutionProviderLink',
        foreignKey: {
          name: 'FinancialInstitutionProviderLink_institutionId_fkey',
          columns: ['institutionId'],
          references: { schema: 'public', table: 'FinancialInstitution', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
