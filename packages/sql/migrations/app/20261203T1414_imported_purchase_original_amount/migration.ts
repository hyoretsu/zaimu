#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/f77b153a45ff493473480abea2e5b28b7a46df57746af1b66a056cc6b6f48176/contract';
import endContract from '../../snapshots/f77b153a45ff493473480abea2e5b28b7a46df57746af1b66a056cc6b6f48176/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/5278afb3ed95dc3c12e173b4f79d7ccc4ee34c97d27c7a97cf0abd91469d4582/contract';
import startContract from '../../snapshots/5278afb3ed95dc3c12e173b4f79d7ccc4ee34c97d27c7a97cf0abd91469d4582/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'CreditCardImportItem',
        column: col('originalAmount', 'numeric(20,6)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 20, scale: 6 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
