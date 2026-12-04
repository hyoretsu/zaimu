import { expect, test } from "bun:test";
import { boxesToLines } from "./lines";

const box = (text: string, left: number, top: number, width = 50, height = 12) => ({
	bottom: top + height,
	left,
	right: left + width,
	text,
	top,
});

test("joins table cells of the same row left to right and keeps rows in reading order", () => {
	expect(
		boxesToLines([
			box("R$ 9,95", 300, 102),
			box("PG *AGENCIA", 60, 100),
			box("08/01", 0, 101),
			box("12/01", 0, 140),
			box("R$ 296,05", 300, 141),
			box("Parcela 1 de 12", 180, 100),
		]),
	).toEqual(["08/01 PG *AGENCIA Parcela 1 de 12 R$ 9,95", "12/01 R$ 296,05"]);
});

test("keeps boxes of different rows apart and drops empty text", () => {
	expect(boxesToLines([box("A", 0, 0), box(" ", 60, 0), box("B", 0, 30)])).toEqual(["A", "B"]);
});
