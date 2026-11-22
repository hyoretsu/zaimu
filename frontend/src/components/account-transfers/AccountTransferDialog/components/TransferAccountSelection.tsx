import { useId } from "react";
import { LuEyeOff } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Skeleton } from "@/components/ui/Skeleton";
import type { FinancialAccount } from "@/lib/api";
import { getFinancialAccountOptionLabel } from "@/lib/financial-account";

export function TransferAccountSelection({
	accounts,
	baseIds,
	choices = [],
	onToggleBase,
	selected,
	related,
	loading,
	error,
	onRetry,
	onSelect,
}: {
	accounts: FinancialAccount[];
	baseIds: string[];
	/** Institution accounts (cards included) the user picks from; empty outside institution mode. */
	choices?: FinancialAccount[];
	onToggleBase?: (id: string, checked: boolean) => void;
	selected: string[];
	related: Array<{ id: string; reasons: string[] }>;
	loading: boolean;
	error: boolean;
	onRetry: () => void;
	onSelect: (id: string, checked: boolean) => void;
}) {
	const formId = useId();
	const linked = accounts.filter(
		account =>
			related.some(link => link.id === account.id) && !choices.some(choice => choice.id === account.id),
	);
	return (
		<div className="space-y-4">
			<section aria-label="Contas que serão transferidas" className="space-y-2">
				<h3 className="font-semibold">Contas que serão transferidas</h3>
				{choices.length
					? choices.map(account => (
							<label
								className="flex cursor-pointer items-center gap-3 rounded-xl border p-3"
								htmlFor={`${formId}-base-${account.id}`}
								key={account.id}
							>
								<Checkbox
									checked={baseIds.includes(account.id)}
									id={`${formId}-base-${account.id}`}
									onCheckedChange={checked => onToggleBase?.(account.id, checked === true)}
								/>
								<span className="min-w-0 break-words">
									{getFinancialAccountOptionLabel(account)}
									{account.isHidden ? (
										<LuEyeOff
											aria-label="Escondida"
											className="ml-1.5 inline size-4 align-text-bottom"
											role="img"
										/>
									) : null}
								</span>
							</label>
						))
					: accounts
							.filter(account => baseIds.includes(account.id))
							.map(account => (
								<p className="rounded-xl border p-3" key={account.id}>
									{getFinancialAccountOptionLabel(account)}
									{account.isHidden ? (
										<LuEyeOff
											aria-label="Escondida"
											className="ml-1.5 inline size-4 align-text-bottom"
											role="img"
										/>
									) : null}
								</p>
							))}
			</section>
			{loading ? (
				<div className="space-y-3">
					<Skeleton className="h-5 w-56" />
					<Skeleton className="h-20 w-full" />
				</div>
			) : error ? (
				<div role="alert">
					<p>Não foi possível verificar contas vinculadas.</p>
					<Button onClick={onRetry} type="button" variant="outline">
						Tentar novamente
					</Button>
				</div>
			) : linked.length ? (
				<fieldset className="space-y-3">
					<legend className="mb-2 font-semibold">Contas vinculadas</legend>
					<p className="text-muted-foreground text-sm">
						Marcar uma conta leva junto os pagamentos, transferências e importações em comum com a
						seleção. Sem marcar, esses vínculos são separados: pagamentos e transferências viram
						entrada/saída em cada lado.
					</p>
					{linked.map(account => (
						<label
							className="flex cursor-pointer items-center gap-3 rounded-xl border p-3"
							htmlFor={`${formId}-${account.id}`}
							key={account.id}
						>
							<Checkbox
								checked={selected.includes(account.id)}
								id={`${formId}-${account.id}`}
								onCheckedChange={checked => onSelect(account.id, checked === true)}
							/>
							<span className="min-w-0 break-words">
								<span className="block">
									{getFinancialAccountOptionLabel(account)}
									{account.isHidden ? (
										<LuEyeOff
											aria-label="Escondida"
											className="ml-1.5 inline size-4 align-text-bottom"
											role="img"
										/>
									) : null}
								</span>
								<span className="text-muted-foreground block text-xs">
									{related.find(link => link.id === account.id)?.reasons.join(" · ")}
								</span>
							</span>
						</label>
					))}
				</fieldset>
			) : baseIds.length > 0 ? (
				<p className="text-muted-foreground text-sm">Nenhuma outra conta vinculada a esta seleção.</p>
			) : null}
		</div>
	);
}
