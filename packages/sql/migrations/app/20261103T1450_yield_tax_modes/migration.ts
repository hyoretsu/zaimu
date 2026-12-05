#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/f0901747af5f4e41d79d46481f07ff6a6cb2906cf353295d80c915d77e999f22/contract';
import startContract from '../../snapshots/f0901747af5f4e41d79d46481f07ff6a6cb2906cf353295d80c915d77e999f22/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/4046328b2109a186b7ed3c76c7cca7762d7cbbd7694eb978805c0d0ecbfa0a3e/contract';
import endContract from '../../snapshots/4046328b2109a186b7ed3c76c7cca7762d7cbbd7694eb978805c0d0ecbfa0a3e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'FinancialAccount',
        column: col('yieldTaxModes', 'json', { codecRef: { codecId: 'pg/json@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinancialAccountYieldRateHistory',
        column: col('yieldTaxModes', 'json', { codecRef: { codecId: 'pg/json@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'FinancialInstitutionYieldPolicy',
        column: col('yieldTaxModes', 'json', { codecRef: { codecId: 'pg/json@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
