import "@/index.css";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
	useLocation,
	useRouter,
} from "@tanstack/react-router";
import { Activity, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { LuPlus } from "react-icons/lu";
import { Dialog, DialogBody, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { FloatingActionMenu } from "@/components/ui/FloatingActionMenu";
import { PageActions } from "@/components/ui/PageActions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import { OverlaySelectors } from "./OverlaySelectors";

function OverlayDismissalFixture() {
	const pathname = useLocation().pathname;
	const router = useRouter();
	const [invoiceOpen, setInvoiceOpen] = useState(false);
	const [editing, setEditing] = useState(false);
	const [added, setAdded] = useState(0);
	const [cardId, setCardId] = useUrlModalSelection("card", ["statement"]);
	return (
		<>
			<button onClick={() => setCardId("1")} type="button">
				Open url invoice
			</button>
			<Dialog
				onOpenChange={open => !open && setCardId(null)}
				open={Boolean(cardId)}
				url={cardId ? { clear: ["statement"], parameter: "card", value: cardId } : undefined}
			>
				<DialogContent>
					{cardId && (
						<>
							<DialogTitle>Url invoice</DialogTitle>
							<div className="absolute right-3 bottom-3 z-10">
								<FloatingActionMenu
									actions={[
										{ icon: LuPlus, label: "Nova compra", onClick: () => undefined },
										{ icon: LuPlus, label: "Editar fatura", onClick: () => undefined },
									]}
								/>
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>
			<button
				className="relative z-[100]"
				onClick={() => router.history.push(pathname === "/" ? "/other" : "/")}
				type="button"
			>
				Navigate
			</button>
			<Activity mode={pathname === "/" ? "visible" : "hidden"}>
				<button onClick={() => setInvoiceOpen(true)} type="button">
					Open invoice
				</button>
				<Dialog onOpenChange={setInvoiceOpen} open={invoiceOpen}>
					<DialogContent>
						<DialogTitle>Invoice</DialogTitle>
						<button onClick={() => setEditing(true)} type="button">
							Edit purchase
						</button>
						<DialogBody className="h-32 shrink-0">
							<div className="h-[900px]">Scrollable invoice details</div>
						</DialogBody>
						<div className="absolute right-3 bottom-3 z-10">
							<FloatingActionMenu
								actions={[
									{ icon: LuPlus, label: "Nova compra", onClick: () => undefined },
									{ icon: LuPlus, label: "Editar fatura", onClick: () => undefined },
								]}
							/>
						</div>
						{editing && (
							<Dialog onOpenChange={setEditing} open={editing}>
								<DialogContent>
									<DialogTitle>Edit purchase</DialogTitle>
									<OverlaySelectors />
								</DialogContent>
							</Dialog>
						)}
					</DialogContent>
				</Dialog>
				<PageActions
					actions={[
						{ icon: LuPlus, label: "New purchase", onClick: () => setInvoiceOpen(true) },
						{ icon: LuPlus, label: "New card", onClick: () => undefined },
					]}
				/>
				<Popover>
					<PopoverTrigger>Open actions</PopoverTrigger>
					<PopoverContent>Screen actions</PopoverContent>
				</Popover>
			</Activity>
			<Activity mode={pathname === "/other" ? "visible" : "hidden"}>
				<p>Added: {added}</p>
				<PageActions
					actions={[
						{ icon: LuPlus, label: "Adicionar", onClick: () => setAdded(value => value + 1) },
					]}
				/>
			</Activity>
		</>
	);
}

const rootRoute = createRootRoute({ component: OverlayDismissalFixture });
const router = createRouter({
	history: createMemoryHistory({ initialEntries: ["/"] }),
	routeTree: rootRoute.addChildren([
		createRoute({ getParentRoute: () => rootRoute, path: "/" }),
		createRoute({ getParentRoute: () => rootRoute, path: "/other" }),
	]),
});
createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<TooltipProvider>
			<RouterProvider router={router} />
		</TooltipProvider>
	</StrictMode>,
);
