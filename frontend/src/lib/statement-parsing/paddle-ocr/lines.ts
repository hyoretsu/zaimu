import type { TextBox } from "./image";

export interface RecognizedBox extends TextBox {
	text: string;
}

const sameLineOverlap = 0.5;

const verticalOverlap = (left: TextBox, right: TextBox) =>
	Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top);

/**
 * Rebuilds the reading lines of a page. Statements are tables, so the detector returns one box per cell;
 * boxes that share a baseline band are joined left to right with single spaces, which is how the PDF text
 * layer lays the same row out. Plain page OCR would instead read each column as a separate block.
 */
export function boxesToLines(boxes: readonly RecognizedBox[]) {
	const rows: RecognizedBox[][] = [];
	for (const box of [...boxes].sort((a, b) => a.top + a.bottom - (b.top + b.bottom))) {
		const row = rows.find(candidate => {
			const reference = candidate[0]!;
			const smaller = Math.min(reference.bottom - reference.top, box.bottom - box.top);
			return verticalOverlap(reference, box) > smaller * sameLineOverlap;
		});
		if (row) row.push(box);
		else rows.push([box]);
	}
	return rows
		.sort((a, b) => a[0]!.top - b[0]!.top)
		.map(row =>
			row
				.sort((a, b) => a.left - b.left)
				.map(box => box.text.trim())
				.filter(Boolean)
				.join(" "),
		)
		.filter(Boolean);
}
