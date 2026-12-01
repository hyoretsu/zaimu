import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	getFinancialInstitutionsNotifications,
	postFinancialInstitutionsNotificationsByIdRead,
	postFinancialInstitutionsNotificationsReadAll,
} from "@/lib/api";
import { useAuthStore } from "@/stores/auth";

export const notificationsKey = (userId: string | undefined) => ["institution-notifications", userId];

/** Notifications of the signed-in user; guests have none. */
export function useNotifications() {
	const guest = useAuthStore(state => state.isGuestMode);
	const authenticated = useAuthStore(state => state.isAuthenticated);
	const userId = useAuthStore(state => state.user?.id);
	const query = useQuery({
		enabled: authenticated && !guest,
		queryFn: () => getFinancialInstitutionsNotifications({}).then(result => result.data),
		queryKey: notificationsKey(userId),
		refetchInterval: 60_000,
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
		onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationsKey(userId) }),
	});
}

export function useMarkAllNotificationsRead() {
	const userId = useAuthStore(state => state.user?.id);
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => postFinancialInstitutionsNotificationsReadAll().then(result => result.data),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationsKey(userId) }),
	});
}
