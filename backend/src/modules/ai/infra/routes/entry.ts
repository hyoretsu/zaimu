import Elysia from "elysia";
import { requireUserId } from "~/modules/auth";
import { parseEntry } from "../../application/entry-parsing";
import { ParseEntryDTO, ParseEntryReturn } from "./EntryDTO";

/** Returns a draft to pre-fill the existing forms; it never writes a transaction. */
export const entryRoutes = new Elysia().post(
	"/parse-entry",
	async ({ body, request }) => parseEntry(await requireUserId(request), body),
	{
		body: ParseEntryDTO,
		detail: { operationId: "parseAiEntry" },
		response: ParseEntryReturn,
	},
);
