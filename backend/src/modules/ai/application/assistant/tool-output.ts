import { redact } from "../../domain/redact";

/** Rows any single tool may return. */
export const MAX_TOOL_ROWS = 30;
/** Serialized size cap of one tool result (rough token budget: ~4 chars per token). */
export const MAX_TOOL_OUTPUT_CHARS = 16_000;

/**
 * Tool results reach the model without passing through the gateway's redaction, so every string is masked here
 * (CPF/CNPJ, e-mail, phone, Pix keys, account/card numbers) on top of the explicit field allow-lists.
 */
export const sanitize = <T>(value: T): T => {
	if (typeof value === "string") return redact(value) as T;
	if (Array.isArray(value)) return value.map(sanitize) as T;
	if (value && typeof value === "object")
		return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitize(item)])) as T;
	return value;
};

/** Drops trailing rows until the serialized result fits the budget, flagging the truncation. */
export const fitRows = <Row>(rows: Row[], extra: Record<string, unknown> = {}) => {
	let kept = rows.slice(0, MAX_TOOL_ROWS);
	const build = () => ({
		...extra,
		count: kept.length,
		rows: kept,
		truncated: kept.length < rows.length,
	});
	while (kept.length > 1 && JSON.stringify(build()).length > MAX_TOOL_OUTPUT_CHARS)
		kept = kept.slice(0, Math.max(1, Math.floor(kept.length * 0.7)));
	return sanitize(build());
};

export const pickFields = (source: unknown, keys: string[]) => {
	const record = (source ?? {}) as Record<string, unknown>;
	return Object.fromEntries(keys.filter(key => record[key] != null).map(key => [key, record[key]]));
};
