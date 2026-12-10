import type { ReactNode } from "react";
import { auroraTileGlow } from "@/components/ui/GlassDialog";

/** Glass icon tile with the aurora glow used by the statement rows. */
export function StatementRowTile({ children }: { children: ReactNode }) {
	return (
		<span
			aria-hidden="true"
			className="relative isolate flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] border border-white/10 bg-white/4 text-[#f4f4f8] shadow-[inset_0_1px_0_rgba(255,255,255,.08)] sm:size-10 sm:rounded-xl [&_svg]:size-4 sm:[&_svg]:size-[18px]"
		>
			<span
				className="pointer-events-none absolute -inset-[30%] -z-10 blur-[7px]"
				style={{ background: auroraTileGlow }}
			/>
			{children}
		</span>
	);
}
