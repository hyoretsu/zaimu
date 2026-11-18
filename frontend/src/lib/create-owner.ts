import { useAuthStore } from "@/stores/auth";

/** Guests never have shares, so only signed-in creates may name another owner; an empty owner is dropped. */
export function withoutGuestOwner<T extends { ownerId?: string }>(data: T): T {
	if (!useAuthStore.getState().isGuestMode && data.ownerId) return data;
	const { ownerId: _, ...rest } = data;
	return rest as T;
}

/** The server decides whether a create on someone else's behalf is allowed, so it cannot be done offline. */
export function assertOwnerOnline(ownerId?: string) {
	if (ownerId && !useAuthStore.getState().isGuestMode)
		throw new Error("Criar para outra pessoa exige conexão.");
}
