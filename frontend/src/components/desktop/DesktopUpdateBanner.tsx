import { useMutation, useQuery } from "@tanstack/react-query";
import { LuDownload } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { canUpdateNatively, checkNativeUpdate } from "@/lib/native-updater";
import { toast } from "@/lib/toast";

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Desktop-only: announces a new release and installs it on demand. Never restarts by itself, so open work is not lost. */
export function DesktopUpdateBanner() {
	const updateQuery = useQuery({
		enabled: canUpdateNatively(),
		queryFn: checkNativeUpdate,
		queryKey: ["native-update"],
		refetchInterval: CHECK_INTERVAL_MS,
		retry: false,
		staleTime: CHECK_INTERVAL_MS,
	});
	const installMutation = useMutation({
		mutationFn: async () => {
			await updateQuery.data?.install();
		},
		onError: () => toast.error("Não foi possível atualizar o app. Tente novamente."),
	});

	const update = updateQuery.data;
	if (!update) return null;

	return (
		<aside className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 flex justify-end sm:inset-x-5">
			<section className="border-border bg-card pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-xl border p-3 shadow-lg">
				<p className="text-sm">A versão {update.version} está disponível.</p>
				<Button
					disabled={installMutation.isPending}
					onClick={() => installMutation.mutate()}
					size="sm"
					type="button"
					variant="outline"
				>
					{installMutation.isPending ? <CatSpinner size={20} /> : <LuDownload />}
					{installMutation.isPending ? "Atualizando..." : "Atualizar e reiniciar"}
				</Button>
			</section>
		</aside>
	);
}
