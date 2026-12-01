import { useEffect, useRef, useState } from "react";

const steps = {
	guest: ["Preparando o modo convidado", "Carregando seus dados locais", "Tudo pronto"],
	login: [
		"Conectando com segurança",
		"Sincronizando contas e cartões",
		"Calculando faturas e limites",
		"Tudo pronto",
	],
};
const STEP_MS = 600;
const line = "M0 50 C 25 46, 40 28, 65 34 S 105 18, 128 24 S 170 4, 200 8";

/** Short transition into the app after signing in. */
export function BootOverlay({ kind, onDone }: { kind: keyof typeof steps; onDone: () => void }) {
	const [step, setStep] = useState(0);
	const done = useRef(onDone);
	done.current = onDone;
	const total = steps[kind].length;

	useEffect(() => {
		const timeout = window.setTimeout(() => {
			if (step < total - 1) setStep(step + 1);
			else done.current();
		}, STEP_MS);
		return () => window.clearTimeout(timeout);
	}, [step, total]);

	return (
		<div className="zauth-boot" role="status">
			<div className="flex w-[min(20rem,82%)] flex-col items-center gap-5.5 text-center">
				<img alt="" className="zauth-pop size-18 rounded-[20px]" src="/zaimu-icon.svg" />
				<svg aria-hidden="true" className="h-13 w-full overflow-visible" viewBox="0 0 200 60">
					<path
						d={line}
						fill="none"
						stroke="var(--za-line)"
						strokeLinecap="round"
						strokeWidth="2.5"
					/>
					<path
						className="zauth-boot-line"
						d={line}
						fill="none"
						stroke="var(--za-accent)"
						strokeLinecap="round"
						strokeWidth="2.5"
					/>
				</svg>
				<div className="grid gap-1.5">
					<p className="text-xl font-bold tracking-tight">
						{step < total - 1
							? "Preparando seu painel"
							: kind === "guest"
								? "Bem-vindo ao Zaimu"
								: "Bem-vindo de volta"}
					</p>
					<p className="text-sm text-(--za-muted)">{steps[kind][step]}</p>
				</div>
				<div className="h-1.5 w-full overflow-hidden rounded-full bg-(--za-line)">
					<div
						className="bg-primary h-full rounded-full transition-[width] duration-500"
						style={{ width: `${((step + 1) / total) * 100}%` }}
					/>
				</div>
			</div>
		</div>
	);
}
