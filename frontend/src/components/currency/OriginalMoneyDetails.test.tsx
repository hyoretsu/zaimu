import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MoneyFees } from "./MoneyFees";
import { OriginalMoneyDetails } from "./OriginalMoneyDetails";

test("same-currency transactions hide redundant original amounts", () => {
	expect(
		renderToStaticMarkup(
			<OriginalMoneyDetails bookingCurrency="BRL" currency="BRL" originalAmount={95.99} />,
		),
	).toBe("");
});

test("currency conversion preserves original amount even at equal nominal values", () => {
	const html = renderToStaticMarkup(
		<OriginalMoneyDetails bookingCurrency="BRL" currency="USD" originalAmount={20} />,
	);
	expect(html).not.toContain("Valor original");
	expect(html).toContain("US$");
});

test("same-currency fees keep the original amount hidden and show fee details separately", () => {
	expect(
		renderToStaticMarkup(
			<OriginalMoneyDetails bookingCurrency="BRL" currency="BRL" originalAmount={100} />,
		),
	).toBe("");
	expect(
		renderToStaticMarkup(
			<MoneyFees currency="BRL" fees={[{ amount: 3.5, name: "IOF", type: "PERCENTAGE" }]} />,
		),
	).toContain("IOF: 3,5%");
});
