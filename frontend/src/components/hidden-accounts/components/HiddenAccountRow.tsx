import { useMutation } from "@tanstack/react-query";
import { LuEye } from "react-icons/lu";
import { OwnerBadge, useOwnerAccent } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { dataService } from "@/lib/dataService";
import type { FinancialAccountLabel } from "@/lib/financial-account";
import { getFinancialAccountOptionLabel } from "@/lib/financial-account";
import { showToast } from "@/stores";

export type HiddenAccount = FinancialAccountLabel & {
	access?: "EDIT" | "OWNER" | "VIEW";
	id: string;
	ownerId?: string;
};

export function HiddenAccountRow({ account }: { account: HiddenAccount }) {
	const accentOf = useOwnerAccent();
	const readOnly = account.access === "VIEW";
	const shared = Boolean(account.ownerId) && account.access !== undefined && account.access !== "OWNER";
	const isCard = account.type === "CREDIT_CARD";
	const restore = useMutation({
		meta: { cacheOperations: [isCard ? "creditCard" : "account"] },
		mutationFn: () => dataService.accounts.update(account.id, { isHidden: false }),
		onError: error => showToast(error.message, "negative"),
		onSuccess: () =>
			showToast(isCard ? "Cartão exibido novamente." : "Conta exibida novamente.", "positive"),
	});
	return (
		<div
			className={`bg-card flex items-center justify-between gap-3 rounded-xl border p-3 ${shared ? `border-l-4 ${accentOf(account.ownerId!).stripe}` : ""}`}
		>
			<span className="flex min-w-0 flex-wrap items-center gap-2">
				<span className="truncate">{getFinancialAccountOptionLabel(account)}</span>
				{shared && <OwnerBadge access={account.access ?? "OWNER"} ownerId={account.ownerId ?? ""} />}
			</span>
			{readOnly ? (
				<Tooltip>
					<TooltipTrigger asChild>
						<span>
							<Button aria-label="Somente leitura" disabled size="sm" variant="outline">
								<LuEye /> Mostrar
							</Button>
						</span>
					</TooltipTrigger>
					<TooltipContent>Somente leitura</TooltipContent>
				</Tooltip>
			) : (
				<Button
					aria-label={`Mostrar ${getFinancialAccountOptionLabel(account)}`}
					className="cursor-pointer"
					disabled={restore.isPending}
					onClick={() => restore.mutate()}
					size="sm"
					variant="outline"
				>
					<LuEye /> Mostrar
				</Button>
			)}
		</div>
	);
}
