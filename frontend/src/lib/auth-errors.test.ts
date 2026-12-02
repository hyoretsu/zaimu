import { describe, expect, test } from "bun:test";
import { getAuthErrorMessage } from "./auth-errors";

describe("getAuthErrorMessage", () => {
	test("translates known codes", () => {
		expect(getAuthErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 })).toBe(
			"E-mail ou senha incorretos.",
		);
		expect(getAuthErrorMessage({ code: "EMAIL_NOT_VERIFIED", status: 403 })).toBe(
			"Confirme seu e-mail antes de entrar.",
		);
	});

	test("never shows the raw server message", () => {
		const error = { code: "SOMETHING_NEW", message: "Something broke", status: 400 };
		expect(getAuthErrorMessage(error)).toBe("Não foi possível concluir. Tente novamente.");
	});
});
