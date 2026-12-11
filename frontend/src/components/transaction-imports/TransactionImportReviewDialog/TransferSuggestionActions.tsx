import { LuArrowLeftRight, LuEye } from "react-icons/lu";
import type { TransactionImportTransferSuggestion } from "@/lib/api";
import { cn } from "@/lib/utils";

/** One violet box per suggested transfer of an imported item, with the button that opens the decision. */
export function TransferSuggestionActions({
	accountNames,
	disabled,
	mobile,
	onView,
	suggestions,
}: {
	accountNames: Map<string, string>;
	disabled: boolean;
	mobile: boolean;
	onView: (suggestion: TransactionImportTransferSuggestion) => void;
	suggestions: TransactionImportTransferSuggestion[];
}) {
	if (!suggestions.length) return null;
	return suggestions.map(suggestion => {
		const account = accountNames.get(suggestion.financialAccountId) ?? "outra conta";
		return (
			<div
				className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-[oklch(0.7_0.18_285/.3)] bg-[oklch(0.55_0.2_285/.08)] py-2.5 pr-2.5 pl-3"
				key={suggestion.id}
			>
				<span className="flex min-w-0 flex-[1_1_180px] items-start gap-[7px] text-[12.5px] font-semibold text-[oklch(0.85_0.1_285)]">
					<LuArrowLeftRight aria-hidden="true" className="mt-0.5 size-[13px] shrink-0" />
					<span className="min-w-0 [overflow-wrap:anywhere]">
						Transferência sugerida com {account}
					</span>
				</span>
				<button
					aria-label={`Ver transferência sugerida com ${account}`}
					className={cn(
						"flex h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-white/12 bg-white/6 px-3 text-[13px] font-semibold text-[#f4f4f8] transition-colors hover:border-white/20 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45",
						mobile ? "flex-[1_1_100%]" : "flex-none",
					)}
					disabled={disabled}
					onClick={() => onView(suggestion)}
					type="button"
				>
					<LuEye aria-hidden="true" className="size-3.5" />
					Ver transação
				</button>
			</div>
		);
	});
}
