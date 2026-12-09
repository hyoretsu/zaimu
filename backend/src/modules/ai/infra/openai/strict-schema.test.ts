import { describe, expect, test } from "bun:test";
import { t } from "elysia";
import { fromStrictData, toStrictJsonSchema } from "./strict-schema";

const Schema = t.Object({
	kind: t.Union([t.Literal("A"), t.Literal("B")]),
	nested: t.Object({ note: t.Optional(t.String({ maxLength: 5 })) }),
	tags: t.Array(t.String({ minLength: 1 })),
});

describe("strict JSON schema", () => {
	test("closes objects, requires every property and makes optionals nullable", () => {
		const schema = toStrictJsonSchema(Schema) as any;
		expect(schema.additionalProperties).toBe(false);
		expect(schema.required).toEqual(["kind", "nested", "tags"]);
		expect(schema.properties.nested.additionalProperties).toBe(false);
		expect(schema.properties.nested.required).toEqual(["note"]);
		expect(schema.properties.nested.properties.note.anyOf).toEqual([
			{ type: "string" },
			{ type: "null" },
		]);
		expect(schema.properties.tags.items).toEqual({ type: "string" });
		expect(schema.properties.kind.anyOf).toEqual([
			{ enum: ["A"], type: "string" },
			{ enum: ["B"], type: "string" },
		]);
	});

	test("drops nulls the original schema marks optional", () => {
		expect(fromStrictData(Schema, { kind: "A", nested: { note: null }, tags: [] })).toEqual({
			kind: "A",
			nested: {},
			tags: [],
		});
	});
});
