import { expect, test } from "bun:test";
import { emptyDigits, writeDigits } from "./otp-digits";
import { otpErrorMessage } from "./otp-error";
import { isEmail, newPasswordError, passwordStrength } from "./validation";

test("validates e-mail and new passwords", () => {
	expect(isEmail(" voce@exemplo.com ")).toBe(true);
	expect(isEmail("voce@exemplo")).toBe(false);
	expect(newPasswordError("curta", "curta")).toContain("8 caracteres");
	expect(newPasswordError("senha-longa", "outra-senha")).toBe("As senhas não coincidem.");
	expect(newPasswordError("senha-longa", "senha-longa")).toBeNull();
});

test("scores password strength from empty to strong", () => {
	expect(passwordStrength("")).toBe(0);
	expect(passwordStrength("abc")).toBe(1);
	expect(passwordStrength("abcdefg1")).toBe(2);
	expect(passwordStrength("Abcdefg1")).toBe(3);
	expect(passwordStrength("Abcdefg1!")).toBe(4);
});

test("writes typed, replaced and pasted codes into the boxes", () => {
	const typed = writeDigits(emptyDigits(), 0, "4");
	expect(typed).toEqual({ focus: 1, next: ["4", "", "", "", "", ""] });
	expect(writeDigits(typed.next, 0, "47").next[0]).toBe("7");
	expect(writeDigits(typed.next, 0, "").next[0]).toBe("");
	expect(writeDigits(emptyDigits(), 3, "123 456")).toEqual({
		focus: 5,
		next: ["1", "2", "3", "4", "5", "6"],
	});
});

test("translates code errors", () => {
	expect(otpErrorMessage({ code: "INVALID_OTP", status: 400 })).toContain("inválido ou expirado");
	expect(otpErrorMessage({ code: "TOO_MANY_ATTEMPTS", status: 403 })).toContain("Peça um novo");
	expect(otpErrorMessage({ status: 429 })).toContain("Aguarde");
});
