import type { TSchema } from "@sinclair/typebox";

type Json = Record<string, unknown>;

// Validation keywords unsupported (or partially supported) by strict structured outputs; the gateway
// revalidates the output against the original TypeBox schema, so dropping them loses no safety.
const dropped = new Set([
	"$id",
	"default",
	"examples",
	"format",
	"maxItems",
	"maxLength",
	"maximum",
	"minItems",
	"minLength",
	"minimum",
	"multipleOf",
	"pattern",
	"uniqueItems",
]);

const convert = (node: unknown): unknown => {
	if (Array.isArray(node)) return node.map(convert);
	if (typeof node !== "object" || node === null) return node;
	const source = node as Json;
	const result: Json = {};
	for (const [key, value] of Object.entries(source)) {
		if (dropped.has(key)) continue;
		if (key === "const") result.enum = [value];
		else if (key === "properties") result.properties = value;
		else result[key] = convert(value);
	}
	if (source.type === "object" && typeof source.properties === "object" && source.properties) {
		const properties = source.properties as Json;
		const required = new Set((source.required as string[] | undefined) ?? []);
		result.properties = Object.fromEntries(
			Object.entries(properties).map(([name, schema]) => {
				const converted = convert(schema);
				return [name, required.has(name) ? converted : { anyOf: [converted, { type: "null" }] }];
			}),
		);
		result.required = Object.keys(properties);
		result.additionalProperties = false;
	}
	return result;
};

/** TypeBox -> strict JSON Schema: additionalProperties:false, every property required, optional -> nullable. */
export const toStrictJsonSchema = (schema: TSchema): Json =>
	convert(JSON.parse(JSON.stringify(schema))) as Json;

/** Inverse of the optional -> nullable mapping: removes null-valued keys the original schema marked optional. */
export const fromStrictData = (schema: TSchema, data: unknown): unknown => {
	const node = schema as unknown as Json;
	if (Array.isArray(data)) {
		const items = node.items as TSchema | undefined;
		return items ? data.map(item => fromStrictData(items, item)) : data;
	}
	if (typeof data !== "object" || data === null) return data;
	const properties = node.properties as Record<string, TSchema> | undefined;
	if (!properties) return data;
	const required = new Set((node.required as string[] | undefined) ?? []);
	const result: Json = {};
	for (const [key, value] of Object.entries(data as Json)) {
		if (value === null && !required.has(key) && key in properties) continue;
		result[key] = properties[key] ? fromStrictData(properties[key], value) : value;
	}
	return result;
};
