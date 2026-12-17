import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { parseCookies } from "better-auth/cookies";

/**
 * Sessions opened before multi-session was enabled have no `_multi-` cookie, so they would be
 * dropped the moment another account signs in. Listing the device sessions registers the active one.
 */
export const adoptActiveSession = {
	hooks: {
		after: [
			{
				handler: createAuthMiddleware(async ctx => {
					const config = ctx.context.authCookies.sessionToken;
					const cookies = parseCookies(ctx.headers?.get("cookie") ?? "");
					const token = await ctx.getSignedCookie(config.name, ctx.context.secret);
					if (!token) return;
					const multiName = `${config.name}_multi-${token.toLowerCase()}`;
					if (cookies.get(multiName)) return;
					await ctx.setSignedCookie(multiName, token, ctx.context.secret, config.attributes);
				}),
				matcher: context => context.path === "/multi-session/list-device-sessions",
			},
		],
	},
	id: "adopt-active-session",
} satisfies BetterAuthPlugin;
