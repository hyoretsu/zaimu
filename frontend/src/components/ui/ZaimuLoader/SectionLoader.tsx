import { cn } from "@/lib/utils";
import { CatSpinner } from "./CatSpinner";

/** 1e "Compacto" section: the 48px spinner above a short caption inside a glass card. */
export function SectionLoader({ className, label }: { className?: string; label: string }) {
	return (
		<div
			aria-busy="true"
			className={cn(
				"flex flex-col items-center gap-3 rounded-[20px] border border-white/7 bg-[linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.018))] p-[22px]",
				className,
			)}
			role="status"
		>
			<CatSpinner size={48} />
			<p className="m-0 text-[13px] font-semibold text-[#a3a3b4]">{label}</p>
		</div>
	);
}
