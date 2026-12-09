import { describe, expect, test } from "bun:test";
import { redact } from "./redact";

describe("redact", () => {
	test("masks CPF and CNPJ formatted or bare", () => {
		expect(redact("CPF 123.456.789-09 e 12345678909")).toBe("CPF [CPF] e [CPF]");
		expect(redact("CNPJ 12.345.678/0001-95 / 12345678000195")).toBe("CNPJ [CNPJ] / [CNPJ]");
	});
	test("masks e-mail", () => {
		expect(redact("PIX para joao.silva+x@mail.com.br ok")).toBe("PIX para [EMAIL] ok");
	});
	test("masks phone numbers", () => {
		expect(redact("ligar (11) 91234-5678")).toBe("ligar [TELEFONE]");
		expect(redact("+55 11 91234-5678")).toBe("[TELEFONE]");
	});
	test("masks card and account sequences", () => {
		expect(redact("cartao 4111 1111 1111 1111")).toBe("cartao [CARTAO]");
		expect(redact("conta 12345-6")).toBe("conta [CONTA]");
	});
	test("masks random Pix keys", () => {
		expect(redact("chave 123e4567-e89b-12d3-a456-426614174000")).toBe("chave [CHAVE_PIX]");
	});
	test("keeps amounts and dates", () => {
		expect(redact("Mercado R$ 1.234,56 em 2025-03-10")).toBe("Mercado R$ 1.234,56 em 2025-03-10");
	});
});
