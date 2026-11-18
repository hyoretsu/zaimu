#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/044fa2b794e3c014f49fe648fc85519b524480f93dd0c21c49f4ea6eb8f77432/contract';
import endContract from '../../snapshots/044fa2b794e3c014f49fe648fc85519b524480f93dd0c21c49f4ea6eb8f77432/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/b52110d335bdb5161cb6adab76fa7872ed63c8da2db994c6caf13520dd83d5b7/contract';
import startContract from '../../snapshots/b52110d335bdb5161cb6adab76fa7872ed63c8da2db994c6caf13520dd83d5b7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'FinancialAccount',
        column: col('isDefaultCard', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
