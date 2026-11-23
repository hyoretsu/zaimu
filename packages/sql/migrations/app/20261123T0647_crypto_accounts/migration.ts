#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/05628f4cf0e1d154264744fd55aca062959536f842adf80028500cce0bd2ae57/contract';
import endContract from '../../snapshots/05628f4cf0e1d154264744fd55aca062959536f842adf80028500cce0bd2ae57/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/7956efbac8e0acd0d694e5353e5279d039d9a3f9139361e253fb2a9ccde291eb/contract';
import startContract from '../../snapshots/7956efbac8e0acd0d694e5353e5279d039d9a3f9139361e253fb2a9ccde291eb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, rawSql, sql } from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropIndex({
        schema: 'public',
        table: 'BalanceAdjustment',
        index: 'BalanceAdjustment_userId_account_date_key',
      }),
      this.createTable({
        schema: 'public',
        table: 'CryptoAccountHolding',
        columns: [
          col('assetCode', 'character varying(12)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 12 } },
          }),
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('financialAccountId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('networkId', 'character varying(36)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
          }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['financialAccountId', 'assetCode', 'networkId'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'BalanceAdjustment',
        column: col('networkId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Transaction',
        column: col('destinationNetworkId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Transaction',
        column: col('originNetworkId', 'character varying(36)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 36 } },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'BalanceAdjustment',
        index: 'BalanceAdjustment_networkId_idx_3898b184',
        columns: ['networkId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'BalanceAdjustment',
        index: 'BalanceAdjustment_userId_account_network_date_key',
        columns: ['userId', 'financialAccountId', 'assetCode', 'networkId', 'date'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoAccountHolding',
        index: 'CryptoAccountHolding_assetCode_idx_5ca58f33',
        columns: ['assetCode'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CryptoAccountHolding',
        index: 'CryptoAccountHolding_networkId_idx_3898b184',
        columns: ['networkId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'BalanceAdjustment',
        foreignKey: {
          name: 'BalanceAdjustment_network_fkey',
          columns: ['networkId'],
          references: { schema: 'public', table: 'CryptoNetwork', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoAccountHolding',
        foreignKey: {
          name: 'CryptoAccountHolding_account_fkey',
          columns: ['financialAccountId'],
          references: { schema: 'public', table: 'FinancialAccount', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoAccountHolding',
        foreignKey: {
          name: 'CryptoAccountHolding_asset_fkey',
          columns: ['assetCode'],
          references: { schema: 'public', table: 'Asset', columns: ['code'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CryptoAccountHolding',
        foreignKey: {
          name: 'CryptoAccountHolding_network_fkey',
          columns: ['networkId'],
          references: { schema: 'public', table: 'CryptoNetwork', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Transaction',
        foreignKey: {
          name: 'Transaction_destinationNetwork_fkey',
          columns: ['destinationNetworkId'],
          references: { schema: 'public', table: 'CryptoNetwork', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Transaction',
        foreignKey: {
          name: 'Transaction_originNetwork_fkey',
          columns: ['originNetworkId'],
          references: { schema: 'public', table: 'CryptoNetwork', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      rawSql({
        id: 'cryptoAccounts.cutover',
        invariantId: 'cryptoAccounts.networkKeyedHoldings.v1',
        label: 'Move crypto into CRYPTO accounts and key its balances by network',
        operationClass: 'data', target: { id: 'postgres' }, precheck: [],
        execute: [{ description: 'Transactional crypto account and network cutover', sql: readFileSync(new URL('./cutover.sql', import.meta.url), 'utf8') }],
        postcheck: [{ description: 'No crypto on fiat accounts and every crypto side has a network', sql: `SELECT NOT EXISTS (SELECT 1 FROM public."FinancialAccountAsset" holding JOIN public."Asset" asset ON asset."code"=holding."assetCode" WHERE asset."kind"='CRYPTO') AND NOT EXISTS (SELECT 1 FROM public."CryptoAccountHolding" holding JOIN public."FinancialAccount" account ON account."id"=holding."financialAccountId" WHERE account."type"::text<>'CRYPTO') AS result` }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
