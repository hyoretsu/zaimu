import { type ReactNode, useState } from "react";
import { LuEye, LuEyeOff } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { AuthField } from "./AuthField";
import { PasswordStrength } from "./PasswordStrength";

interface PasswordFieldProps {
	autoComplete: string;
	id: string;
	label: string;
	labelAction?: ReactNode;
	onChange: (value: string) => void;
	placeholder: string;
	showStrength?: boolean;
	valid?: boolean;
	value: string;
}

export function PasswordField(props: PasswordFieldProps) {
	const [visible, setVisible] = useState(false);
	return (
		<div className="grid gap-1.5">
			<AuthField
				action={
					<Button
						aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
						className="rounded-[10px] text-(--za-muted)"
						onClick={() => setVisible(current => !current)}
						size="icon-sm"
						type="button"
						variant="ghost"
					>
						{visible ? <LuEyeOff className="zauth-pop" /> : <LuEye className="zauth-pop" />}
					</Button>
				}
				autoComplete={props.autoComplete}
				id={props.id}
				label={props.label}
				labelAction={props.labelAction}
				name={props.id}
				onChange={event => props.onChange(event.currentTarget.value)}
				placeholder={props.placeholder}
				required
				type={visible ? "text" : "password"}
				valid={props.valid}
				value={props.value}
			/>
			{props.showStrength && <PasswordStrength password={props.value} />}
		</div>
	);
}
