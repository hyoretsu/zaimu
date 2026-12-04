import { expect, test } from "bun:test";
import { ctcDecode } from "./recognition";

const dictionary = ["a", "b", "c"];

// Classes: 0 blank, 1-3 dictionary, 4 space.
const steps = (...best: number[]) =>
	Float32Array.from(
		best.flatMap(index => Array.from({ length: 5 }, (_, column) => (column === index ? 1 : 0))),
	);

test("collapses repeats, drops blanks and maps the last class to a space", () => {
	expect(ctcDecode(steps(1, 1, 0, 1, 4, 3, 3), 7, 5, dictionary)).toBe("aa c");
});

test("reads nothing from blanks only", () => {
	expect(ctcDecode(steps(0, 0), 2, 5, dictionary)).toBe("");
});
