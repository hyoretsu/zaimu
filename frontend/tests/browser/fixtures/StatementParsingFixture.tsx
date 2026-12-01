import { createRoot } from "react-dom/client";
import { parseStatementPdf } from "@/lib/statement-parsing/parse-statement-pdf";
import { runConcurrently } from "@/lib/statement-parsing/run-concurrently";

function StatementParsingFixture() {
	return (
		<main>
			<input
				multiple
				onChange={async event => {
					const files = [...(event.currentTarget.files ?? [])];
					const output = document.getElementById("output")!;
					output.textContent = "";
					const settled = await Promise.allSettled(
						runConcurrently(files, 3, file =>
							parseStatementPdf(
								file,
								new URLSearchParams(location.search).get("provider") === "MERCADO_PAGO"
									? "MERCADO_PAGO"
									: "NUBANK",
							),
						),
					);
					output.textContent = JSON.stringify(
						settled.map(item =>
							item.status === "fulfilled"
								? {
										amounts: item.value.purchases.map(
											purchase => purchase.installmentAmount,
										),
										dueDate: item.value.dueDate,
										purchases: item.value.purchases.length,
									}
								: { error: String(item.reason?.message ?? item.reason) },
						),
					);
				}}
				type="file"
			/>
			<pre id="output" />
		</main>
	);
}

createRoot(document.getElementById("root")!).render(<StatementParsingFixture />);
