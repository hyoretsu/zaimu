import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	getFinancialInstitutionsNotifications,
	postFinancialInstitutionsNotificationsByIdRead,
	postFinancialInstitutionsNotificationsReadAll,
} from "@/lib/api";
import { IDLE_POLL_MS } from "@/lib/poll-interval";
import { useAuthStore } from "@/stores/auth";

export const notificationsKey = (userId: string | undefined) => ["institution-notifications", userId];

export type AppNotification = Awaited<
	ReturnType<typeof getFinancialInstitutionsNotifications>
>["data"][number];

/**
 * Reading a notification deletes it on the server, so the feed drops the matching rows locally.
 * Without `match`, every row goes (mark all as read).
 */
export function removeNotifications(
	queryClient: QueryClient,
	userId: string | undefined,
	match?: (notification: AppNotification) => boolean,
) {
	queryClient.setQueryData<AppNotification[]>(
		notificationsKey(userId),
		rows => rows && (match ? rows.filter(row => !match(row)) : []),
	);
}

/** Notifications of the signed-in user; guests have none. */
export function useNotifications() {
	const guest = useAuthStore(state => state.isGuestMode);
	const authenticated = useAuthStore(state => state.isAuthenticated);
	const userId = useAuthStore(state => state.user?.id);
	const query = useQuery({
		enabled: authenticated && !guest,
		queryFn: () => getFinancialInstitutionsNotifications({}).then(result => result.data),
		queryKey: notificationsKey(userId),
		// Realtime pushes refresh the feed (lib/realtime-operations.ts). Admin review requests and review
		// results for authors without an account at the institution have no push, so a slow poll remains.
		refetchInterval: IDLE_POLL_MS,
		retry: false,
	});
	const unread = query.data?.filter(item => !item.readAt).length ?? 0;
	return { guest, query, unread };
}

export function useMarkNotificationRead() {
	const userId = useAuthStore(state => state.user?.id);
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) =>
			postFinancialInstitutionsNotificationsByIdRead({ path: { id } }).then(result => result.data),
		onSuccess: (_, id) => removeNotifications(queryClient, userId, row => row.id === id),
	});
}

export function useMarkAllNotificationsRead() {
	const userId = useAuthStore(state => state.user?.id);
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => postFinancialInstitutionsNotificationsReadAll().then(result => result.data),
		onSuccess: () => removeNotifications(queryClient, userId),
	});
}
