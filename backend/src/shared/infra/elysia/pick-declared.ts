import type { TObject, TProperties } from "@sinclair/typebox";

/**
 * Keep only the properties a response contract declares. Routes whose handlers spread internal rows or
 * replay results would otherwise send every extra field, which no typed consumer can read.
 */
export function pickDeclared<S extends TProperties>(schema: TObject<S>) {
	const keys = Object.keys(schema.properties);
	return <T extends object>(value: T): { [K in Extract<keyof T, keyof S>]: T[K] } => {
		const result: Record<string, unknown> = {};
		for (const key of keys) if (key in value) result[key] = (value as Record<string, unknown>)[key];
		return result as { [K in Extract<keyof T, keyof S>]: T[K] };
	};
}
