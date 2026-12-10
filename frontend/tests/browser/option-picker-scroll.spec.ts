import { expect, type Page, test } from "@playwright/test";

async function scrollToLastOption(page: Page) {
	const last = page.getByRole("option").last();
	await expect
		.poll(() =>
			last.evaluate(element => {
				const viewport = element.closest<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
				viewport.scrollTop = viewport.scrollHeight;
				const item = element.getBoundingClientRect();
				const bounds = viewport.getBoundingClientRect();
				const panel = element.closest('[data-slot="popover-content"]')!.getBoundingClientRect();
				return (
					item.top >= Math.max(bounds.top, panel.top) - 1 &&
					item.bottom <= Math.min(bounds.bottom, panel.bottom) + 1
				);
			}),
		)
		.toBe(true);
	return last;
}

for (const viewport of [
	{ height: 900, width: 1440 },
	{ height: 844, width: 390 },
	{ height: 360, width: 390 },
]) {
	for (const kind of ["search", "plain", "currency"]) {
		test(`last ${kind} option stays reachable at ${viewport.width}x${viewport.height}`, async ({
			page,
			baseURL,
		}) => {
			await page.setViewportSize(viewport);
			await page.route("**/*", route =>
				new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort(),
			);
			await page.goto(`/tests/browser/fixtures/option-picker-scroll.html?${kind}`);
			const trigger = page.getByRole("button", {
				exact: true,
				name: kind === "currency" ? "Moeda: BRL" : "Instituição",
			});
			await trigger.click();
			const last = await scrollToLastOption(page);
			await page.screenshot({
				animations: "disabled",
				path: `/tmp/zaimu-picker-${viewport.width}x${viewport.height}-${kind}.png`,
			});
			await last.click();
			await expect(page.getByTestId("value")).toHaveText(kind === "currency" ? "MXN" : "Will Bank");
			if (kind === "search") {
				await trigger.click();
				await page.getByRole("textbox", { name: "Buscar instituição" }).fill("will");
				await expect(page.getByRole("option")).toHaveCount(1);
				await page.screenshot({
					animations: "disabled",
					path: `/tmp/zaimu-picker-${viewport.width}x${viewport.height}-filtered.png`,
				});
				await page.getByRole("option").focus();
				await page.keyboard.press("Enter");
				await expect(page.getByRole("listbox")).toHaveCount(0);
			}
		});
	}
}
