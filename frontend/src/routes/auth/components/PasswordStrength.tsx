import { passwordStrength } from "./validation";

const labels = ["Use pelo menos 8 caracteres.", "Senha fraca", "Senha razoável", "Senha boa", "Senha forte"];

export function PasswordStrength({ password }: { password: string }) {
	const level = passwordStrength(password);
	return (
		<div className="flex items-center gap-2.5">
			<span aria-live="polite" className="flex-1 text-xs text-(--za-muted)">
				{labels[level]}
			</span>
			<span aria-hidden="true" className="grid w-30 grid-cols-4 gap-1">
				{[1, 2, 3, 4].map(segment => (
					<span
						className="zauth-segment"
						data-level={segment <= level ? level : undefined}
						key={segment}
					/>
				))}
			</span>
		</div>
	);
}
