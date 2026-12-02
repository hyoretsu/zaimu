export function userInitials(name: string | undefined | null) {
	const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
	if (!parts.length) return "Z";
	return (
		parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : (parts[0][1] ?? ""))
	).toUpperCase();
}

export function userFirstName(name: string | undefined | null) {
	return (name ?? "").trim().split(/\s+/)[0] ?? "";
}
