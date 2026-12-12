import { Link } from "@tanstack/react-router";
import { LuArrowLeft, LuCircleAlert, LuPlus } from "react-icons/lu";
import { ViewScopeSelect } from "@/components/sharing";
import { PageActions } from "@/components/ui/PageActions";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { recurringPrimaryButton } from "./recurring-styles";

/** Inline refresh feedback: a spinner while refetching and a retry link when a refetch failed. */
function RefreshStatus({
	error,
	onRetry,
	pending,
}: {
	error: boolean;
	onRetry: () => void;
	pending: boolean;
}) {
	if (pending)
		return (
			<div className="flex items-center gap-2 text-[12.5px] text-[#a3a3b4]" role="status">
				<CatSpinner size={22} />
				Atualizando…
			</div>
		);
	if (error)
		return (
			<div className="flex items-center gap-2 text-[12.5px] text-[#fecdd3]" role="alert">
				<LuCircleAlert aria-hidden="true" className="size-3.5" />
				Não foi possível atualizar.
				<button
					className="cursor-pointer border-0 bg-transparent p-0 font-bold text-[oklch(0.8_0.13_285)]"
					onClick={onRetry}
					type="button"
				>
					Tentar novamente
				</button>
			</div>
		);
	return null;
}

/** Back link, title, refresh status, scope and the create action; phones keep the action in the floating menu. */
export function RecurringHeader({
	createDisabled,
	mobile,
	onCreate,
	onRetry,
	refreshError,
	refreshing,
}: {
	createDisabled: boolean;
	mobile: boolean;
	onCreate: () => void;
	onRetry: () => void;
	refreshError: boolean;
	refreshing: boolean;
}) {
	return (
		<>
			<Link
				className="flex items-center gap-1.5 self-start text-[13px] font-semibold text-[#a3a3b4] no-underline transition-colors hover:text-[#f4f4f8]"
				to="/more"
			>
				<LuArrowLeft aria-hidden="true" className="size-3.5" />
				Mais
			</Link>
			<header
				className="-mt-2 flex flex-wrap items-end justify-between gap-5"
				style={{ animation: "zIn .6s cubic-bezier(.22,.8,.3,1) both" }}
			>
				<div className="flex min-w-0 flex-col gap-1.5">
					<h1 className="m-0 text-[30px] leading-[1.05] font-bold tracking-[-0.035em] text-[#f4f4f8] lg:text-[38px]">
						Recorrências
					</h1>
					<p className="m-0 text-sm text-pretty text-[#8b8b9e] sm:text-[15px]">
						Agende entradas, saídas, compras e transferências em um único fluxo.
					</p>
					{mobile ? (
						<div className="mt-2 flex flex-wrap items-center gap-3">
							<ViewScopeSelect mobile />
							<RefreshStatus error={refreshError} onRetry={onRetry} pending={refreshing} />
						</div>
					) : null}
				</div>
				{mobile ? null : (
					<div className="relative z-30 ml-auto flex flex-wrap items-center justify-end gap-2">
						<RefreshStatus error={refreshError} onRetry={onRetry} pending={refreshing} />
						<ViewScopeSelect />
						<button
							className={recurringPrimaryButton}
							disabled={createDisabled}
							onClick={onCreate}
							type="button"
						>
							<LuPlus aria-hidden="true" strokeWidth={2.4} />
							Adicionar
						</button>
					</div>
				)}
			</header>
			{mobile ? (
				<PageActions
					actions={[
						{
							disabled: createDisabled,
							icon: LuPlus,
							label: "Adicionar",
							onClick: onCreate,
							variant: "default",
						},
					]}
				/>
			) : null}
		</>
	);
}
