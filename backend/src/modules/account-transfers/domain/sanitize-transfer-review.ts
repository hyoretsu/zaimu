/** Import reviews may embed IDs inside JSON. Never carry private cross-owner links. */
export function sanitizeTransferReview(
	value: unknown,
	privateIds: Set<string>,
	retainedIds: Set<string>,
	senderId: string,
	recipientId: string,
	key = "",
): unknown {
	if (/^(debtSplit|debtPerson|connection|credential)/i.test(key)) return null;
	if (Array.isArray(value))
		return value
			.map(item => sanitizeTransferReview(item, privateIds, retainedIds, senderId, recipientId, key))
			.filter(item => item !== null);
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value).map(([field, item]) => [
				field,
				sanitizeTransferReview(item, privateIds, retainedIds, senderId, recipientId, field),
			]),
		);
	if (typeof value !== "string" || !/(?:Id|Ids)$/.test(key) || /^external/i.test(key)) return value;
	if (key === "userId" && value === senderId) return recipientId;
	return privateIds.has(value) && !retainedIds.has(value) ? null : value;
}
