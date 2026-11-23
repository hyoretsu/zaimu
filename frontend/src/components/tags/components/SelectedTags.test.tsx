import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SelectedTags } from "./SelectedTags";

test("selected tags render their own text", () => {
	const html = renderToStaticMarkup(<SelectedTags tags={["Viagem"]} />);
	expect(html).toContain("Viagem");
	expect(html).not.toContain("Selecione ou crie");
});
test("an empty selection renders the placeholder", () => {
	const html = renderToStaticMarkup(<SelectedTags tags={[]} />);
	expect(html).toContain("Selecione ou crie");
});
