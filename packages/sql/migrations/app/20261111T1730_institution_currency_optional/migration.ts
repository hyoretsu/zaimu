#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/eda32232159ab1145f6353f62cad4135a0fb6c156f28ed766b6186ceffb3041d/contract';
import startContract from '../../snapshots/eda32232159ab1145f6353f62cad4135a0fb6c156f28ed766b6186ceffb3041d/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a25d20de6d23de3f0e76da0d0aa89163c1cf29ad87ecab74c001a70a9fe25f7a/contract';
import endContract from '../../snapshots/a25d20de6d23de3f0e76da0d0aa89163c1cf29ad87ecab74c001a70a9fe25f7a/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropDefault({ schema: 'public', table: 'FinancialInstitution', column: 'currency' }),
      this.dropNotNull({ schema: 'public', table: 'FinancialInstitution', column: 'currency' }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
