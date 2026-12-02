import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import nodemailer from "nodemailer";
import { Client } from "pg";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_URL");
const email = "otp-user@example.com";
const password = "Primeira-senha-123";
const nextPassword = "Segunda-senha-456";
const sent: { subject: string; text: string; to: string }[] = [];

let auth: typeof import("../auth").auth;
let storage: typeof import("../secondary-storage").authSecondaryStorage;
let closeDatabase: typeof import("~/shared/infra/sql").closeDatabase;
let transport: { mockRestore(): void };
let client = 0;

/** Every request comes from a different client, so the per-client rate limit does not mask the rules. */
const post = (path: string, body: object, cookie?: string) =>
	storage.mutate(() =>
		auth.handler(
			new Request(`http://127.0.0.1:3333/api/auth${path}`, {
				body: JSON.stringify(body),
				headers: {
					"content-type": "application/json",
					...(cookie ? { cookie } : {}),
					origin: "http://127.0.0.1:5173",
					"x-forwarded-for": `10.0.${Math.floor(++client / 250)}.${client % 250}`,
				},
				method: "POST",
			}),
		),
	);
const lastCode = () => sent.at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
const wrongCode = (code: string) => (code === "000000" ? "111111" : "000000");
const errorCode = async (response: Response) => ((await response.json()) as { code?: string }).code;

beforeAll(async () => {
	const database = new Client({ connectionString: url });
	await database.connect();
	await installContractFixture(
		database,
		await Bun.file(
			new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
		).json(),
	);
	await database.end();
	process.env.REDIS_URL = requireFixtureUrl("CACHE_TEST_REDIS_URL");
	transport = spyOn(nodemailer, "createTransport").mockImplementation((() => ({
		sendMail: async (message: (typeof sent)[number]) => sent.push(message),
	})) as never);
	({ auth } = await import("../auth"));
	({ authSecondaryStorage: storage } = await import("../secondary-storage"));
	({ closeDatabase } = await import("~/shared/infra/sql"));
	await storage.connect();
});

afterAll(async () => {
	transport?.mockRestore();
	await closeDatabase?.();
});

describe("autenticação por código", () => {
	test("cadastro envia um código que confirma o e-mail uma única vez", async () => {
		expect((await post("/sign-up/email", { email, name: "Pessoa Teste", password })).status).toBe(200);
		const code = lastCode();
		expect(code).toHaveLength(6);
		expect(sent.at(-1)?.to).toBe(email);
		expect((await post("/sign-in/email", { email, password })).status).toBe(403);

		const signInCode = lastCode();
		expect((await post("/email-otp/verify-email", { email, otp: wrongCode(signInCode) })).status).toBe(
			400,
		);
		expect((await post("/email-otp/verify-email", { email, otp: signInCode })).status).toBe(200);
		expect((await post("/email-otp/verify-email", { email, otp: signInCode })).status).toBe(400);
		expect((await post("/sign-in/email", { email, password })).status).toBe(200);
	});

	test("três erros invalidam o código", async () => {
		await post("/email-otp/request-password-reset", { email });
		const code = lastCode();
		for (let attempt = 0; attempt < 3; attempt++)
			await post("/email-otp/check-verification-otp", {
				email,
				otp: wrongCode(code),
				type: "forget-password",
			});
		const response = await post("/email-otp/check-verification-otp", {
			email,
			otp: code,
			type: "forget-password",
		});
		expect(await errorCode(response)).toBe("TOO_MANY_ATTEMPTS");
	});

	test("código redefine a senha e não pode ser reutilizado", async () => {
		await post("/email-otp/request-password-reset", { email });
		const otp = lastCode();
		expect(
			(await post("/email-otp/check-verification-otp", { email, otp, type: "forget-password" })).status,
		).toBe(200);
		expect((await post("/email-otp/reset-password", { email, otp, password: nextPassword })).status).toBe(
			200,
		);
		expect((await post("/email-otp/reset-password", { email, otp, password })).status).toBe(400);
		expect((await post("/sign-in/email", { email, password })).status).toBe(401);
		expect((await post("/sign-in/email", { email, password: nextPassword })).status).toBe(200);
	});

	test("e-mail desconhecido recebe a mesma resposta e nenhuma mensagem", async () => {
		const count = sent.length;
		const response = await post("/email-otp/request-password-reset", { email: "ninguem@example.com" });
		expect(response.status).toBe(200);
		expect(sent).toHaveLength(count);
	});

	test("trocar o e-mail da conta envia um link ao endereço novo", async () => {
		const signIn = await post("/sign-in/email", { email, password: nextPassword });
		const cookie = signIn.headers
			.getSetCookie()
			.map(value => value.split(";")[0])
			.join("; ");
		const newEmail = "otp-novo@example.com";
		expect((await post("/change-email", { newEmail }, cookie)).status).toBe(200);
		expect(sent.at(-1)?.to).toBe(newEmail);
		expect(sent.at(-1)?.text).toContain("/auth/verify-email?token=");
	});

	test("login sem senha e troca de e-mail por código ficam desativados", async () => {
		for (const path of [
			"/sign-in/email-otp",
			"/email-otp/request-email-change",
			"/email-otp/change-email",
			"/forget-password/email-otp",
		])
			expect((await post(path, { email, otp: "123456" })).status).toBe(404);
	});
});
