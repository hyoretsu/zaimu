const messages: Record<string, string> = {
	AI_CONSENT_REQUIRED: "Ative a assistência por IA em Configurações para usar este recurso.",
	AI_EXTRACTED_BATCH_NOT_BULK_APPROVABLE:
		"Extratos lidos por IA não podem ser aprovados em lote. Aprove cada transação individualmente depois de conferir.",
	AI_EXTRACTION_DATE_OUT_OF_PERIOD:
		"A IA encontrou lançamentos fora do período do extrato. Por segurança, nada foi importado.",
	AI_EXTRACTION_DUPLICATE_ITEMS:
		"A IA encontrou lançamentos repetidos no documento. Por segurança, nada foi importado.",
	AI_EXTRACTION_EMPTY: "A IA não encontrou nenhum lançamento neste documento.",
	AI_EXTRACTION_INVALID_AMOUNT:
		"A IA devolveu um valor inválido para algum lançamento. Por segurança, nada foi importado.",
	AI_EXTRACTION_INVALID_PERIOD:
		"A IA não conseguiu identificar o período do extrato. Por segurança, nada foi importado.",
	AI_EXTRACTION_TOTAL_MISMATCH:
		"A soma dos lançamentos lidos pela IA não confere com o total do documento. Por segurança, nada foi importado.",
	AI_INVALID_OUTPUT: "A IA não conseguiu produzir uma resposta confiável. Tente novamente.",
	AI_QUOTA_EXCEEDED: "Você atingiu o limite diário de uso da IA. Tente novamente amanhã.",
	AI_UNAVAILABLE: "A assistência por IA está indisponível no momento. Tente novamente mais tarde.",
};

/** Translates a stable AI error code into a clear pt-BR message; never exposes the raw code. */
export function aiErrorMessage(error: unknown, fallback = "Não foi possível concluir com a IA.") {
	const message = error instanceof Error ? error.message : "";
	if (messages[message]) return messages[message];
	// Other errors already carry readable text; only raw codes are hidden.
	return message && !/^[A-Z][A-Z0-9_]+$/.test(message) && !/^HTTP \d+$/.test(message) ? message : fallback;
}
