#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/e389387e71ee7546258b09e173204c23a702a97cab2a43f316b52a95ae2688e3/contract';
import startContract from '../../snapshots/e389387e71ee7546258b09e173204c23a702a97cab2a43f316b52a95ae2688e3/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/55d7e10d62e9b832c7ad9f948d87198794c15e1fd244350a2c10e962e100fb48/contract';
import endContract from '../../snapshots/55d7e10d62e9b832c7ad9f948d87198794c15e1fd244350a2c10e962e100fb48/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'SharedAccountNickname',
        columns: [
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('financialAccountId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('nickname', 'character varying(60)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 60 } },
          }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
        ],
        constraints: [primaryKey(['userId', 'financialAccountId'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SharedAccountNickname',
        index: 'SharedAccountNickname_financialAccountId_idx_4fb0d08a',
        columns: ['financialAccountId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SharedAccountNickname',
        foreignKey: {
          name: 'SharedAccountNickname_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'SharedAccountNickname',
        foreignKey: {
          name: 'SharedAccountNickname_financialAccountId_fkey',
          columns: ['financialAccountId'],
          references: { schema: 'public', table: 'FinancialAccount', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
