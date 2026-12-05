#!/usr/bin/env -S node
import type {
  Contract as End,
  Contract as Start,
} from '../../snapshots/5278afb3ed95dc3c12e173b4f79d7ccc4ee34c97d27c7a97cf0abd91469d4582/contract';
import endContract from '../../snapshots/5278afb3ed95dc3c12e173b4f79d7ccc4ee34c97d27c7a97cf0abd91469d4582/contract.json' with { type: 'json' };
import startContract from '../../snapshots/5278afb3ed95dc3c12e173b4f79d7ccc4ee34c97d27c7a97cf0abd91469d4582/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';
import { readFileSync } from 'node:fs';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      rawSql({
        id: 'transfers.linkLegacyPairs',
        invariantId: 'transfers.linkLegacyPairs.v1',
        label: 'Link the two one-sided rows of transfers between people accepted before rows were linked',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [{ description: 'Link each unambiguous pair of one-sided transfers by accounts, date and time', sql: readFileSync(new URL('./link.sql', import.meta.url), 'utf8') }],
        postcheck: [],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
