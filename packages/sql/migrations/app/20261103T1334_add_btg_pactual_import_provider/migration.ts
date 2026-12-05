#!/usr/bin/env -S node
import { Migration, MigrationCLI } from "@prisma/orm-postgres/migration";
import type { Contract as Start } from "../../snapshots/44e987881377f1c9a2e87a04801011234c4f4ae0fed54acc0bd56e792437c246/contract";
import startContract from "../../snapshots/44e987881377f1c9a2e87a04801011234c4f4ae0fed54acc0bd56e792437c246/contract.json" with { type: "json" };
import type { Contract as End } from "../../snapshots/366f7960c0cf6010f1653057b21205c600c7c07d461bca0907d9e5fe1844b3c6/contract";
import endContract from "../../snapshots/366f7960c0cf6010f1653057b21205c600c7c07d461bca0907d9e5fe1844b3c6/contract.json" with { type: "json" };

export default class M extends Migration<Start, End> {
	override readonly startContractJson = startContract;
	override readonly endContractJson = endContract;

	override get operations() {
		return [
			this.addNativeEnumValue({
				schema: "public",
				typeName: "TransactionImportProvider",
				value: "BTG_PACTUAL",
			}),
		];
	}
}

MigrationCLI.run(import.meta.url, M);
