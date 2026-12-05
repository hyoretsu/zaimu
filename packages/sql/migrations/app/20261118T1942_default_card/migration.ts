#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/412e05cb4809390d2478e8c196458461a26d8aed92c063fdc3943bf5d98fd9fc/contract';
import endContract from '../../snapshots/412e05cb4809390d2478e8c196458461a26d8aed92c063fdc3943bf5d98fd9fc/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/7546754d011cecead96d7050f942cd6a9eae7c0faa7eeabd7ed1a880acda9a33/contract';
import startContract from '../../snapshots/7546754d011cecead96d7050f942cd6a9eae7c0faa7eeabd7ed1a880acda9a33/contract.json' with { type: 'json' };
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
