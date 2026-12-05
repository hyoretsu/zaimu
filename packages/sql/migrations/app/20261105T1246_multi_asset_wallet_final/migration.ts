#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/4046328b2109a186b7ed3c76c7cca7762d7cbbd7694eb978805c0d0ecbfa0a3e/contract';
import startContract from '../../snapshots/4046328b2109a186b7ed3c76c7cca7762d7cbbd7694eb978805c0d0ecbfa0a3e/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/434e1674dcd86f89d6072942e6b4acf5e4ffe1b28c78a33d840d57a0f204cd1a/contract';
import endContract from '../../snapshots/434e1674dcd86f89d6072942e6b4acf5e4ffe1b28c78a33d840d57a0f204cd1a/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [rawSql({
      id: 'multiAssetWallet.cutover',
      invariantId: 'multiAssetWallet.explicitDenominations.v1',
      label: 'Preserve native amounts and historical denominations in per-asset holdings',
      operationClass: 'data', target: { id: 'postgres' }, precheck: [],
      execute: [{ description: 'Transactional native asset cutover', sql: readFileSync(new URL('./cutover.sql', import.meta.url), 'utf8') }],
      postcheck: [{ description: 'Scalar account fields removed and asset holdings available', sql: `SELECT to_regclass('public."FinancialAccountAsset"') IS NOT NULL AND to_regclass('public."AssetQuoteSnapshot"') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='FinancialAccount' AND column_name IN ('currency','balance')) AS result` }],
    })];
  }
}

MigrationCLI.run(import.meta.url, M);
