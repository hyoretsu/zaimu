export const MIN_PASSWORD_LENGTH = 8;

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** The message to show for a new password and its confirmation, or null when both are acceptable. */
export const newPasswordError = (password: string, confirmation: string) => {
	if (password.length < MIN_PASSWORD_LENGTH) return "A senha precisa ter pelo menos 8 caracteres.";
	if (password !== confirmation) return "As senhas não coincidem.";
	return null;
};

/** 0 (empty) to 4. A visual hint only; the server enforces the minimum length. */
export const passwordStrength = (password: string) => {
	if (!password) return 0;
	const score = [
		password.length >= MIN_PASSWORD_LENGTH,
		/[a-z]/.test(password) && /[A-Z]/.test(password),
		/\d/.test(password),
		/[^A-Za-z0-9]/.test(password) || password.length >= 12,
	].filter(Boolean).length;
	return Math.max(1, score);
};
