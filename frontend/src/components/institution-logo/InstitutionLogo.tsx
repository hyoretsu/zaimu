import { useState } from "react";
import type { IconType } from "react-icons";
import { cn } from "@/lib/utils";

/**
 * Institution logo with a generic icon fallback (no logo, guest/offline data or a broken image).
 * Both renderings share `className`, so swapping one for the other never shifts the layout.
 */
export function InstitutionLogo({
	className,
	fallback: Fallback,
	logoClassName,
	logoUrl,
}: {
	className?: string;
	fallback: IconType;
	/** Extra classes applied only to the image, e.g. to fill more of a tile than the icon does. */
	logoClassName?: string;
	logoUrl?: string | null;
}) {
	const [failedUrl, setFailedUrl] = useState<string | null>(null);
	if (!logoUrl || failedUrl === logoUrl) return <Fallback aria-hidden className={className} />;
	return (
		<img
			alt=""
			className={cn("shrink-0 rounded object-contain", className, logoClassName)}
			decoding="async"
			draggable={false}
			loading="lazy"
			onError={() => setFailedUrl(logoUrl)}
			src={logoUrl}
		/>
	);
}
