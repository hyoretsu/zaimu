import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { type AuthBack, AuthBackLink } from "./AuthBackLink";
import { AuthPanel } from "./AuthPanel";
import "./auth.css";

/** Full-screen split: a flat form column and a brand panel, on a black page. */
export function AuthShell({
	back,
	children,
	description,
	eyebrow,
	overlay,
	title,
}: {
	back?: AuthBack;
	children: ReactNode;
	description?: string;
	eyebrow: string;
	overlay?: ReactNode;
	title: string;
}) {
	return (
		<main className="dark zauth">
			<ScrollArea className="zauth-scroll h-full">
				<div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)]">
					<div className="flex min-w-0 flex-1 flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] lg:px-16 lg:pt-9 lg:pb-8">
						<header className="flex min-h-8 items-center justify-between gap-4">
							<div className="flex items-center gap-2.5">
								<img alt="" className="size-8 rounded-[9px]" src="/zaimu-icon.svg" />
								<img
									alt="Zaimu"
									className="h-4.5 w-auto dark:invert"
									src="/brand/zaimu-wordmark.svg"
								/>
							</div>
							{back && <AuthBackLink back={back} />}
						</header>
						<AuthPanel compact />
						<div className="mx-auto flex w-full max-w-110 flex-1 flex-col justify-center py-5">
							<div className="zauth-stack flex flex-col gap-4 lg:gap-5" key={title}>
								<div className="grid gap-1.5 lg:mb-3">
									<p className="zauth-eyebrow">{eyebrow}</p>
									<h1 className="zauth-title">{title}</h1>
									{description && <p className="zauth-description">{description}</p>}
								</div>
								{children}
							</div>
						</div>
						<footer className="flex justify-center gap-4.5 text-xs text-(--za-faint)">
							<Link className="underline-offset-4 hover:underline" to="/terms">
								Termos de Uso
							</Link>
							<Link className="underline-offset-4 hover:underline" to="/privacy">
								Política de Privacidade
							</Link>
						</footer>
					</div>
					<AuthPanel />
				</div>
			</ScrollArea>
			{overlay}
		</main>
	);
}
