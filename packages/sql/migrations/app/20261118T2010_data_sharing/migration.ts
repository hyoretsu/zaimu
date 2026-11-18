#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/044fa2b794e3c014f49fe648fc85519b524480f93dd0c21c49f4ea6eb8f77432/contract';
import startContract from '../../snapshots/044fa2b794e3c014f49fe648fc85519b524480f93dd0c21c49f4ea6eb8f77432/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/260e673775cee16f58fdf71fa3595e0c86334f656b28994f309dcd1fbde33cae/contract';
import endContract from '../../snapshots/260e673775cee16f58fdf71fa3595e0c86334f656b28994f309dcd1fbde33cae/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
  rawSql,
} from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'DataShare',
        columns: [
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('ownerId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('recipientId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('respondedAt', 'timestamp(3)', {
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('revokedAt', 'timestamp(3)', {
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('revokedById', 'character varying(36)', {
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
        table: 'DataShareRule',
        columns: [
          col('categoryId', 'character varying(36)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('entityId', 'character varying(36)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('entityType', 'character varying(24)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 24 } },
          }),
          col('id', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('institutionId', 'character varying(36)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('permission', 'character varying(8)', {
            notNull: true,
            default: lit('VIEW'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 8 } },
          }),
          col('resourceType', 'character varying(24)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 24 } },
          }),
          col('scope', 'character varying(16)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 16 } },
          }),
          col('shareId', 'character varying(36)', {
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
        table: 'DataShare',
        index: 'DataShare_ownerId_status_idx_616923ce',
        columns: ['ownerId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DataShare',
        index: 'DataShare_recipientId_status_idx_06c03403',
        columns: ['recipientId', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DataShareRule',
        index: 'DataShareRule_entityId_idx_18814ca5',
        columns: ['entityId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'DataShareRule',
        index: 'DataShareRule_shareId_idx_7d44be61',
        columns: ['shareId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DataShare',
        foreignKey: {
          name: 'DataShare_ownerId_fkey',
          columns: ['ownerId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DataShare',
        foreignKey: {
          name: 'DataShare_recipientId_fkey',
          columns: ['recipientId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'DataShareRule',
        foreignKey: {
          name: 'DataShareRule_shareId_fkey',
          columns: ['shareId'],
          references: { schema: 'public', table: 'DataShare', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      rawSql({
        id: 'dataSharing.scopeFunctions',
        label: 'Data sharing rule constraints, scope functions and shared write barrier',
        operationClass: 'additive', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Create data sharing SQL objects', sql: readFileSync(new URL('./sharing.sql', import.meta.url), 'utf8') }],
        postcheck: [{ description: 'Data sharing functions are present', sql: `SELECT to_regprocedure('public.zaimu_shared_access(text,text,jsonb)') IS NOT NULL AND to_regprocedure('public.zaimu_shared_write_allowed(text,text,jsonb,jsonb)') IS NOT NULL AND to_regclass('public."DataShare_active_pair_key"') IS NOT NULL AS result` }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
