import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { parseCookies } from "better-auth/cookies";

/**
 * Lists the accounts signed in on this device. The multi-session plugin's own list reads only the
 * Redis cache (`findSessions`), so any session missing from it vanished from the switcher; this
 * reads each one with `findSession`, which falls back to PostgreSQL. It also registers the active
 * session when it predates multi-session, so signing in to another account no longer drops it.
 */
export const deviceAccounts = {
	endpoints: {
		listDeviceAccounts: createAuthEndpoint(
			"/device-accounts/list",
			{ method: "GET", requireHeaders: true },
			async ctx => {
				const config = ctx.context.authCookies.sessionToken;
				const cookies = parseCookies(ctx.headers?.get("cookie") ?? "");
				const tokens = new Set<string>();
				for (const name of cookies.keys()) {
					if (!name.includes("_multi-")) continue;
					const token = await ctx.getSignedCookie(name, ctx.context.secret);
					if (typeof token === "string") tokens.add(token);
				}
				const active = await ctx.getSignedCookie(config.name, ctx.context.secret);
				if (
					typeof active === "string" &&
					!cookies.has(`${config.name}_multi-${active.toLowerCase()}`)
				) {
					tokens.add(active);
					await ctx.setSignedCookie(
						`${config.name}_multi-${active.toLowerCase()}`,
						active,
						ctx.context.secret,
						config.attributes,
					);
				}
				const found = await Promise.all(
					[...tokens].map(token => ctx.context.internalAdapter.findSession(token)),
				);
				const seen = new Set<string>();
				const accounts = [] as {
					session: { token: string };
					user: NonNullable<(typeof found)[number]>["user"];
				}[];
				for (const entry of found) {
					if (!entry || entry.session.expiresAt <= new Date() || seen.has(entry.user.id)) continue;
					seen.add(entry.user.id);
					accounts.push({ session: { token: entry.session.token }, user: entry.user });
				}
				return ctx.json(accounts);
			},
		),
	},
	id: "device-accounts",
} satisfies BetterAuthPlugin;
