import type {
	DataSharePermission,
	DataShareResourceType,
	DataShareScope,
	DataShareStatus,
} from "@/lib/api/data-shares";

// Backend enums are contracts: always render through these maps, falling back to the raw value.
export const scopeLabels: Record<DataShareScope, string> = {
	ALL: "Tudo",
	ENTITY: "Itens específicos",
	INSTITUTION: "Instituições",
	RESOURCE_TYPE: "Tipos de item",
	TAG: "Tags",
};
export const resourceTypeLabels: Record<DataShareResourceType, string> = {
	BUDGETS: "Orçamentos",
	CHECKING_ACCOUNTS: "Contas correntes e dinheiro",
	CREDIT_CARDS: "Cartões de crédito",
	INVESTMENTS: "Investimentos",
	LOANS: "Empréstimos",
	RECURRING: "Recorrências, assinaturas e salários",
	REWARDS: "Pontos e cashback",
	SAVINGS: "Poupanças",
};
export const permissionLabels: Record<DataSharePermission, string> = {
	EDIT: "Pode editar",
	VIEW: "Somente leitura",
};
export const statusLabels: Record<DataShareStatus, string> = {
	ACCEPTED: "Ativo",
	DECLINED: "Recusado",
	PENDING: "Aguardando aceite",
	REVOKED: "Encerrado",
};

export const label = <Key extends string>(map: Record<Key, string>, key: Key) => map[key] ?? key;
