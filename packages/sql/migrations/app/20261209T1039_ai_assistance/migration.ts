#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7118d90a6e9f0cf605a50a3d3022c37a629d2638588278170a95722a04e918f1/contract';
import startContract from '../../snapshots/7118d90a6e9f0cf605a50a3d3022c37a629d2638588278170a95722a04e918f1/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d446385aca2fa83c8f8fa3035bb823b8aa74a9eecec7fdb6244d9c1913756ea2/contract';
import endContract from '../../snapshots/d446385aca2fa83c8f8fa3035bb823b8aa74a9eecec7fdb6244d9c1913756ea2/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  rawSql,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'AiSuggestionCache',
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
          col('key', 'character varying(500)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('result', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('task', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('userId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
        ],
        constraints: [primaryKey(['id'], { name: 'AiSuggestionCache_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'AiUsage',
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
          col('inputTokens', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('latencyMs', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('model', 'character varying(100)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
          }),
          col('outputTokens', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('provider', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('status', 'character varying(20)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('task', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('userId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
        ],
        constraints: [primaryKey(['id'], { name: 'AiUsage_pkey' })],
      }),
      this.addColumn({
        schema: 'public',
        table: 'user',
        column: col('aiConsentAt', 'timestamp(3)', {
          codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'user',
        column: col('aiEnabled', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'AiSuggestionCache',
        index: 'AiSuggestionCache_userId_task_key_key',
        columns: ['userId', 'task', 'key'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'AiUsage',
        index: 'AiUsage_userId_createdAt_idx',
        columns: ['userId', 'createdAt'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'AiSuggestionCache',
        foreignKey: {
          name: 'AiSuggestionCache_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'AiUsage',
        foreignKey: {
          name: 'AiUsage_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      ...['AiUsage', 'AiSuggestionCache'].map((table) =>
        rawSql({
          id: `trigger.zaimu_ownership_guard.${table}`,
          label: `Create trigger "zaimu_ownership_guard" on "${table}"`,
          operationClass: 'additive',
          target: { id: 'postgres' },
          precheck: [],
          execute: [
            {
              description: `Create ownership guard trigger on ${table}`,
              sql: `CREATE TRIGGER zaimu_ownership_guard BEFORE INSERT OR DELETE OR UPDATE ON public."${table}" FOR EACH ROW EXECUTE FUNCTION zaimu_ownership_guard()`,
            },
          ],
          postcheck: [
            {
              description: `Ownership guard trigger exists on ${table}`,
              sql: `SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'zaimu_ownership_guard' AND tgrelid = 'public."${table}"'::regclass) AS result`,
            },
          ],
        }),
      ),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
