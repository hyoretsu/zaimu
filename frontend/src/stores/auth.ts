import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { authClient, getAuthErrorMessage } from "@/lib/auth-client";

export interface AuthUser {
	createdAt: Date;
	email: string;
	emailVerified: boolean;
	id: string;
	image?: null | string;
	name: string;
	updatedAt: Date;
}

/** A signed-in account of this device that can be switched to without a new login. */
export interface AuthAccount {
	token: string;
	user: AuthUser;
}

export interface AuthState {
	accounts: AuthAccount[];
	clearError: () => void;
	enableGuestMode: () => void;
	error: null | string;
	guestId: string;
	initialize: () => Promise<void>;
	isAuthenticated: boolean;
	isGuestMode: boolean;
	isInitialized: boolean;
	isLoading: boolean;
	isRateLimited: boolean;
	isSessionUnavailable: boolean;
	loadAccounts: () => Promise<void>;
	login: (email: string, password: string) => Promise<boolean>;
	logout: () => Promise<void>;
	/** The last sign-in was refused because the address is still unconfirmed. */
	needsEmailVerification: boolean;
	register: (name: string, email: string, password: string) => Promise<boolean>;
	/** Make another signed-in account the active one. */
	switchAccount: (token: string) => Promise<boolean>;
	user: AuthUser | null;
}

let initializing: Promise<void> | undefined;
let identityVersion = 0;

const generateGuestId = () => `guest_${crypto.randomUUID()}`;

