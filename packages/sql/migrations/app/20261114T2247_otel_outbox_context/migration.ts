#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/e3fee7e12669d11b7f83e16a06a81d8dede880071dd6c3ebb1690182248503fb/contract';
import startContract from '../../snapshots/e3fee7e12669d11b7f83e16a06a81d8dede880071dd6c3ebb1690182248503fb/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/3af1a2601f67e50aefd081419667164237a5636b91cafd73517fea72ff7532f4/contract';
import endContract from '../../snapshots/3af1a2601f67e50aefd081419667164237a5636b91cafd73517fea72ff7532f4/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'OutboxEvent',
        column: col('telemetryContext', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
