import { LuRefreshCw } from "react-icons/lu";
import { showToast } from "@/stores";
import { ActionGroup } from "./ActionGroup";
import { Button } from "./Button";
import { CatSpinner } from "./ZaimuLoader";

interface QueryRefreshStatusProps {
	error: boolean;
	pending: boolean;
	onRetry: () => unknown;
}

export function QueryRefreshStatus({ error, pending, onRetry }: QueryRefreshStatusProps) {
	if (!error && !pending) return null;
	return (
		<ActionGroup className="text-muted-foreground min-h-9 text-sm" role="status">
			{error ? (
				<>
					<span>Atualização falhou. Dados anteriores continuam disponíveis.</span>
					<Button
						disabled={pending}
						onClick={() => {
							onRetry();
							showToast("Atualização solicitada.", "info");
						}}
						size="sm"
						variant="outline"
					>
						<LuRefreshCw /> Tentar novamente
					</Button>
				</>
			) : pending ? (
				<span className="flex items-center gap-2 text-[13px] font-semibold text-[#a3a3b4]">
					<CatSpinner size={20} />
					Atualizando dados...
				</span>
			) : null}
		</ActionGroup>
	);
}
