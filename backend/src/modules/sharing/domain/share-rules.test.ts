import { describe, expect, test } from "bun:test";
import { normalizeShareRules } from "./share-rules";

describe("normalizeShareRules", () => {
	test("keeps only the target of each scope and lets EDIT win over duplicates", () => {
		expect(
			normalizeShareRules([
				{ categoryId: "tag", permission: "VIEW", resourceType: "LOANS", scope: "TAG" },
				{ categoryId: "tag", permission: "EDIT", scope: "TAG" },
				{ categoryId: "tag", permission: "VIEW", scope: "TAG" },
				{ institutionId: "bank", permission: "VIEW", scope: "ALL" },
			]),
		).toEqual([
			{
				categoryId: "tag",
				entityId: null,
				entityType: null,
				institutionId: null,
				permission: "EDIT",
				resourceType: null,
				scope: "TAG",
			},
			{
				categoryId: null,
				entityId: null,
				entityType: null,
				institutionId: null,
				permission: "VIEW",
				resourceType: null,
				scope: "ALL",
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
