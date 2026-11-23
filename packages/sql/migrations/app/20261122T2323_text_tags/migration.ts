#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7c87b3dcb6f642de0c6c03a8f8a57e606fe136931ae5d9e1435b6cd39fd6bc0b/contract';
import startContract from '../../snapshots/7c87b3dcb6f642de0c6c03a8f8a57e606fe136931ae5d9e1435b6cd39fd6bc0b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/89334407560798c6f0b0d4e194751b74fd54007bebec11c809c55a0b1fe7eaef/contract';
import endContract from '../../snapshots/89334407560798c6f0b0d4e194751b74fd54007bebec11c809c55a0b1fe7eaef/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    const varchar = (name: string, length: number) =>
      col(name, `character varying(${length})`, {
        codecRef: { codecId: 'sql/varchar@1', typeParams: { length } },
      });
    const sql = (id: string, label: string, statement: string, check: string) =>
      rawSql({
        id,
        label,
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [{ description: label, sql: statement }],
        postcheck: [{ description: label, sql: check }],
      });

    return [
      this.addColumn({ schema: 'public', table: 'DataShareRule', column: varchar('tag', 50) }),
      this.addColumn({ schema: 'public', table: 'MonthlyBudget', column: varchar('tag', 50) }),
      this.addColumn({ schema: 'public', table: 'TagAssignment', column: varchar('tag', 50) }),
      this.addColumn({ schema: 'public', table: 'TagAssignment', column: varchar('userId', 36) }),
      sql(
        'tags.copyNames',
        'Copy each tag name onto the rows that referenced the tag',
        `-- The ownership guard sees the new userId column as an owner change; this backfill only copies the former owner.
SELECT set_config('zaimu.account_transfer','on',true);
UPDATE public."TagAssignment" assignment SET "tag"=category."name", "userId"=category."userId" FROM public."Category" category WHERE category."id"=assignment."categoryId";
UPDATE public."MonthlyBudget" budget SET "tag"=category."name" FROM public."Category" category WHERE category."id"=budget."categoryId";
UPDATE public."DataShareRule" rule SET "tag"=category."name" FROM public."Category" category WHERE category."id"=rule."categoryId";
-- Subtags no longer exist: a rule that shared a tag keeps sharing the names of its former descendants.
INSERT INTO public."DataShareRule" ("id","shareId","scope","tag","permission")
SELECT public.cuid2(), rule."shareId", 'TAG', descendant."name", rule."permission"
FROM public."DataShareRule" rule
JOIN LATERAL (
 WITH RECURSIVE tree AS (
  SELECT child."id", child."name" FROM public."Category" child WHERE child."parentId"=rule."categoryId"
  UNION
  SELECT next."id", next."name" FROM public."Category" next JOIN tree ON next."parentId"=tree."id"
 ) SELECT DISTINCT "name" FROM tree
) descendant ON true
WHERE rule."scope"='TAG' AND rule."categoryId" IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM public."DataShareRule" same WHERE same."shareId"=rule."shareId" AND same."scope"='TAG' AND same."tag"=descendant."name");
SELECT set_config('zaimu.account_transfer','off',true);`,
        `SELECT NOT EXISTS (SELECT 1 FROM public."TagAssignment" WHERE "tag" IS NULL OR "userId" IS NULL) AS result`,
      ),
      this.dropConstraint({
        schema: 'public',
        table: 'MonthlyBudget',
        constraint: 'MonthlyBudget_categoryId_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'TagAssignment',
        constraint: 'TagAssignment_categoryId_fkey',
        kind: 'foreignKey',
      }),
      this.dropColumn({ schema: 'public', table: 'DataShareRule', column: 'categoryId' }),
      this.dropIndex({
        schema: 'public',
        table: 'MonthlyBudget',
        index: 'MonthlyBudget_categoryId_idx',
      }),
      this.dropColumn({ schema: 'public', table: 'MonthlyBudget', column: 'categoryId' }),
      this.dropTable({ schema: 'public', table: 'Category' }),
      this.dropIndex({
        schema: 'public',
        table: 'TagAssignment',
        index: 'TagAssignment_categoryId_entityType_entityId_key',
      }),
      this.dropColumn({ schema: 'public', table: 'TagAssignment', column: 'categoryId' }),
      this.setNotNull({ schema: 'public', table: 'TagAssignment', column: 'tag' }),
      this.setNotNull({ schema: 'public', table: 'TagAssignment', column: 'userId' }),
      this.createIndex({
        schema: 'public',
        table: 'MonthlyBudget',
        index: 'MonthlyBudget_userId_tag_idx',
        columns: ['userId', 'tag'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'TagAssignment',
        index: 'TagAssignment_userId_tag_entityType_entityId_key',
        columns: ['userId', 'tag', 'entityType', 'entityId'],
        extras: { unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'TagAssignment',
        foreignKey: {
          name: 'TagAssignment_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      rawSql({
        id: 'tags.textSharing',
        label: 'Match shared tags, budgets and assignments by tag text',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [],
        execute: [{ description: 'Replace the tag constraints and sharing functions', sql: readFileSync(new URL('./tags.sql', import.meta.url), 'utf8') }],
        postcheck: [{ description: 'Tag sharing function returns tag text', sql: `SELECT COALESCE(pg_get_function_result(to_regprocedure('public.zaimu_shared_tags(text)')) LIKE '%"tag" text%', false) AS result` }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
