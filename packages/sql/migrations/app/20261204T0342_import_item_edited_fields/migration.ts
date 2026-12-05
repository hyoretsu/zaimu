#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/f77b153a45ff493473480abea2e5b28b7a46df57746af1b66a056cc6b6f48176/contract';
import startContract from '../../snapshots/f77b153a45ff493473480abea2e5b28b7a46df57746af1b66a056cc6b6f48176/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/f12d2ac44bf618c868e30224355278539bb7c18f5156c05260bb2e1882f1fba1/contract';
import endContract from '../../snapshots/f12d2ac44bf618c868e30224355278539bb7c18f5156c05260bb2e1882f1fba1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'CreditCardImportItem',
        column: col('editedFields', 'json', {
          notNull: true,
          default: fn(sql`'[]'::json`),
          codecRef: { codecId: 'pg/json@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
