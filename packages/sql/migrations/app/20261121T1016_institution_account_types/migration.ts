#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/c7070db36103efdcb410f733a506ca621e853b1ccfd1440d79fdc489dcdcfebf/contract';
import startContract from '../../snapshots/c7070db36103efdcb410f733a506ca621e853b1ccfd1440d79fdc489dcdcfebf/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/738fe1b96837b2fd7635b9039e98ac2688d41bd79ffee4c7737decd929b3b546/contract';
import endContract from '../../snapshots/738fe1b96837b2fd7635b9039e98ac2688d41bd79ffee4c7737decd929b3b546/contract.json' with { type: 'json' };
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
