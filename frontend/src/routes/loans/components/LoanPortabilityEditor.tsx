import { useQuery } from "@tanstack/react-query";
import type { LoanContractBook } from "@zaimu/finance/loan-contract";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { getLocalDateKey } from "@/lib/date";
import { loanContractService } from "@/lib/loan-contract-service";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { LoanContractEditor } from "./LoanContractEditor";

/** Derives the payoff of the current contract so the portability form starts from the real balance. */
export function LoanPortabilityEditor({ book, onClose }: { book: LoanContractBook; onClose: () => void }) {
	const identity = useCacheIdentity();
	const payoff = useQuery({
		enabled: !!identity,
		queryFn: () => loanContractService.simulate(book.loanId, { date: getLocalDateKey(), mode: "PAYOFF" }),
		queryKey: [...queryKeys.loans.all(identity!), "portability-payoff", book.loanId, book.revision],
	});
	if (payoff.isPending)
		return (
			<Dialog modal onOpenChange={open => !open && onClose()} open>
				<DialogContent className="flex flex-col sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>Portabilidade</DialogTitle>
						<DialogDescription>Calculando o saldo para quitação.</DialogDescription>
					</DialogHeader>
					<DialogBody>
						<Skeleton className="h-96" />
					</DialogBody>
				</DialogContent>
			</Dialog>
		);
	// A failed estimate falls back to manual entry rather than blocking the portability.
	return (
		<LoanContractEditor
			book={book}
			onClose={onClose}
			payoffEstimate={payoff.data?.amount}
			restructure="PORTABILITY"
		/>
	);
}
