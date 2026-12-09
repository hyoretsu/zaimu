/**
 * Masks identifiers before text leaves the server. Order matters: the most specific patterns run first so a
 * CNPJ is not consumed as a card number. Amounts ("1.234,56") and dates are intentionally left alone.
 */
const rules: [RegExp, string][] = [
	[/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[EMAIL]"],
	[/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[CHAVE_PIX]"],
	[/(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d)/g, "[CNPJ]"],
	[/(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g, "[CPF]"],
	[/(?<![\d,.])\+55[\s-]?\(?\d{2}\)?[\s-]?9?\d{4}[\s-]?\d{4}(?![\d,.])/g, "[TELEFONE]"],
	[/(?<![\d,.])(?:\d[ -]?){12,18}\d(?![\d,.])/g, "[CARTAO]"],
	[/(?<![\d,.])(?:\+?55[\s-]?)?\(?\d{2}\)?[\s-]?9?\d{4}[\s-]?\d{4}(?![\d,.])/g, "[TELEFONE]"],
	[/(?<![\d,.])\d{4,}-[\dxX](?![\d,.])/g, "[CONTA]"],
	[/(?<![\d,.])\d{8,}(?![\d,.])/g, "[NUMERO]"],
];

export const redact = (text: string) =>
	rules.reduce((current, [pattern, mask]) => current.replace(pattern, mask), text);
