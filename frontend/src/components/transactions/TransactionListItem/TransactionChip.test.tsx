import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TransactionChip } from "./TransactionChip";

for (const glass of [false, true]) {
	test(`transaction metadata renders without recursion in ${glass ? "statement" : "default"} rows`, () => {
		const html = renderToStaticMarkup(
			<TransactionChip glass={glass}>
				<span>Conta</span> Nubank <span>Compartilhada com Ana</span>
			</TransactionChip>,
		);
		for (const text of ["Conta", "Nubank", "Compartilhada com Ana"]) expect(html).toContain(text);
	});
}
