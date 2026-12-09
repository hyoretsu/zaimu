import { AccountTransfersController } from "./modules/account-transfers/infra/AccountTransfersController";
import {
	AccountsController,
	BalanceAdjustmentsController,
	FinancialAccountYieldHolidaysController,
	FinancialAccountYieldsController,
	InstitutionsController,
} from "./modules/accounts/infra";
import { AiController } from "./modules/ai/infra";
import { inheritAuthSession } from "./modules/auth/session";
import { BankSyncController } from "./modules/bank-sync/infra/BankSyncController";
import { createBatchController } from "./modules/batch/infra/elysia/BatchController";
import { CreditCardImportsController } from "./modules/credit-card-imports/infra";
import { CreditCardsController } from "./modules/creditCards/infra";
import { CurrenciesController } from "./modules/currencies/infra/CurrenciesController";
import { CurrencyPreferencesController } from "./modules/currencies/infra/CurrencyPreferencesController";
import { DashboardController } from "./modules/dashboard/infra";
import { DebtsController } from "./modules/debts/infra";
import { FinancialHistoryController } from "./modules/financial-history/infra/FinancialHistoryController";
import { LoansController } from "./modules/loans/infra";
import { MonthlyBudgetsController } from "./modules/monthly-budgets/infra/MonthlyBudgetsController";
import { NetworksController } from "./modules/networks/infra";
import { NotificationsController } from "./modules/notifications/NotificationsController";
import { RealtimeController } from "./modules/realtime/infra/RealtimeController";
import { RecurringController } from "./modules/recurring/infra";
import { ReferenceRateController } from "./modules/reference-rates/infra/ReferenceRateController";
import { DataSharesController } from "./modules/sharing/infra/DataSharesController";
import { StoresController } from "./modules/stores/infra";
import { SyncController } from "./modules/sync";
import { TagsController } from "./modules/tags/infra";
import { TaxesController } from "./modules/taxes/TaxesController";
import { TransactionImportsController } from "./modules/transaction-imports/infra";
import { TransactionsController } from "./modules/transactions/infra";
import { UpgradeController } from "./modules/upgrades/UpgradeController";
import { WebhooksController } from "./modules/webhooks";
import { YieldCalendarController } from "./modules/yield-calendar/YieldCalendarController";
import { app } from "./shared/infra/elysia";

export const server = app.use([
	AccountTransfersController,
	DataSharesController,
	NotificationsController,
	MonthlyBudgetsController,
	TaxesController,
	YieldCalendarController,
	CurrencyPreferencesController,
	FinancialHistoryController,
	CurrenciesController,
	ReferenceRateController,
	BankSyncController,
	AiController,
	AccountsController,
	BalanceAdjustmentsController,
	InstitutionsController,
	NetworksController,
	FinancialAccountYieldHolidaysController,
	FinancialAccountYieldsController,
	TransactionsController,
	TransactionImportsController,
	CreditCardImportsController,
	CreditCardsController,
	LoansController,
	DebtsController,
	RecurringController,
	TagsController,
	StoresController,
	DashboardController,
	SyncController,
	UpgradeController,
	RealtimeController,
	WebhooksController,
]);

server.use(createBatchController(request => server.handle(request), inheritAuthSession));
