import "@/index.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { Tabs } from "@/components/ui/Tabs";
import { TooltipProvider } from "@/components/ui/Tooltip";
import type { CreditCard, CreditCardStatement } from "@/lib/api";
import { CreditCardStatementDetails } from "@/routes/credit-cards/components/CreditCardStatementDetails";
import { CreditCardStatementsDialog } from "@/routes/credit-cards/components/CreditCardStatementsDialog";
import { useAuthStore } from "@/stores/auth";

useAuthStore.setState({ isGuestMode: true });
const card = { access: "OWNER", currency: "BRL", id: "card" } as unknown as CreditCard;
const statement = {
	balanceAmount: 0,
	creditCardId: "card",
	dueDate: "2026-10-15",
	id: "2026-10",
	isPaid: false,
	paidAmount: 0,
	statementDate: "2026-10-05",
	totalAmount: 0,
} as CreditCardStatement;

function Fixture() {
	const [open, setOpen] = useState(false);
	const [statementsOpen, setStatementsOpen] = useState(false);
	return (
		<>
			<button onClick={() => setStatementsOpen(true)} type="button">
				Open statements
			</button>
			<CreditCardStatementsDialog
				card={statementsOpen ? card : null}
				onOpenChange={next => !next && setStatementsOpen(false)}
			/>
			<button onClick={() => setOpen(true)} type="button">
				Open real
			</button>
			<Dialog onOpenChange={setOpen} open={open}>
				<DialogContent className="sm:max-w-5xl">
					<DialogTitle>Real</DialogTitle>
					{open && (
						<Tabs value="2026-10">
							<CreditCardStatementDetails
								card={card}
								ignoreBefore={null}
								isEmptyCycle
								onAddPurchase={() => undefined}
								statement={statement}
							/>
						</Tabs>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
const root = createRootRoute({ component: Fixture });
const router = createRouter({
	history: createMemoryHistory({ initialEntries: ["/"] }),
	routeTree: root.addChildren([]),
});
createRoot(document.getElementById("root")!).render(
	<QueryClientProvider client={new QueryClient()}>
		<TooltipProvider>
			<RouterProvider router={router} />
		</TooltipProvider>
	</QueryClientProvider>,
);
