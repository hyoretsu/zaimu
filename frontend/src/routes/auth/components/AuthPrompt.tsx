import { Link, type LinkProps } from "@tanstack/react-router";

export function AuthPrompt({
	label,
	question,
	to,
}: {
	label: string;
	question: string;
	to: LinkProps["to"];
}) {
	return (
		<p className="flex justify-center gap-1.5 text-sm text-(--za-muted)">
			{question}
			<Link className="zauth-link" to={to}>
				{label}
			</Link>
		</p>
	);
}
