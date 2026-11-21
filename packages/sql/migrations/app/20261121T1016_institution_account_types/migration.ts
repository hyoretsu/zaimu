#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/260e673775cee16f58fdf71fa3595e0c86334f656b28994f309dcd1fbde33cae/contract';
import startContract from '../../snapshots/260e673775cee16f58fdf71fa3595e0c86334f656b28994f309dcd1fbde33cae/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/4abad705f5f9f83160a70ecd2a8b6b333298aae017e0cad5918ca810ef2c191b/contract';
import endContract from '../../snapshots/4abad705f5f9f83160a70ecd2a8b6b333298aae017e0cad5918ca810ef2c191b/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'FinancialInstitution',
        column: col('accountTypes', 'character varying(16)[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 16 }, many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'FinancialInstitution',
        constraint: 'FinancialInstitution_accountTypes_elem_not_null_d2e16b89',
        expression: sql`array_position("accountTypes", NULL) IS NULL`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
