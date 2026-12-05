#!/usr/bin/env -S node
import { Migration, MigrationCLI } from "@prisma/orm-postgres/migration";
import type { Contract as Start } from "../../snapshots/efa9ac37046994263795de8b02599b36361f986220f5132e6253c3b902770efd/contract";
import startContract from "../../snapshots/efa9ac37046994263795de8b02599b36361f986220f5132e6253c3b902770efd/contract.json" with { type: "json" };
import type { Contract as End } from "../../snapshots/44e987881377f1c9a2e87a04801011234c4f4ae0fed54acc0bd56e792437c246/contract";
import endContract from "../../snapshots/44e987881377f1c9a2e87a04801011234c4f4ae0fed54acc0bd56e792437c246/contract.json" with { type: "json" };

export default class M extends Migration<Start, End> {
	override readonly startContractJson = startContract;
	override readonly endContractJson = endContract;

	override get operations() {
		return [
			this.addNativeEnumValue({
				schema: "public",
				typeName: "TransactionImportProvider",
				value: "BANCO_PAN",
			}),
		];
	}
}

MigrationCLI.run(import.meta.url, M);
