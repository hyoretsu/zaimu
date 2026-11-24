import type { ReactNode } from "react";
import { useOwnerName } from "./use-owner-name";

/** Small `Nome: valor` line under a headline total, one per person sharing data with the user. */
export function OwnerTotalLine({ children, ownerId }: { children: ReactNode; ownerId: string }) {
	const name = useOwnerName(ownerId);
	return (
		<p className="mt-1 text-sm font-medium opacity-80">
			{name}: {children}
		</p>
	);
}
