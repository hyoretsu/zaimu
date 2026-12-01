import { emailOTP } from "better-auth/plugins/email-otp";
import { sendPasswordResetCodeEmail, sendVerificationCodeEmail } from "./email";

export const OTP_EXPIRES_IN_SECONDS = 60 * 10;

/**
 * Plugin routes Zaimu does not offer: passwordless sign-in (which can also create accounts) and
 * e-mail change by code. Codes only confirm an address or reset a password.
 */
export const disabledOtpPaths = [
	"/sign-in/email-otp",
	"/email-otp/request-email-change",
	"/email-otp/change-email",
	"/forget-password/email-otp",
];

export const otpPlugin = emailOTP({
	allowedAttempts: 3,
	disableSignUp: true,
	expiresIn: OTP_EXPIRES_IN_SECONDS,
	otpLength: 6,
	// Sign-up and unverified sign-in send a code instead of a link. Links already sent stay valid.
	overrideDefaultEmailVerification: true,
	sendVerificationOTP: async ({ email, otp, type }) => {
		if (type === "email-verification") await sendVerificationCodeEmail(email, otp);
		else if (type === "forget-password") await sendPasswordResetCodeEmail(email, otp);
	},
	storeOTP: "hashed",
});
