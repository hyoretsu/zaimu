import { LuFileUp, LuPlus } from "react-icons/lu";
import { ViewScopeSelect } from "@/components/sharing";
import type { PageAction } from "@/components/ui/page-action";
import { PageActions } from "@/components/ui/PageActions";
import { useMediaQuery } from "@/hooks/use-media-query";

interface TransactionsHeaderProps {
	/** Every page action; the phone layout shows them in the floating menu. */
	actions: PageAction[];
	onImport: () => void;
	onNewTransaction: () => void;
}

const secondaryButton =
	"flex h-[46px] cursor-pointer items-center gap-2 rounded-[14px] border border-white/10 bg-white/4 px-4 text-sm font-semibold text-[#e4e4ee] transition-colors hover:border-white/28";

/** Page title with the desktop actions inline, as on the cards page; phones keep the floating menu. */
export function TransactionsHeader({ actions, onImport, onNewTransaction }: TransactionsHeaderProps) {
	const desktop = useMediaQuery("(min-width: 1024px)");
	return (
		<>
			<header
				className="flex flex-wrap items-end justify-between gap-5"
				style={{ animation: "zIn .6s cubic-bezier(.22,.8,.3,1) both" }}
			>
				<div className="flex min-w-0 flex-col gap-1.5">
					<p className="m-0 text-xs font-bold tracking-[.14em] text-[oklch(0.76_0.17_285)] uppercase">
						Movimentações
					</p>
					<h1 className="m-0 text-[30px] leading-[1.05] font-bold tracking-[-0.035em] text-[#f4f4f8] lg:text-[38px]">
						Transações
					</h1>
					<p className="m-0 text-sm text-pretty text-[#8b8b9e] sm:text-[15px]">
						Acompanhe entradas, saídas, transferências e rendimentos.
					</p>
					<div className="mt-2">
						<ViewScopeSelect mobile={!desktop} />
					</div>
				</div>
				{desktop ? (
					<div className="flex gap-2.5">
						<button className={secondaryButton} onClick={onImport} type="button">
							<LuFileUp aria-hidden="true" className="size-4" />
							Importar extrato
						</button>
						<button
							className="flex h-[46px] cursor-pointer items-center gap-2 rounded-[14px] border border-white/22 px-5 text-sm font-semibold whitespace-nowrap text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_12px_28px_-14px_oklch(0.55_0.21_285)] transition-transform duration-200 hover:-translate-y-px"
							onClick={onNewTransaction}
							style={{ background: "oklch(0.55 0.21 285)" }}
							type="button"
						>
							<LuPlus aria-hidden="true" className="size-[17px]" strokeWidth={2.4} />
							Nova transação
						</button>
					</div>
				) : null}
			</header>
			{desktop ? null : <PageActions actions={actions} />}
		</>
	);
}
