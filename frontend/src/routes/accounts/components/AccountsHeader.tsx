import { useState } from "react";
import { LuEllipsis, LuFileUp, LuLightbulb, LuPlus, LuScale, LuSettings2 } from "react-icons/lu";
import { ViewScopeSelect } from "@/components/sharing";
import type { PageAction } from "@/components/ui/page-action";
import { PageActions } from "@/components/ui/PageActions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";
import {
	accountsIconButton,
	accountsMenuItem,
	accountsMenuPanel,
	accountsPrimaryButton,
	accountsSecondaryButton,
} from "./accounts-styles";

interface AccountsHeaderProps {
	defaultsPending: boolean;
	mobile: boolean;
	onAdjust: () => void;
	onCreate: () => void;
	onDefaults: () => void;
	onImport: () => void;
	onSuggest: () => void;
}

/** Page title with the actions inline on desktop; phones keep every action in the floating menu. */
export function AccountsHeader({
	defaultsPending,
	mobile,
	onAdjust,
	onCreate,
	onDefaults,
	onImport,
	onSuggest,
}: AccountsHeaderProps) {
	const [moreOpen, setMoreOpen] = useState(false);
	const actions: PageAction[] = [
		{ icon: LuPlus, label: "Nova conta", onClick: onCreate, variant: "default" },
		{ icon: LuScale, label: "Ajustes de saldo", onClick: onAdjust },
		{ icon: LuFileUp, label: "Importar extrato", onClick: onImport },
		{ disabled: defaultsPending, icon: LuSettings2, label: "Contas padrão", onClick: onDefaults },
		{ icon: LuLightbulb, label: "Sugerir à equipe", onClick: onSuggest },
	];
	const runMore = (action: () => void) => {
		setMoreOpen(false);
		action();
	};
	return (
		<>
			<header
				className="flex flex-wrap items-end justify-between gap-5"
				style={{ animation: "zIn .6s cubic-bezier(.22,.8,.3,1) both" }}
			>
				<div className="flex min-w-0 flex-col gap-1.5">
					<p className="m-0 text-xs font-bold tracking-[.14em] text-[oklch(0.76_0.17_285)] uppercase">
						Patrimônio
					</p>
					<h1 className="m-0 text-[30px] leading-[1.05] font-bold tracking-[-0.035em] text-[#f4f4f8] lg:text-[38px]">
						Contas financeiras
					</h1>
					<p className="m-0 text-sm text-pretty text-[#8b8b9e] sm:text-[15px]">
						Organize contas bancárias, dinheiro, investimentos e recompensas.
					</p>
					{mobile ? (
						<div className="mt-2">
							<ViewScopeSelect mobile />
						</div>
					) : null}
				</div>
				{mobile ? null : (
					<div className="ml-auto flex flex-wrap items-center justify-end gap-2">
						<ViewScopeSelect />
						<button className={accountsSecondaryButton} onClick={onImport} type="button">
							<LuFileUp aria-hidden="true" />
							Importar extrato
						</button>
						<button className={accountsSecondaryButton} onClick={onAdjust} type="button">
							<LuScale aria-hidden="true" />
							Ajustes de saldo
						</button>
						<Popover onOpenChange={setMoreOpen} open={moreOpen}>
							<Tooltip>
								<TooltipTrigger asChild>
									<PopoverTrigger asChild>
										<button
											aria-label="Mais ações"
											className={cn(
												accountsIconButton,
												"size-[42px] rounded-[13px] [&_svg]:size-4",
											)}
											type="button"
										>
											<LuEllipsis aria-hidden="true" />
										</button>
									</PopoverTrigger>
								</TooltipTrigger>
								<TooltipContent>Mais ações</TooltipContent>
							</Tooltip>
							<PopoverContent align="end" className={accountsMenuPanel} sideOffset={6}>
								<button
									className={accountsMenuItem}
									disabled={defaultsPending}
									onClick={() => runMore(onDefaults)}
									type="button"
								>
									<LuSettings2 aria-hidden="true" />
									Contas padrão
								</button>
								<button
									className={accountsMenuItem}
									onClick={() => runMore(onSuggest)}
									type="button"
								>
									<LuLightbulb aria-hidden="true" />
									Sugerir à equipe
								</button>
							</PopoverContent>
						</Popover>
						<button className={accountsPrimaryButton} onClick={onCreate} type="button">
							<LuPlus aria-hidden="true" strokeWidth={2.4} />
							Nova conta
						</button>
					</div>
				)}
			</header>
			{mobile ? <PageActions actions={actions} /> : null}
		</>
	);
}
