import { describe, expect, test } from "bun:test";
import { stackOrder } from "./card-stack";

describe("stackOrder", () => {
	test("is empty without cards", () => {
		expect(stackOrder(0, 0)).toEqual([]);
	});

	test("shows every card of a small wallet with the focused one in front", () => {
		expect(stackOrder(3, 0)).toEqual([1, 2, 0]);
		expect(stackOrder(3, 1)).toEqual([0, 2, 1]);
		expect(stackOrder(5, 4)).toEqual([0, 1, 2, 3, 4]);
	});

	test("shows the focused card and the next ones of a large wallet, wrapping around", () => {
		expect(stackOrder(12, 0)).toEqual([4, 3, 2, 1, 0]);
		expect(stackOrder(12, 10)).toEqual([2, 1, 0, 11, 10]);
	});

	test("clamps a focus past the wallet to its last card", () => {
		expect(stackOrder(2, 7)).toEqual([0, 1]);
	});
});
