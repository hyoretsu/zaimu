import { LuFileUp, LuPlus } from "react-icons/lu";
import { ViewScopeSelect } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import type { PageAction } from "@/components/ui/page-action";
import { PageActions } from "@/components/ui/PageActions";
import { useMediaQuery } from "@/hooks/use-media-query";

interface TransactionsHeaderProps {
	/** Every page action; the phone layout shows them in the floating menu. */
	actions: PageAction[];
	onImport: () => void;
	onNewTransaction: () => void;
}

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
						<Button onClick={onImport} size="2xl" variant="outline">
							<LuFileUp aria-hidden="true" className="size-4" />
							Importar extrato
						</Button>
						<Button onClick={onNewTransaction} size="2xl">
							<LuPlus aria-hidden="true" className="size-[17px]" strokeWidth={2.4} />
							Nova transação
						</Button>
					</div>
				) : null}
			</header>
			{desktop ? null : <PageActions actions={actions} />}
		</>
	);
}
