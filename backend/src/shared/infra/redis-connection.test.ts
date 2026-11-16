import { afterEach, describe, expect, test } from "bun:test";
import { createRecoveringRedisClient } from "./redis-connection";

// Minimal RESP server: answers every command with +PONG after an optional accept delay.
function pongServer(acceptDelayMs: () => number) {
	type Connection = Bun.Socket<{ ready: boolean; pending: Uint8Array[] }>;
	const respond = (socket: Connection, data: Uint8Array) => {
		if (!socket.data.ready) return void socket.data.pending.push(new Uint8Array(data));
		const text = Buffer.from(data).toString();
		for (const command of text.split("*").slice(1))
			socket.write(/HELLO/i.test(command) ? "%1\r\n+proto\r\n:3\r\n" : "+PONG\r\n");
	};
	return Bun.listen<{ ready: boolean; pending: Uint8Array[] }>({
		hostname: "127.0.0.1",
		port: 0,
		socket: {
			data: respond,
			async open(socket) {
				socket.data = { pending: [], ready: false };
				await Bun.sleep(acceptDelayMs());
				socket.data.ready = true;
				for (const chunk of socket.data.pending.splice(0)) respond(socket, chunk);
			},
		},
	});
}

const cleanup: Array<() => void> = [];
afterEach(() => {
	for (const close of cleanup.splice(0)) close();
});

describe("createRecoveringRedisClient", () => {
	test("a first connection slower than the timeout does not fail the client forever", async () => {
		let delay = 400;
		const server = pongServer(() => delay);
		cleanup.push(() => server.stop(true));
		const client = createRecoveringRedisClient(`redis://127.0.0.1:${server.port}`, {
			connectionTimeout: 100,
		});
		cleanup.push(() => client.close());
		await expect(client.send("PING", [])).rejects.toMatchObject({ code: "ERR_REDIS_CONNECTION_TIMEOUT" });
		delay = 0;
		let recovered: unknown;
		for (let attempt = 0; attempt < 20 && recovered !== "PONG"; attempt++) {
			await Bun.sleep(50);
			recovered = await client.send("PING", []).catch(() => undefined);
		}
		expect(recovered).toBe("PONG");
	});
});
