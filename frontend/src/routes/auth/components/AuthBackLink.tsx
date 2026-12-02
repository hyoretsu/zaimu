import { Link, type LinkProps } from "@tanstack/react-router";
import { LuArrowLeft } from "react-icons/lu";
import { Button } from "@/components/ui/Button";

/** Another route, or a previous step kept in component state. */
export type AuthBack = { to: LinkProps["to"] } | { onClick: () => void };

export function AuthBackLink({ back }: { back: AuthBack }) {
	const content = (
		<>
			<LuArrowLeft className="size-3.5" /> Voltar
		</>
	);
	return "to" in back ? (
		<Button asChild className="zauth-back" variant="ghost">
			<Link to={back.to}>{content}</Link>
		</Button>
	) : (
		<Button className="zauth-back" onClick={back.onClick} type="button" variant="ghost">
			{content}
		</Button>
	);
}
