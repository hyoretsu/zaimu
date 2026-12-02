import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

export const RESEND_COOLDOWN_SECONDS = 30;

export function ResendCode({ onResend }: { onResend: () => Promise<void> }) {
	const [seconds, setSeconds] = useState(RESEND_COOLDOWN_SECONDS);

	useEffect(() => {
		if (seconds === 0) return;
		const timeout = window.setTimeout(() => setSeconds(seconds - 1), 1000);
		return () => window.clearTimeout(timeout);
	}, [seconds]);

	if (seconds > 0)
		return (
			<span>
				Reenviar código em{" "}
				<strong className="text-(--za-ink) tabular-nums">0:{String(seconds).padStart(2, "0")}</strong>
			</span>
		);
	return (
		<span className="flex items-center gap-1.5">
			Não recebeu?
			<Button
				className="h-auto p-0 text-[0.8125rem] font-bold"
				onClick={() => {
					setSeconds(RESEND_COOLDOWN_SECONDS);
					void onResend();
				}}
				type="button"
				variant="link"
			>
				Reenviar código
			</Button>
		</span>
	);
}
