import { useState } from "react";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { AuthAlert } from "./AuthAlert";
import { emptyDigits } from "./otp-digits";
import { OtpInput } from "./OtpInput";
import { ResendCode } from "./ResendCode";

/** Code entry shared by e-mail confirmation and password recovery. Both callbacks return an error message. */
export function OtpStep({
	initialError = null,
	onResend,
	onSubmit,
}: {
	initialError?: string | null;
	onResend: () => Promise<string | null>;
	onSubmit: (code: string) => Promise<string | null>;
}) {
	const [digits, setDigits] = useState(emptyDigits);
	const [error, setError] = useState(initialError);
	const [notice, setNotice] = useState("");
	const [checking, setChecking] = useState(false);

	const change = async (next: string[]) => {
		setDigits(next);
		setError(null);
		if (checking || !next.every(Boolean)) return;
		setChecking(true);
		setNotice("");
		const problem = await onSubmit(next.join(""));
		setChecking(false);
		if (!problem) return;
		setError(problem);
		setDigits(emptyDigits());
	};
	const resend = async () => {
		setError(null);
		setNotice("");
		const problem = await onResend();
		if (problem) return setError(problem);
		setDigits(emptyDigits());
		setNotice("Enviamos um novo código.");
	};

	return (
		<div className="grid gap-3.5">
			{error && <AuthAlert message={error} />}
			{notice && <AuthAlert kind="success" message={notice} />}
			<OtpInput digits={digits} disabled={checking} invalid={Boolean(error)} onChange={change} />
			<div className="flex min-h-5.5 items-center justify-center gap-2 text-[0.8125rem] text-(--za-muted)">
				{checking ? (
					<span className="text-primary flex items-center gap-2" role="status">
						<CatSpinner size={20} />
						<span className="font-semibold text-(--za-ink)">Verificando código…</span>
					</span>
				) : (
					<ResendCode onResend={resend} />
				)}
			</div>
		</div>
	);
}
