import type { InfiniteData } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { TransactionImport, TransactionImportItem } from "@/lib/api";

/** How long an approved item stays as "Aprovada" after it leaves the refreshed review. */
const FLASH_MS = 1150;

/**
 * Keeps items whose approval the user requested for a moment after the refreshed review drops them, so the row can
 * confirm the approval before disappearing. Items that leave for any other reason vanish right away.
 */
export function useApprovedFlash(data: InfiniteData<TransactionImport> | undefined) {
	const requested = useRef(new Set<string>());
	const previous = useRef(new Map<string, TransactionImportItem>());
	const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
	const [approved, setApproved] = useState<ReadonlyMap<string, TransactionImportItem>>(new Map());

	useEffect(() => {
		if (!data) return;
		const current = new Map(data.pages.flatMap(page => page.items).map(item => [item.id, item]));
		const gone = [...previous.current.values()].filter(
			item => !current.has(item.id) && requested.current.has(item.id),
		);
		previous.current = current;
		if (!gone.length) return;
		for (const item of gone) requested.current.delete(item.id);
		const update = (add: boolean) =>
			setApproved(state => {
				const next = new Map(state);
				for (const item of gone) {
					if (add) next.set(item.id, item);
					else next.delete(item.id);
				}
				return next;
			});
		update(true);
		const timer = setTimeout(() => {
			timers.current.delete(timer);
			update(false);
		}, FLASH_MS);
		timers.current.add(timer);
	}, [data]);

	useEffect(() => {
		const pending = timers.current;
		return () => {
			for (const timer of pending) clearTimeout(timer);
		};
	}, []);

	return {
		approved,
		/** Forget requests whose approval failed, so a later removal is not mistaken for an approval. */
		forget: (ids: string[]) => {
			for (const id of ids) requested.current.delete(id);
		},
		request: (ids: string[]) => {
			for (const id of ids) requested.current.add(id);
		},
		reset: () => {
			requested.current.clear();
			previous.current = new Map();
			setApproved(new Map());
		},
	};
}
