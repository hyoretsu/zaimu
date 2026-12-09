import { t } from "elysia";

export const PatchAiSettingsDTO = t.Object({ enabled: t.Boolean() });
export type PatchAiSettingsDTO = typeof PatchAiSettingsDTO.static;

export const AiSettingsReturn = t.Object({
	available: t.Boolean(),
	consentAt: t.Nullable(t.String()),
	enabled: t.Boolean(),
});
export type AiSettingsReturn = typeof AiSettingsReturn.static;
