import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import nodemailer from "nodemailer";
import { Client } from "pg";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_URL");
const password = "Primeira-senha-123";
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
/** A browser cookie jar: later Set-Cookie headers replace earlier ones, expired ones are dropped. */
const jar = new Map<string, string>();
const store = (response: Response) => {
	for (const header of response.headers.getSetCookie()) {
		const [pair] = header.split(";");
		const name = pair.slice(0, pair.indexOf("="));
		if (/max-age=0/i.test(header)) jar.delete(name);
		else jar.set(name, pair.slice(pair.indexOf("=") + 1));
	}
	return response;
};
const cookies = () => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
const get = (path: string) =>
	storage.mutate(() =>
		auth.handler(
			new Request(`http://127.0.0.1:3333/api/auth${path}`, {
				headers: {
					cookie: cookies(),
					origin: "http://127.0.0.1:5173",
					"x-forwarded-for": `10.1.${Math.floor(++client / 250)}.${client % 250}`,
				},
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

const register = async (email: string) => {
	await post("/sign-up/email", { email, name: email, password });
	await post("/email-otp/verify-email", { email, otp: lastCode() });
};
const accounts = async () =>
	((await (await get("/device-accounts/list")).json()) as { user: { email: string } }[])
		.map(item => item.user.email)
		.sort();

describe("várias contas no mesmo dispositivo", () => {
	test("entrar em outra conta mantém a anterior na lista", async () => {
		await register("a@example.com");
		await register("b@example.com");
		store(await post("/sign-in/email", { email: "a@example.com", password }, cookies()));
		expect(await accounts()).toEqual(["a@example.com"]);
		store(await post("/sign-in/email", { email: "b@example.com", password }, cookies()));
		expect(await accounts()).toEqual(["a@example.com", "b@example.com"]);
	});

	test("sessão aberta antes do multi-session é adotada ao listar", async () => {
		jar.clear();
		store(await post("/sign-in/email", { email: "a@example.com", password }));
		for (const name of [...jar.keys()]) if (name.includes("_multi-")) jar.delete(name);
		store(await get("/device-accounts/list"));
		store(await post("/sign-in/email", { email: "b@example.com", password }, cookies()));
		expect(await accounts()).toEqual(["a@example.com", "b@example.com"]);
	});
});
