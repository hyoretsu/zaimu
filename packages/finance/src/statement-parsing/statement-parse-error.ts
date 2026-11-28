/** Raised when statement text cannot be read. Carries a user-facing Portuguese message. */
export class StatementParseError extends Error {
	override name = "StatementParseError";
}
