import { Link, type LinkProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/Button";

/** A navigation styled as the main action. */
export function AuthLinkButton({ label, to }: { label: string; to: LinkProps["to"] }) {
	return (
		<Button asChild className="zauth-button">
			<Link to={to}>{label}</Link>
		</Button>
	);
}
