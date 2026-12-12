import { Link } from "@tanstack/react-router";
import { LuArrowLeft, LuPlus } from "react-icons/lu";
import { ViewScopeSelect } from "@/components/sharing";
import { PageActions } from "@/components/ui/PageActions";
import { cn } from "@/lib/utils";
import { budgetIconButton, budgetPrimaryButton } from "./budget-styles";

/** Back link, title, scope and the create action; phones keep the action in the floating menu. */
export function BudgetHeader({ mobile, onCreate }: { mobile: boolean; onCreate: () => void }) {
	return (
		<>
			<Link
				aria-label="Voltar para Mais"
				className={
					mobile
						? cn(
								budgetIconButton,
								"size-11 self-start rounded-[14px] bg-[rgba(20,20,28,.62)] [&_svg]:size-[18px]",
							)
						: "flex items-center gap-1.5 self-start text-[13px] font-semibold text-[#a3a3b4] no-underline transition-colors hover:text-[#f4f4f8] [&_svg]:size-3.5"
				}
				to="/more"
			>
				<LuArrowLeft aria-hidden="true" />
				{mobile ? null : "Mais"}
			</Link>
			<header
				className="flex flex-wrap items-end justify-between gap-4 lg:-mt-2 lg:gap-5"
				style={{ animation: "zIn .6s cubic-bezier(.22,.8,.3,1) both" }}
			>
				<div className="flex min-w-0 flex-col gap-1.5">
					<h1 className="m-0 text-[30px] leading-[1.05] font-bold tracking-[-0.035em] text-[#f4f4f8] lg:text-[38px]">
						Orçamento mensal
					</h1>
					<p className="m-0 text-sm text-pretty text-[#8b8b9e] lg:text-[15px]">
						Seu plano geral de despesas, mês a mês.
					</p>
				</div>
				{mobile ? (
					<div className="w-full empty:hidden">
						<ViewScopeSelect mobile />
					</div>
				) : (
					<div className="relative z-30 ml-auto flex flex-wrap items-center justify-end gap-2">
						<ViewScopeSelect />
						<button className={budgetPrimaryButton} onClick={onCreate} type="button">
							<LuPlus aria-hidden="true" strokeWidth={2.4} />
							Adicionar
						</button>
					</div>
				)}
			</header>
			{mobile ? (
				<PageActions
					actions={[{ icon: LuPlus, label: "Adicionar", onClick: onCreate, variant: "default" }]}
				/>
			) : null}
		</>
	);
}
