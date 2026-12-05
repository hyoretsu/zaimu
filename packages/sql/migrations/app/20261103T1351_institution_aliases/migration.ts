#!/usr/bin/env -S node
import { col, lit, Migration, MigrationCLI, sql } from "@prisma/orm-postgres/migration";
import type { Contract as End } from "../../snapshots/f0901747af5f4e41d79d46481f07ff6a6cb2906cf353295d80c915d77e999f22/contract";
import endContract from "../../snapshots/f0901747af5f4e41d79d46481f07ff6a6cb2906cf353295d80c915d77e999f22/contract.json" with { type: "json" };
import type { Contract as Start } from "../../snapshots/366f7960c0cf6010f1653057b21205c600c7c07d461bca0907d9e5fe1844b3c6/contract";
import startContract from "../../snapshots/366f7960c0cf6010f1653057b21205c600c7c07d461bca0907d9e5fe1844b3c6/contract.json" with { type: "json" };

export default class M extends Migration<Start, End> {
	override readonly startContractJson = startContract;
	override readonly endContractJson = endContract;

	override get operations() {
		return [
			this.addColumn({
				column: col("aliases", "character varying(100)[]", {
					codecRef: { codecId: "sql/varchar@1", many: true, typeParams: { length: 100 } },
					default: lit([]),
					notNull: true,
				}),
				schema: "public",
				table: "FinancialInstitution",
			}),
			this.addCheckConstraint({
				constraint: "FinancialInstitution_aliases_elem_not_null_3676266c",
				expression: sql`array_position("aliases", NULL) IS NULL`,
				schema: "public",
				table: "FinancialInstitution",
			}),
		];
	}
}

MigrationCLI.run(import.meta.url, M);
