import { AuthField } from "./AuthField";
import { isEmail } from "./validation";

export function EmailField({ onChange, value }: { onChange: (value: string) => void; value: string }) {
	return (
		<AuthField
			autoComplete="email"
			id="email"
			label="E-mail"
			name="email"
			onChange={event => onChange(event.currentTarget.value)}
			placeholder="voce@exemplo.com"
			required
			type="email"
			valid={isEmail(value)}
			value={value}
		/>
	);
}
