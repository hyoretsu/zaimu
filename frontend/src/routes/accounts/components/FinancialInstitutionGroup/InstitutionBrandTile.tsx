import { useState } from "react";
import { LuWalletCards } from "react-icons/lu";
import type { FinancialInstitution } from "@/lib/api";
import { institutionColor, institutionMonogram } from "./institution-brand";

/** Institution tile: its logo, a tinted monogram when it has none, or a wallet for accounts without institution. */
export function InstitutionBrandTile({
	institution,
	size,
}: {
	institution: FinancialInstitution | null;
	size: number;
}) {
	const [failedUrl, setFailedUrl] = useState<string | null>(null);
	const logo = institution?.logoUrl && failedUrl !== institution.logoUrl ? institution.logoUrl : null;
	// Logos sit on neutral glass; the tint only identifies institutions shown by their monogram.
	const color = institution && !logo ? institutionColor(institution.name) : null;
	return (
		<span
			aria-hidden="true"
			className="relative isolate flex shrink-0 items-center justify-center overflow-hidden border font-extrabold tracking-[-0.02em] text-[#f4f4f8] shadow-[inset_0_1px_0_rgba(255,255,255,.08)]"
			style={{
				background: color ? `color-mix(in oklch, ${color} 30%, #14141a)` : "rgba(255,255,255,.05)",
				borderColor: color
					? `color-mix(in oklch, ${color} 55%, transparent)`
					: "rgba(255,255,255,.1)",
				borderRadius: Math.round(size / 3.1),
				fontSize: Math.round(size / 2.9),
				height: size,
				width: size,
			}}
		>
			{logo ? (
				<img
					alt=""
					className="size-[64%] object-contain"
					decoding="async"
					draggable={false}
					loading="lazy"
					onError={() => setFailedUrl(logo)}
					src={logo}
				/>
			) : institution ? (
				institutionMonogram(institution.name)
			) : (
				<LuWalletCards className="size-[42%]" />
			)}
		</span>
	);
}
