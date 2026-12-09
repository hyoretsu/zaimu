import Elysia from "elysia";
import { inheritAuthSession, requireUserId } from "~/modules/auth";
import { askAssistant } from "../../application/assistant/ask-assistant";
import { AskAssistantDTO, AskAssistantReturn } from "../../application/assistant/AssistantDTO";

/** Headers an in-process read needs to see exactly what the caller sees (session, shared view, currency). */
const forwarded = ["cookie", "authorization", "origin", "x-currency", "x-zaimu-view", "x-correlation-id"];

/** Reads the app's own GET routes in-process, with the caller's credentials; never writes. */
const dispatcherFor = (request: Request) => async (path: string) => {
	// Variable specifier keeps the type graph acyclic (server -> AiController -> this route -> server).
	const specifier = "../../../../server";
	const { server } = (await import(specifier)) as {
		server: { handle: (request: Request) => Response | Promise<Response> };
	};
	const headers = new Headers();
	for (const name of forwarded)
		if (request.headers.has(name)) headers.set(name, request.headers.get(name)!);
	const child = new Request(new URL(path, request.url).toString(), { headers, method: "GET" });
	inheritAuthSession(request, child);
	const response = await server.handle(child);
	if (!response.ok) throw new Error(`assistant read failed (${response.status})`);
	return response.json();
};

export const assistantRoutes = new Elysia().post(
	"/assistant",
	async ({ body, request }) =>
		askAssistant(await requireUserId(request), body, { dispatch: dispatcherFor(request) }),
	{
		body: AskAssistantDTO,
		detail: { operationId: "askAiAssistant" },
		response: AskAssistantReturn,
	},
);
