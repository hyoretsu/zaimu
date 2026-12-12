import { useMutation } from "@tanstack/react-query";
import { LuRefreshCw } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { recalculateAccountYield } from "@/lib/account-yield-recalculation";
import type { FinancialAccount } from "@/lib/api";
import { cn } from "@/lib/utils";
import { expectManualYieldRecalculation } from "@/lib/yield-recalculation-toast";
import { showToast, useAuthStore } from "@/stores";

export function useRecalculateAccountYield(account: FinancialAccount) {
	return useMutation({
		meta: { cacheOperations: ["account"] },
		mutationFn: () => {
			if (!useAuthStore.getState().isGuestMode) expectManualYieldRecalculation(account.id);
			return recalculateAccountYield(account.id);
		},
		onError: error => showToast(error.message, "negative"),
		// Connected accounts recalculate in the background and report completion via a realtime toast (only for this manual request).
		onSuccess: () => {
			if (useAuthStore.getState().isGuestMode)
				showToast("Rendimentos históricos recalculados.", "positive");
		},
	});
}

export function RecalculateAccountYieldButton({
	account,
	className,
}: {
	account: FinancialAccount;
	className?: string;
}) {
	const mutation = useRecalculateAccountYield(account);

	return (
		<Button
			className={cn("w-full cursor-pointer justify-start", className)}
			disabled={mutation.isPending}
			onClick={() => mutation.mutate()}
			size="sm"
			variant="outline"
		>
			{mutation.isPending ? <CatSpinner size={20} /> : <LuRefreshCw />}
			{mutation.isPending ? "Recalculando..." : "Recalcular rendimentos"}
		</Button>
	);
}
