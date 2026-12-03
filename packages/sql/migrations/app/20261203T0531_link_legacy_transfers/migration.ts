#!/usr/bin/env -S node
import type {
  Contract as End,
  Contract as Start,
} from '../../snapshots/7a768887a7bdd10c5b83a642019a6683531dbecddbaa87c631415839e50c3cd7/contract';
import endContract from '../../snapshots/7a768887a7bdd10c5b83a642019a6683531dbecddbaa87c631415839e50c3cd7/contract.json' with { type: 'json' };
import startContract from '../../snapshots/7a768887a7bdd10c5b83a642019a6683531dbecddbaa87c631415839e50c3cd7/contract.json' with { type: 'json' };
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
