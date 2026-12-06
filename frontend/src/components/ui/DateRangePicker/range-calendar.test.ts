import { describe, expect, test } from "bun:test";
import { dayKey, makeDate, pickDate, presetRanges, summarizeRange } from "./range-calendar";

describe("pickDate", () => {
	test("starts then ends a range", () => {
		const first = pickDate({ end: null, start: null }, makeDate(2026, 11, 10));
		expect(first.end).toBeNull();
		const second = pickDate(first, makeDate(2026, 11, 20));
		expect(dayKey(second.start!)).toBe(dayKey(makeDate(2026, 11, 10)));
		expect(dayKey(second.end!)).toBe(dayKey(makeDate(2026, 11, 20)));
	});

	test("swaps when the second date is earlier and restarts after a full range", () => {
		const swapped = pickDate({ end: null, start: makeDate(2026, 11, 20) }, makeDate(2026, 11, 5));
		expect(dayKey(swapped.start!)).toBe(dayKey(makeDate(2026, 11, 5)));
		expect(dayKey(swapped.end!)).toBe(dayKey(makeDate(2026, 11, 20)));
		expect(pickDate(swapped, makeDate(2026, 11, 1)).end).toBeNull();
	});
});

describe("summarizeRange", () => {
	test("describes empty, partial and complete ranges", () => {
		expect(summarizeRange({ end: null, start: null }).label).toBe("Nenhum período");
		expect(summarizeRange({ end: null, start: makeDate(2026, 11, 5) }).hint).toBe(
			"Selecione a data final",
		);
		const full = summarizeRange({ end: makeDate(2026, 11, 7), start: makeDate(2026, 11, 1) });
		expect(full.label).toBe("1 dez – 7 dez 2026");
		expect(full.hint).toBe("7 dias");
	});
});

describe("presetRanges", () => {
	test("covers the month presets", () => {
		const presets = presetRanges(makeDate(2026, 11, 6));
		const month = presets.find(preset => preset.label === "Este mês")!;
		expect(dayKey(month.end)).toBe(dayKey(makeDate(2026, 11, 31)));
		const last = presets.find(preset => preset.label === "Mês passado")!;
		expect(dayKey(last.start)).toBe(dayKey(makeDate(2026, 10, 1)));
	});
});
