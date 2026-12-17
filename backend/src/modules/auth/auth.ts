import { betterAuth } from "better-auth/minimal";
import { multiSession } from "better-auth/plugins/multi-session";
import { adoptActiveSession } from "./adopt-session";
import { sendPasswordResetEmail, sendVerificationEmail } from "./email";
import { disabledOtpPaths, otpPlugin } from "./otp";
import { hashPassword, verifyPassword } from "./password";
import { prismaNextAdapter } from "./prisma-next-adapter";
import { authSecondaryStorage } from "./secondary-storage";
import { verificationDelivery } from "./verification-delivery";

const publicWebUrl = (process.env.PUBLIC_WEB_URL ?? "http://localhost:5173").replace(/\/$/, "");
const apiUrl = (process.env.BETTER_AUTH_URL ?? "http://localhost:3333").replace(/\/$/, "");

const sendVerificationCode = async (email: string): Promise<void> => {
	await auth.api.sendVerificationOTP({ body: { email, type: "email-verification" } });
};

export const auth = betterAuth({
	account: { modelName: "AuthAccount" },
	advanced: {
		// Tauri webviews call the API cross-site; default SameSite=Lax cookies would never be stored or sent.
		defaultCookieAttributes:
			process.env.NODE_ENV === "production" ? { sameSite: "none", secure: true } : undefined,
	},
	appName: "Zaimu",
	basePath: "/api/auth",
	baseURL: apiUrl,
	database: prismaNextAdapter(),
	disabledPaths: disabledOtpPaths,
	emailAndPassword: {
		autoSignIn: false,
		enabled: true,
		minPasswordLength: 8,
		password: {
			hash: hashPassword,
			verify: verifyPassword,
		},
		requireEmailVerification: true,
		resetPasswordTokenExpiresIn: 60 * 60,
		revokeSessionsOnPasswordReset: true,
		sendResetPassword: ({ token, user }) => sendPasswordResetEmail(user.email, token),
	},
	emailVerification: {
		autoSignInAfterVerification: true,
		expiresIn: 60 * 60 * 24,
		sendOnSignIn: true,
		sendOnSignUp: true,
		sendVerificationEmail: ({ token, user }, request) =>
			verificationDelivery(request) === "link"
				? sendVerificationEmail(user.email, token)
				: sendVerificationCode(user.email),
	},
	plugins: [otpPlugin, multiSession({ maximumSessions: 5 }), adoptActiveSession],
	rateLimit: {
		// Read-only validation must remain available when Redis cannot fence refreshes.
		customRules: {
			"/get-session": (request, rule) => (request.method === "GET" ? false : rule),
		},
		enabled: true,
		max: 100,
		window: 60,
	},
	secondaryStorage: authSecondaryStorage,
	secret: process.env.BETTER_AUTH_SECRET,
	session: {
		cookieCache: { enabled: false },
		deferSessionRefresh: true,
		modelName: "Session",
		preserveSessionInDatabase: false,
		storeSessionInDatabase: true,
	},
	trustedOrigins: [publicWebUrl, "tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"],
	user: {
		changeEmail: { enabled: true },
		// Foreign keys from every user-owned table cascade, so deleting the user removes the user data.
		deleteUser: { enabled: true },
		modelName: "User",
	},
	verification: { modelName: "Verification", storeInDatabase: true },
});

export type AuthSession = typeof auth.$Infer.Session;
