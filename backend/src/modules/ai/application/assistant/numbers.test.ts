import { describe, expect, test } from "bun:test";
import { collectAllowedNumbers, unsupportedNumbers } from "./numbers";

const check = (answer: string, ...sources: unknown[]) =>
	unsupportedNumbers(answer, collectAllowedNumbers(sources));

describe("unsupportedNumbers", () => {
	test("accepts pt-BR and en-US notation of numbers present in the results", () => {
		expect(check("Você gastou R$ 1.234,56.", { expenses: 1234.56 })).toEqual([]);
		expect(check("Total: 1,234.56", { expenses: 1234.56 })).toEqual([]);
		expect(check("Gastou R$ 50,00", { amount: "-50.00" })).toEqual([]);
		expect(check("Taxa de 12,5%", { rate: 12.5 })).toEqual([]);
	});

	test("reads an ambiguous thousands/decimal token either way", () => {
		expect(check("R$ 1.234", { total: 1234 })).toEqual([]);
		expect(check("1.234", { total: 1.234 })).toEqual([]);
	});

	test("matches dates in either notation", () => {
		expect(check("Vence em 10/12/2026", { dueDate: "2026-12-10" })).toEqual([]);
	});

	test("rejects numbers absent from the results (computed or invented)", () => {
		expect(check("Gastou R$ 300,00 e R$ 20,00", { a: 100, b: 200 })).toEqual(["300,00", "20,00"]);
	});

	test("ignores list markers and accepts numbers the user wrote", () => {
		expect(check("1. Mercado\n2) Padaria", {})).toEqual([]);
		expect(check("Nos últimos 3 meses", {}, "últimos 3 meses")).toEqual([]);
	});
});
