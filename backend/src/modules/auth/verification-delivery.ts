/**
 * Sign-up, unverified sign-in and resends confirm an address with a code. Changing the e-mail of an
 * existing account keeps the link: the new address belongs to nobody yet, and the code flow would
 * silently send nothing to it. Better Auth asks for that delivery from these two endpoints.
 */
export const verificationDelivery = (request?: Pick<Request, "url">): "code" | "link" => {
	const pathname = request ? new URL(request.url).pathname : "";
	return pathname.endsWith("/change-email") || pathname.endsWith("/verify-email") ? "link" : "code";
};
