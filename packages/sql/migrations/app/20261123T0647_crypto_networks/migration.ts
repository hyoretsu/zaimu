#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7956efbac8e0acd0d694e5353e5279d039d9a3f9139361e253fb2a9ccde291eb/contract';
import endContract from '../../snapshots/7956efbac8e0acd0d694e5353e5279d039d9a3f9139361e253fb2a9ccde291eb/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cf48d81031d47918f8d93945e95b76e6d23a4207fca25fcdb8640abbf3037fdf/contract';
import startContract from '../../snapshots/cf48d81031d47918f8d93945e95b76e6d23a4207fca25fcdb8640abbf3037fdf/contract.json' with { type: 'json' };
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
      this.addNativeEnumValue({
        schema: 'public',
        typeName: 'FinancialAccountType',
        value: 'CRYPTO',
      }),
      this.createTable({
        schema: 'public',
        table: 'CryptoNetwork',
        columns: [
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'character varying(36)', {
            notNull: true,
            default: fn(sql`cuid2()`),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('name', 'character varying(100)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
          }),
          col('normalizedName', 'character varying(100)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
          }),
          col('status', 'character varying(24)', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 24 } },
          }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'character varying(36)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'CryptoNetworkProposal',
        columns: [
          col('authorId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('baseVersion', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('kind', 'character varying(24)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 24 } },
          }),
          col('networkId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('payload', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('reviewedAt', 'timestamp(3)', {
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('reviewerId', 'character varying(36)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('status', 'character varying(16)', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 16 } },
          }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'CryptoNetworkReviewAudit',
        columns: [
          col('action', 'character varying(24)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 24 } },
          }),
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('payload', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('proposalId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('reviewerId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoNetwork',
        index: 'CryptoNetwork_status_normalizedName_idx_04bf4ee8',
        columns: ['status', 'normalizedName'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoNetwork',
        index: 'CryptoNetwork_userId_normalizedName_key',
        columns: ['userId', 'normalizedName'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoNetworkProposal',
        index: 'CryptoNetworkProposal_authorId_idx_e47547ed',
        columns: ['authorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoNetworkProposal',
        index: 'CryptoNetworkProposal_networkId_idx_3898b184',
        columns: ['networkId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoNetworkProposal',
        index: 'CryptoNetworkProposal_reviewerId_idx_25a27b4e',
        columns: ['reviewerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoNetworkProposal',
        index: 'CryptoNetworkProposal_status_createdAt_idx_58610442',
        columns: ['status', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoNetworkReviewAudit',
        index: 'CryptoNetworkReviewAudit_proposalId_idx_2f5df372',
        columns: ['proposalId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoNetworkReviewAudit',
        index: 'CryptoNetworkReviewAudit_reviewerId_idx_25a27b4e',
        columns: ['reviewerId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoNetwork',
        foreignKey: {
          name: 'CryptoNetwork_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoNetworkProposal',
        foreignKey: {
          name: 'CryptoNetworkProposal_networkId_fkey',
          columns: ['networkId'],
          references: { schema: 'public', table: 'CryptoNetwork', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoNetworkProposal',
        foreignKey: {
          name: 'CryptoNetworkProposal_authorId_fkey',
          columns: ['authorId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoNetworkProposal',
        foreignKey: {
          name: 'CryptoNetworkProposal_reviewerId_fkey',
          columns: ['reviewerId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoNetworkReviewAudit',
        foreignKey: {
          name: 'CryptoNetworkReviewAudit_proposalId_fkey',
          columns: ['proposalId'],
          references: { schema: 'public', table: 'CryptoNetworkProposal', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoNetworkReviewAudit',
        foreignKey: {
          name: 'CryptoNetworkReviewAudit_reviewerId_fkey',
          columns: ['reviewerId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
