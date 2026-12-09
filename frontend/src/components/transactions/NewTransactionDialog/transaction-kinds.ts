import type { IconType } from "react-icons";
import {
	LuArrowDownLeft,
	LuArrowLeftRight,
	LuArrowUpRight,
	LuCreditCard,
	LuTrendingUp,
} from "react-icons/lu";

/** What the user is registering: a card purchase or one of the cash movement types. */
export type TransactionKind = "CARD" | "EXPENSE" | "INCOME" | "TRANSFER" | "YIELD";

export interface TransactionKindInfo {
	color: string;
	description: string;
	icon: IconType;
	id: TransactionKind;
	label: string;
	/** Example shown on the picker tile. */
	sample: string;
	/** Label of the first (required) step. */
	stepLabel: string;
	title: string;
}

export const TRANSACTION_KINDS: TransactionKindInfo[] = [
	{
		color: "#ff6b81",
		description: "Débito, Pix, boleto ou dinheiro",
		icon: LuArrowUpRight,
		id: "EXPENSE",
		label: "Saída",
		sample: "- R$ 89,90 · Pix",
		stepLabel: "Saída",
		title: "Nova saída",
	},
	{
		color: "#a78bfa",
		description: "Crédito à vista ou parcelado",
		icon: LuCreditCard,
		id: "CARD",
		label: "Compra no cartão",
		sample: "3x de R$ 120,00",
		stepLabel: "Compra",
		title: "Nova compra",
	},
	{
		color: "#22e39a",
		description: "Salário, venda ou reembolso",
		icon: LuArrowDownLeft,
		id: "INCOME",
		label: "Entrada",
		sample: "+ R$ 4.500,00",
		stepLabel: "Entrada",
		title: "Nova entrada",
	},
	{
		color: "#60a5fa",
		description: "Entre suas contas",
		icon: LuArrowLeftRight,
		id: "TRANSFER",
		label: "Transferência",
		sample: "Conta → Reserva",
		stepLabel: "Transferir",
		title: "Nova transferência",
	},
	{
		color: "#fbbf24",
		description: "Juros de conta ou investimento",
		icon: LuTrendingUp,
		id: "YIELD",
		label: "Rendimento",
		sample: "+ R$ 32,18",
		stepLabel: "Rendimento",
		title: "Novo rendimento",
	},
];

export const transactionKindInfo = (kind: TransactionKind) =>
	TRANSACTION_KINDS.find(item => item.id === kind) ?? TRANSACTION_KINDS[0]!;

/** Design accent (violet) shared by the dialog controls. */
export const ACCENT = "oklch(0.55 0.21 285)";
