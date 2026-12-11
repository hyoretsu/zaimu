import { beforeEach, describe, expect, mock, test } from "bun:test";

const calls: [string, unknown][] = [];
mock.module("./toast", () => ({
	toast: {
		dismiss: (id: unknown) => calls.push(["dismiss", id]),
		error: (message: unknown) => calls.push(["error", message]),
		loading: (message: unknown) => {
			calls.push(["loading", message]);
			return "loading-id";
		},
		success: (message: unknown) => calls.push(["success", message]),
	},
}));

const { createYieldRecalculationToast, expectManualYieldRecalculation } =
	await import("./yield-recalculation-toast");

describe("createYieldRecalculationToast", () => {
	beforeEach(() => {
		calls.length = 0;
		for (const id of ["a", "b", "c"]) expectManualYieldRecalculation(id);
	});

	test("stays silent for recalculations nobody asked for", () => {
		const toast = createYieldRecalculationToast();
		toast.start("auto");
		toast.finish("auto");
		expect(calls).toEqual([]);
	});

	test("reports success once every started account finishes", () => {
		const toast = createYieldRecalculationToast();
		toast.start("a");
		toast.start("b");
		toast.finish("a");
		expect(calls.map(([kind]) => kind)).toEqual(["loading"]);
		toast.finish("b");
		expect(calls.map(([kind]) => kind)).toEqual(["loading", "dismiss", "success"]);
	});

	test("reports a failed recalculation as an error, not as recalculated", () => {
		const toast = createYieldRecalculationToast();
		toast.start("a");
		toast.fail("a");
		expect(calls).toEqual([
			["loading", "Recalculando rendimentos..."],
			["dismiss", "loading-id"],
			["error", "Não foi possível recalcular os rendimentos"],
		]);
	});

	test("reports an error when any account in the batch failed", () => {
		const toast = createYieldRecalculationToast();
		toast.start("a");
		toast.start("b");
		toast.fail("a");
		toast.finish("b");
		expect(calls.at(-1)?.[0]).toBe("error");
		toast.start("c");
		toast.finish("c");
		expect(calls.at(-1)?.[0]).toBe("success");
	});

	test("ignores endings of recalculations it never saw start", () => {
		const toast = createYieldRecalculationToast();
		toast.fail("a");
		toast.finish("b");
		expect(calls).toEqual([]);
	});
});
