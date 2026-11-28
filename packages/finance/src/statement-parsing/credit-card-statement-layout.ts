import type { CreditCardImportProvider, CreditCardStatement } from "./credit-card-statement";
import { StatementParseError } from "./statement-parse-error";

export interface CreditCardStatementLayout {
	id: string;
	matches: (text: string) => boolean;
	parse: (text: string) => CreditCardStatement;
	provider: CreditCardImportProvider;
}

/** Select by document structure, never by whether a parser happens to accept the text. */
export function selectCreditCardStatementLayout(
	text: string,
	provider: CreditCardImportProvider,
	layouts: readonly CreditCardStatementLayout[],
) {
	const providerLayouts = layouts.filter(layout => layout.provider === provider);
	if (!providerLayouts.length) throw new StatementParseError("Instituição de cartão não suportada");
	const matches = providerLayouts.filter(layout => layout.matches(text));
	if (!matches.length)
		throw new StatementParseError("Layout de fatura não reconhecido para esta instituição");
	if (matches.length > 1)
		throw new StatementParseError("Não foi possível identificar um único layout para esta fatura");
	return matches[0]!;
}
