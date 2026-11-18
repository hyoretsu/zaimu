export function accountDefaultEligibility(type: string, isHidden: boolean) {
	return {
		card: !isHidden && type === "CREDIT_CARD",
		primary: !isHidden && ["CHECKING", "CASH"].includes(type),
		statements: !isHidden && ["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(type),
	};
}
