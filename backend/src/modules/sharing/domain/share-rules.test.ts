import { describe, expect, test } from "bun:test";
import { normalizeShareRules } from "./share-rules";

describe("normalizeShareRules", () => {
	test("keeps only the target of each scope and lets EDIT win over duplicates", () => {
		expect(
			normalizeShareRules([
				{ permission: "VIEW", resourceType: "LOANS", scope: "TAG", tag: "tag" },
				{ permission: "EDIT", scope: "TAG", tag: "tag" },
				{ permission: "VIEW", scope: "TAG", tag: "tag" },
				{ institutionId: "bank", permission: "VIEW", scope: "ALL" },
			]),
		).toEqual([
			{
				entityId: null,
				entityType: null,
				institutionId: null,
				permission: "EDIT",
				resourceType: null,
				scope: "TAG",
				tag: "tag",
			},
			{
				entityId: null,
				entityType: null,
				institutionId: null,
				permission: "VIEW",
				resourceType: null,
				scope: "ALL",
				tag: null,
			},
		]);
	});

	test("rejects rules without their target", () => {
		expect(() =>
			normalizeShareRules([{ entityType: "LOAN", permission: "VIEW", scope: "ENTITY" }]),
		).toThrow("Regra de compartilhamento inválida.");
		expect(() => normalizeShareRules([{ permission: "VIEW", scope: "INSTITUTION" }])).toThrow();
	});
});
