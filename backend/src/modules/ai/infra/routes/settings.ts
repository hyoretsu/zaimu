import Elysia from "elysia";
import { requireUserId } from "~/modules/auth";
import { getAiSettings, updateAiSettings } from "../../application/ai-settings";
import { AiSettingsReturn, PatchAiSettingsDTO } from "../AiDTO";

export const settingsRoutes = new Elysia()
	.get("/settings", async ({ request }) => getAiSettings(await requireUserId(request)), {
		detail: { operationId: "getAiSettings" },
		response: AiSettingsReturn,
	})
	.patch(
		"/settings",
		async ({ body, request }) => updateAiSettings(await requireUserId(request), body.enabled),
		{
			body: PatchAiSettingsDTO,
			detail: { operationId: "patchAiSettings" },
			response: AiSettingsReturn,
		},
	);
