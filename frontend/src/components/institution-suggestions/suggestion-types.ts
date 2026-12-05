import type { IconType } from "react-icons";
import { LuLandmark, LuLink, LuNetwork } from "react-icons/lu";

export type SuggestionType = "INSTITUTION" | "MERGE" | "NETWORK";

export interface SuggestionTypeInfo {
	description: string;
	icon: IconType;
	label: string;
}

export const SUGGESTION_TYPES: Record<SuggestionType, SuggestionTypeInfo> = {
	INSTITUTION: {
		description:
			"Indique uma instituição nova ou corrija uma existente: nome, países, fechamento de fatura, regras de cartão, perfis e políticas de rendimento em uma única sugestão.",
		icon: LuLandmark,
		label: "Nova ou editar instituição",
	},
	MERGE: {
		description:
			"Associe uma instituição criada por você, ou uma incompleta encontrada pela sincronização bancária, a uma já aprovada no catálogo.",
		icon: LuLink,
		label: "Mesclar duplicata",
	},
	NETWORK: {
		description: "Indique uma rede cripto que ainda não existe no catálogo, como Sui ou Aptos.",
		icon: LuNetwork,
		label: "Rede",
	},
};
