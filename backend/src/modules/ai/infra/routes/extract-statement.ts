import Elysia from "elysia";
import { assertBalanceAccountOwnership, requireUserId } from "~/modules/auth";
import {
	ExtractStatementDTO,
	ExtractStatementReturn,
	extractStatementWithAi,
} from "../../application/statement-extraction";

export const extractStatementRoutes = new Elysia().post(
	"/extract-statement",
	async ({ body, request }) => {
		const userId = await requireUserId(request);
		await assertBalanceAccountOwnership(body.financialAccountId, userId);
		return extractStatementWithAi(userId, body);
	},
	{
		body: ExtractStatementDTO,
		detail: { operationId: "extractAiStatement" },
		parse: "multipart/form-data",
		response: ExtractStatementReturn,
	},
);
