import type { ReactNode } from "react";

export function AccountSection({
	children,
	description,
	title,
}: {
	children: ReactNode;
	description?: string;
	title: string;
}) {
	return (
		<section className="card grid gap-4 p-4 sm:p-5">
			<div>
				<h2 className="text-lg font-semibold">{title}</h2>
				{description && <p className="text-muted-foreground text-sm">{description}</p>}
			</div>
			{children}
		</section>
	);
}
