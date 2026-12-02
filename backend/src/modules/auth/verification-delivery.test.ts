import { expect, test } from "bun:test";
import { verificationDelivery } from "./verification-delivery";

const delivery = (path: string) => verificationDelivery({ url: `http://localhost:3333/api/auth${path}` });

test("only e-mail changes are confirmed by link", () => {
	expect(delivery("/sign-up/email")).toBe("code");
	expect(delivery("/sign-in/email")).toBe("code");
	expect(delivery("/send-verification-email")).toBe("code");
	expect(delivery("/change-email")).toBe("link");
	expect(delivery("/verify-email?token=abc")).toBe("link");
	expect(verificationDelivery()).toBe("code");
});
