const aiErrorMessages: Record<string, string> = {
	AI_CONSENT_REQUIRED: "Ative a assistência por IA nas configurações para usar este recurso.",
	AI_INVALID_OUTPUT: "A IA devolveu uma resposta inválida. Tente novamente.",
	AI_QUOTA_EXCEEDED: "Limite diário de usos da IA atingido. Tente novamente amanhã.",
	AI_UNAVAILABLE: "A assistência por IA está indisponível no momento.",
};

/** Translates an AI error code into a message; the raw code is never shown to the user. */
export function aiErrorMessage(error: unknown) {
	const message = error instanceof Error ? error.message : "";
	// The shared client replaces HTTP 429 (which is also the daily quota) with a generic text.
	if (message.startsWith("Muitas solicitações")) return aiErrorMessages.AI_QUOTA_EXCEEDED;
	return aiErrorMessages[message] ?? "Não foi possível obter sugestões da IA.";
}