export const useAuthStore = create<AuthState>()(
	persist(
		(set, get) => ({
			accounts: [],
			clearError: () => set({ error: null }),
			enableGuestMode: () => {
				identityVersion++;
				set({
					error: null,
					isAuthenticated: false,
					isGuestMode: true,
					isInitialized: true,
					isLoading: false,
					isRateLimited: false,
					isSessionUnavailable: false,
					user: null,
				});
			},
			error: null,
			guestId: generateGuestId(),
			initialize: () => {
				if (initializing) return initializing;
				const version = identityVersion;
				initializing = (async () => {
					set({ isLoading: true });
					try {
						let result = await authClient.getSession({ fetchOptions: { method: "POST" } });
						if (version !== identityVersion) return;
						if (
							result.error?.status === 503 ||
							result.error?.code === "METHOD_NOT_ALLOWED_DEFER_SESSION_REQUIRED"
						) {
							result = await authClient.getSession({ fetchOptions: { method: "GET" } });
						}
						const { data, error } = result;
						if (version !== identityVersion) return;
						if (error && error.status !== 401 && error.status !== 403) {
							set({
								error: getAuthErrorMessage(error),
								isInitialized: true,
								isLoading: false,
								isRateLimited: error.status === 429,
								isSessionUnavailable: true,
							});
							return;
						}
						set({
							error: error ? getAuthErrorMessage(error) : null,
							isAuthenticated: Boolean(data?.user),
							isGuestMode: data?.user ? false : useAuthStore.getState().isGuestMode,
							isInitialized: true,
							isLoading: false,
							isRateLimited: false,
							isSessionUnavailable: false,
							user: (data?.user as AuthUser | undefined) ?? null,
						});
					} catch {
						if (version !== identityVersion) return;
						set({
							error: "Servidor indisponível. Tente novamente em instantes.",
							isInitialized: true,
							isLoading: false,
							isRateLimited: false,
							isSessionUnavailable: true,
						});
					}
				})().finally(() => {
					initializing = undefined;
				});
				return initializing;
			},
			isAuthenticated: false,
			isGuestMode: false,
			isInitialized: false,
			isLoading: false,
			isRateLimited: false,
			isSessionUnavailable: false,
			loadAccounts: async () => {
				const read = async () => {
					const { data } = await authClient.multiSession.listDeviceSessions();
					return (data ?? []).map(item => ({
						token: item.session.token,
						user: item.user as AuthUser,
					}));
				};
				try {
					let accounts = await read();
					// The first call registers a session that predates multi-session; read again to see it.
					const activeId = get().user?.id;
					if (activeId && !accounts.some(account => account.user.id === activeId))
						accounts = await read();
					set({ accounts });
				} catch {
					// Keep the last known list; the switcher still works for the active account.
				}
			},
			login: async (email, password) => {
				const version = ++identityVersion;
				set({ error: null, isLoading: true, isRateLimited: false, needsEmailVerification: false });
				let result: Awaited<ReturnType<typeof authClient.signIn.email>>;
				try {
					result = await authClient.signIn.email({ email, password });
				} catch {
					if (version !== identityVersion) return false;
					set({ error: "Servidor indisponível. Tente novamente em instantes.", isLoading: false });
					return false;
				}
				if (version !== identityVersion) return false;
				const { data, error } = result;
				if (error || !data?.user) {
					set({
						error: error ? getAuthErrorMessage(error) : "Não foi possível entrar.",
						isLoading: false,
						isRateLimited: error?.status === 429,
						needsEmailVerification: error?.code === "EMAIL_NOT_VERIFIED",
					});
					return false;
				}
				set({
					error: null,
					isAuthenticated: true,
					isGuestMode: false,
					isInitialized: true,
					isLoading: false,
					isSessionUnavailable: false,
					user: data.user as AuthUser,
				});
				return true;
			},
			logout: async () => {
				await import("@/lib/push-notifications")
					.then(module => module.disablePushNotifications())
					.catch(() => undefined);
				const { accounts, user } = get();
				const current = accounts.find(account => account.user.id === user?.id);
				const others = accounts.filter(account => account !== current);
				const version = ++identityVersion;
				try {
					// With other accounts signed in, only end the active one: the server promotes the next.
					const { error } =
						current && others.length
							? await authClient.multiSession.revoke({ sessionToken: current.token })
							: await authClient.signOut();
					if (version !== identityVersion) return;
					if (error) {
						set({ error: getAuthErrorMessage(error), isLoading: false });
						return;
					}
				} catch {
					if (version === identityVersion)
						set({
							error: "Servidor indisponível. Tente novamente em instantes.",
							isLoading: false,
						});
					return;
				}
				if (current && others.length) {
					set({ accounts: others, error: null });
					await get().initialize();
					return;
				}
				set({
					accounts: [],
					error: null,
					isAuthenticated: false,
					isGuestMode: false,
					isInitialized: true,
					isLoading: false,
					isRateLimited: false,
					isSessionUnavailable: false,
					user: null,
				});
			},
			needsEmailVerification: false,
			register: async (name, email, password) => {
				set({ error: null, isLoading: true, isRateLimited: false });
				let result: Awaited<ReturnType<typeof authClient.signUp.email>>;
				try {
					result = await authClient.signUp.email({ email, name, password });
				} catch {
					set({ error: "Servidor indisponível. Tente novamente em instantes.", isLoading: false });
					return false;
				}
				const { error } = result;
				if (error) {
					set({
						error: getAuthErrorMessage(error),
						isLoading: false,
						isRateLimited: error.status === 429,
					});
					return false;
				}
				set({ error: null, isLoading: false });
				return true;
			},
			switchAccount: async token => {
				if (get().accounts.find(account => account.token === token)?.user.id === get().user?.id)
					return true;
				const version = ++identityVersion;
				set({ error: null, isLoading: true });
				try {
					const { error } = await authClient.multiSession.setActive({ sessionToken: token });
					if (version !== identityVersion) return false;
					if (error) {
						set({ error: getAuthErrorMessage(error), isLoading: false });
						return false;
					}
				} catch {
					if (version === identityVersion)
						set({
							error: "Servidor indisponível. Tente novamente em instantes.",
							isLoading: false,
						});
					return false;
				}
				await get().initialize();
				return true;
			},
			user: null,
		}),
		{
			name: "zaimu-auth",
			partialize: state => ({ guestId: state.guestId, isGuestMode: state.isGuestMode }),
			storage: createJSONStorage(() => localStorage),
		},
	),
);

export const getAuthHeader = (): HeadersInit => ({});
