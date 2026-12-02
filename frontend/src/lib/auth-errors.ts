const MESSAGES: Record<string, string> = {
	ACCOUNT_NOT_FOUND: "Conta não encontrada.",
	CREDENTIAL_ACCOUNT_NOT_FOUND: "Esta conta não possui senha cadastrada.",
	EMAIL_CAN_NOT_BE_UPDATED: "Não foi possível alterar o e-mail.",
	EMAIL_NOT_VERIFIED: "Confirme seu e-mail antes de entrar.",
	FAILED_TO_CREATE_SESSION: "Não foi possível iniciar a sessão. Tente novamente.",
	FAILED_TO_CREATE_USER: "Não foi possível criar a conta. Tente novamente.",
	FAILED_TO_GET_SESSION: "Não foi possível validar sua sessão. Tente novamente.",
	FAILED_TO_UNLINK_LAST_ACCOUNT: "Não é possível remover sua única forma de acesso.",
	FAILED_TO_UPDATE_USER: "Não foi possível atualizar seus dados. Tente novamente.",
	INVALID_EMAIL: "E-mail inválido.",
	INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos.",
	INVALID_OTP: "Código inválido ou expirado. Tente novamente.",
	INVALID_PASSWORD: "Senha incorreta.",
	INVALID_TOKEN: "Link inválido ou expirado. Peça um novo.",
	OTP_EXPIRED: "Código inválido ou expirado. Tente novamente.",
	PASSWORD_TOO_LONG: "A senha é longa demais.",
	PASSWORD_TOO_SHORT: "A senha é curta demais.",
	SESSION_EXPIRED: "Sua sessão expirou. Entre novamente.",
	SESSION_NOT_FRESH: "Por segurança, entre novamente antes de continuar.",
	TOKEN_EXPIRED: "Link inválido ou expirado. Peça um novo.",
	TOO_MANY_ATTEMPTS: "Muitas tentativas neste código. Peça um novo.",
	USER_ALREADY_EXISTS: "Já existe uma conta com este e-mail.",
	USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Já existe uma conta com este e-mail. Use outro.",
	USER_EMAIL_NOT_FOUND: "E-mail não encontrado.",
	USER_NOT_FOUND: "Usuário não encontrado.",
	VALIDATION_ERROR: "Confira os dados informados e tente novamente.",
};

/** User-facing pt-BR text for an auth failure; the raw (English) server message is never shown. */
export const getAuthErrorMessage = (error: { code?: string; status?: number }) => {
	if (error.status === 429) return "Muitas tentativas. Aguarde um instante e tente novamente.";
	const known = error.code ? MESSAGES[error.code] : undefined;
	if (known) return known;
	if (error.status === 401) return "E-mail ou senha incorretos.";
	if (error.status === 403) return "Acesso não permitido.";
	if (error.status && error.status >= 500) return "Servidor indisponível. Tente novamente em instantes.";
	return "Não foi possível concluir. Tente novamente.";
};
