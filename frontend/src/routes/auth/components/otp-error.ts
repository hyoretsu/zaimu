export const CONNECTION_ERROR = "Não foi possível conectar. Verifique sua conexão e tente novamente.";

export const otpErrorMessage = (error: { code?: string; status?: number }) => {
	if (error.status === 429) return "Muitas tentativas. Aguarde um instante e tente novamente.";
	if (error.code === "TOO_MANY_ATTEMPTS") return "Muitas tentativas neste código. Peça um novo.";
	if (error.code === "INVALID_OTP" || error.code === "OTP_EXPIRED")
		return "Código inválido ou expirado. Tente novamente.";
	return "Não foi possível concluir. Tente novamente.";
};

/** Runs an auth request and resolves to the message to show, or null on success. */
export const authRequestError = async (
	request: () => Promise<{ error: { code?: string; status?: number } | null }>,
) => {
	try {
		const { error } = await request();
		return error ? otpErrorMessage(error) : null;
	} catch {
		return CONNECTION_ERROR;
	}
};
