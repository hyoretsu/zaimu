import type { ReactNode } from "react";
import { LuExternalLink } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { openExternalUrl } from "@/lib/open-external-url";
import { showToast } from "@/stores";

export function AuthorizationLink({ href, children }: { href: string; children: ReactNode }) {
	return (
		<Button asChild variant="outline">
			<a
				className="max-w-full cursor-pointer"
				href={href}
				onClick={event => {
					event.preventDefault();
					event.stopPropagation();
					void openExternalUrl(href).catch(() =>
						showToast("Não foi possível abrir navegador. Tente novamente.", "negative"),
					);
				}}
				rel="noreferrer"
				target="_blank"
			>
				<LuExternalLink />
				{children}
			</a>
		</Button>
	);
}
