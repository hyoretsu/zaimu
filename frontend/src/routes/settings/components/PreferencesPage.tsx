import { PageHeader } from "@/components/ui/PageHeader";
import { AiSettings } from "./AiSettings";
import { CountrySettings } from "./CountrySettings";
import { CryptoPrecisionSettings } from "./CryptoPrecisionSettings";
import { CurrencySettings } from "./CurrencySettings";
import { InvoicePaymentSettings } from "./InvoicePaymentSettings";
import { PushNotificationsToggle } from "./PushNotificationsToggle";
import { ThemeSettings } from "./ThemeSettings";
import { TimeFormatSettings } from "./TimeFormatSettings";
import { TimeZoneSettings } from "./TimeZoneSettings";

export function PreferencesPage() {
	return (
		<div className="bg-background mx-auto min-h-screen w-full max-w-5xl lg:py-10">
			<PageHeader
				backTo="/settings"
				className="px-4 pt-6 pb-8 lg:px-8"
				description="Moeda, região, formatos, aparência e notificações"
				title="Preferências"
			/>
			<div className="space-y-6 px-4 pb-8">
				<CurrencySettings />
				<CryptoPrecisionSettings />
				<CountrySettings />
				<TimeZoneSettings />
				<TimeFormatSettings />
				<InvoicePaymentSettings />
				<ThemeSettings />
				<div className="animate-fade-in" style={{ animationDelay: "0.1s" }}>
					<p className="section-header">Inteligência artificial</p>
					<AiSettings />
				</div>
				<div className="animate-fade-in" style={{ animationDelay: "0.15s" }}>
					<p className="section-header">Notificações</p>
					<PushNotificationsToggle />
				</div>
			</div>
		</div>
	);
}
