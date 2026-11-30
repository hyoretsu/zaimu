#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1855a9c93fb661dff9229240c4feb35b8c562045edda1a4df69172eb6b2a9fdf/contract';
import startContract from '../../snapshots/1855a9c93fb661dff9229240c4feb35b8c562045edda1a4df69172eb6b2a9fdf/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/2d1c5310171f16b38afd3749ffcf2b0d4700c9d36c8df394480a8b9500432b1d/contract';
import endContract from '../../snapshots/2d1c5310171f16b38afd3749ffcf2b0d4700c9d36c8df394480a8b9500432b1d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      ...this.renameTable({ schema: 'public', table: 'OpenFinanceConfig', to: 'BankSyncConfig' }),
      ...this.renameTable({
        schema: 'public',
        table: 'OpenFinanceConnection',
        to: 'BankSyncConnection',
      }),
      ...this.renameTable({ schema: 'public', table: 'OpenFinanceBinding', to: 'BankSyncBinding' }),
      ...this.renameTable({ schema: 'public', table: 'OpenFinanceRun', to: 'BankSyncRun' }),
      ...this.renameTable({ schema: 'public', table: 'OpenFinanceRecord', to: 'BankSyncRecord' }),
      ...this.renameTable({
        schema: 'public',
        table: 'OpenFinanceIdentity',
        to: 'BankSyncIdentity',
      }),
      ...this.renameColumn({
        schema: 'public',
        table: 'BankSyncConnection',
        column: 'itemId',
        to: 'externalId',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'BankSyncBinding',
        index: 'OpenFinanceBinding_connection_account_key',
      }),
      this.dropColumn({
        schema: 'public',
        table: 'BankSyncConfig',
        column: 'encryptedCredentials',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'BankSyncConnection',
        index: 'OpenFinanceConnection_user_item_key',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'BankSyncRecord',
        index: 'OpenFinanceRecord_identity_key',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'BankSyncRun',
        index: 'OpenFinanceRun_user_started_idx',
      }),
      this.addColumn({
        schema: 'public',
        table: 'BankSyncConnection',
        column: col('institutionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'BankSyncRun',
        column: col('scope', 'json', { codecRef: { codecId: 'pg/json@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'BankSyncConnection',
        column: col('provider', 'character varying(32)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 32 } },
        }),
      }),
      rawSql({
        id: 'bankSync.backfillProvider',
        label: 'Mark existing connections as created through the Polp provider',
        operationClass: 'data', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Backfill BankSyncConnection.provider', sql: `UPDATE public."BankSyncConnection" SET "provider"='POLP' WHERE "provider" IS NULL` }],
        postcheck: [{ description: 'Every connection has a provider', sql: `SELECT NOT EXISTS (SELECT 1 FROM public."BankSyncConnection" WHERE "provider" IS NULL) AS result` }],
      }),
      this.setNotNull({ schema: 'public', table: 'BankSyncConnection', column: 'provider' }),
      this.createIndex({
        schema: 'public',
        table: 'BankSyncBinding',
        index: 'BankSyncBinding_connection_account_key',
        columns: ['connectionId', 'remoteAccountId'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'BankSyncConnection',
        index: 'BankSyncConnection_provider_external_key',
        columns: ['provider', 'externalId'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'BankSyncRecord',
        index: 'BankSyncRecord_identity_key',
        columns: ['userId', 'remoteAccountId', 'identity'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'BankSyncRun',
        index: 'BankSyncRun_user_started_idx',
        columns: ['userId', 'startedAt'],
      }),
      rawSql({
        id: 'bankSync.recordOwner',
        label: 'Resolve BankSync rows through zaimu_record_owner',
        operationClass: 'data', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Replace zaimu_record_owner with the BankSync table names', sql: readFileSync(new URL('./record-owner.sql', import.meta.url), 'utf8') }],
        postcheck: [{ description: 'The function references the renamed tables', sql: `SELECT pg_get_functiondef('public.zaimu_record_owner(text,jsonb)'::regprocedure) LIKE '%BankSyncRecord%' AS result` }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
