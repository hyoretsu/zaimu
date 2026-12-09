import { LuSparkles } from "react-icons/lu";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAiSettings, useUpdateAiSettings } from "@/lib/api";
import { showToast, useAuthStore } from "@/stores";

const sharedData = [
	"descrição e estabelecimento dos lançamentos",
	"valor e data",
	"conteúdo de documentos importados, quando você pedir leitura por IA",
];

export function AiSettings() {
	const isAuthenticated = useAuthStore(state => state.isAuthenticated);
	const query = useAiSettings({ enabled: isAuthenticated });
	const update = useUpdateAiSettings();

	const toggle = (next: boolean) =>
		update.mutate(
			{ enabled: next },
			{
				onError: () => showToast("Não foi possível alterar a assistência por IA", "negative"),
				onSuccess: () =>
					showToast(
						next ? "Assistência por IA ativada" : "Assistência por IA desativada",
						"positive",
					),
			},
		);

	const unavailableReason = !isAuthenticated
		? "Entre na sua conta para usar a assistência por IA. No modo visitante os dados ficam só neste dispositivo e nada é enviado."
		: query.data && !query.data.available
			? "A assistência por IA não está disponível neste servidor no momento."
			: null;

	return (
		<section className="card space-y-4 p-4">
			<div className="flex items-center gap-4">
				<div className="icon-box-sm bg-primary-500/10 text-primary-500">
					<LuSparkles className="h-5 w-5" />
				</div>
				<div className="flex-1">
					<p className="text-foreground font-semibold">Assistência por IA</p>
					<p className="text-foreground-secondary text-sm">
						Sugestões opcionais, sempre marcadas com o selo IA e só aplicadas se você aceitar.
					</p>
				</div>
				{isAuthenticated && query.isPending ? (
					<Skeleton className="h-6 w-11 rounded-full" />
				) : (
					<button
						aria-checked={query.data?.enabled ?? false}
						aria-label="Assistência por IA"
						className="toggle cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
						data-checked={query.data?.enabled ?? false}
						disabled={update.isPending || !query.data?.available || !isAuthenticated}
						onClick={() => toggle(!query.data?.enabled)}
						role="switch"
						type="button"
					>
						<span className="toggle-thumb" />
					</button>
				)}
			</div>
			{isAuthenticated && query.isError ? (
				<p className="text-danger text-sm" role="alert">
					Não foi possível carregar as configurações de IA.
				</p>
			) : null}
			{unavailableReason ? (
				<p className="text-foreground-secondary text-sm">{unavailableReason}</p>
			) : null}
			<div className="text-foreground-secondary space-y-2 text-sm">
				<p>
					Ao ativar, estes dados saem do seu dispositivo e são enviados a um provedor externo de IA:
				</p>
				<ul className="list-disc space-y-1 pl-5">
					{sharedData.map(item => (
						<li key={item}>{item}</li>
					))}
				</ul>
				<p>
					Dados pessoais (CPF/CNPJ, e-mail, telefone, números de conta e cartão, chaves Pix) são
					mascarados antes do envio. Credenciais de conexão bancária nunca são enviadas. Você pode
					desativar a qualquer momento. A IA nunca calcula valores nem grava nada sem sua aprovação.
				</p>
			</div>
		</section>
	);
}
