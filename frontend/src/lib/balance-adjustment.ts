type RemoteBalanceAdjustment = import("./api").GetBalanceAdjustmentsResponse[number];

/** Guest records retain their locally selected currency. */
export type BalanceAdjustment = Omit<RemoteBalanceAdjustment, "balance" | "calculatedBalance"> & {
	assetCode: string;
	balance: string;
	calculatedBalance?: string;
	currency?: string;
	/** Holding network; required for crypto accounts, null for fiat. The response schema omits it, so it is declared here. */
	networkId?: string | null;
};

/** Payload of create/update; `networkId` is sent only for crypto assets. */
export type BalanceAdjustmentInput = Pick<
	BalanceAdjustment,
	"assetCode" | "balance" | "date" | "financialAccountId" | "networkId"
>;
