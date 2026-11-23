#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/89334407560798c6f0b0d4e194751b74fd54007bebec11c809c55a0b1fe7eaef/contract';
import startContract from '../../snapshots/89334407560798c6f0b0d4e194751b74fd54007bebec11c809c55a0b1fe7eaef/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cf48d81031d47918f8d93945e95b76e6d23a4207fca25fcdb8640abbf3037fdf/contract';
import endContract from '../../snapshots/cf48d81031d47918f8d93945e95b76e6d23a4207fca25fcdb8640abbf3037fdf/contract.json' with { type: 'json' };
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
