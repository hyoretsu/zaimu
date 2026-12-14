import { CARD_NETWORKS, type CardNetwork } from "@zaimu/finance/card-identity";
import { LuCalendar, LuCreditCard, LuMinus, LuPlus } from "react-icons/lu";
import { FieldLabel } from "@/components/transactions/NewTransactionDialog/FieldLabel";
import { Button } from "@/components/ui/Button";
import { CARD_NETWORK_LABELS } from "@/lib/card-network";
import { cn } from "@/lib/utils";
import { lastFourInput, stepDay } from "./card-form";

const textInput =
	"h-[52px] w-full rounded-2xl border border-white/8 bg-white/3 px-4 text-[15px] text-[#f4f4f8] outline-none placeholder:text-[#6b6b7e] focus:border-[oklch(0.7_0.18_285/.6)] focus:bg-[oklch(0.55_0.21_285/.08)]";

/** Statement or due day with −/+ steppers and the next date it falls on. */
export function DayTile({
	day,
	label,
	next,
	onDayChange,
}: {
	day: number;
	label: string;
	next: string;
	onDayChange: (day: number) => void;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-2.5 rounded-[18px] border border-white/8 bg-white/3 p-3.5">
			<span className="flex items-center gap-[7px] text-[13px] font-semibold text-[#c4c4d2]">
				<LuCalendar aria-hidden="true" className="size-3.5 text-[#8b8b9e]" />
				{label} <span className="text-[#ff8a96]">*</span>
			</span>
			<div className="flex items-center justify-between gap-1.5">
				<Button
					aria-label={`${label}: dia anterior`}
					onClick={() => onDayChange(stepDay(day, -1))}
					size="icon-sm"
					type="button"
					variant="outline"
				>
					<LuMinus aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
				</Button>
				<span
					aria-live="polite"
					className="text-xl font-extrabold tracking-[-0.02em] whitespace-nowrap text-white tabular-nums"
				>
					Dia {day}
				</span>
				<Button
					aria-label={`${label}: próximo dia`}
					onClick={() => onDayChange(stepDay(day, 1))}
					size="icon-sm"
					type="button"
					variant="accent"
				>
					<LuPlus aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
				</Button>
			</div>
			<span className="text-center text-[11px] font-semibold text-[#a78bfa]">Próximo: {next}</span>
		</div>
	);
}

const GRID_MARK: Record<CardNetwork, string> = {
	AMEX: "AMEX",
	DINERS: "Diners",
	ELO: "elo",
	HIPERCARD: "Hiper",
	MASTERCARD: "",
	OTHER: "—",
	VISA: "VISA",
};

/** Network choice as a grid of marks; choosing the selected one clears it. */
export function NetworkGrid({
	onValueChange,
	value,
}: {
	onValueChange: (value: CardNetwork | null) => void;
	value: CardNetwork | null;
}) {
	return (
		<fieldset className="m-0 min-w-0 border-0 p-0">
			<legend className="mb-2.5 p-0 text-[13px] font-semibold text-[#c4c4d2]">Bandeira</legend>
			<div className="grid grid-cols-4 gap-2">
				{CARD_NETWORKS.map(network => {
					const on = value === network;
					return (
						<Button
							aria-pressed={on}
							className="h-14 min-w-0 flex-col gap-1 rounded-[14px] px-0 text-white"
							key={network}
							onClick={() => onValueChange(on ? null : network)}
							type="button"
							variant={on ? "accent" : "outline"}
						>
							{network === "MASTERCARD" ? (
								<span aria-hidden="true" className="flex items-center">
									<span className="size-4 rounded-full bg-[#eb001b]" />
									<span className="-ml-[7px] size-4 rounded-full bg-[#f79e1b] opacity-90 mix-blend-screen" />
								</span>
							) : (
								<span
									aria-hidden="true"
									className="text-sm leading-none font-black tracking-[-0.02em] italic"
								>
									{GRID_MARK[network]}
								</span>
							)}
							<span className="max-w-full truncate text-[10px] font-semibold text-[#8b8b9e]">
								{CARD_NETWORK_LABELS[network]}
							</span>
						</Button>
					);
				})}
			</div>
		</fieldset>
	);
}

/** Last four digits after a masked card number; pasting the whole number keeps only its end. */
export function LastFourField({
	error,
	onValueChange,
	value,
}: {
	error?: string | null;
	onValueChange: (value: string) => void;
	value: string;
}) {
	return (
		<div className="flex flex-col gap-2">
			<FieldLabel error={error} htmlFor="card-last-four-digits">
				Final do cartão
			</FieldLabel>
			<div
				className="flex h-14 items-center gap-3 rounded-2xl bg-white/3 px-4"
				style={{
					border: `1px solid ${error ? "rgba(255,77,109,.55)" : value.length === 4 ? "oklch(0.7 0.18 285 / .4)" : "rgba(255,255,255,.08)"}`,
					transition: "border-color .25s",
				}}
			>
				<LuCreditCard aria-hidden="true" className="size-[18px] shrink-0 text-[#8b8b9e]" />
				<span
					aria-hidden="true"
					className="truncate text-lg font-bold tracking-[.14em] text-[#5c5c6e]"
				>
					•••• •••• ••••
				</span>
				<input
					autoComplete="off"
					className="w-[72px] shrink-0 border-0 bg-transparent p-0 text-lg font-extrabold tracking-[.14em] text-white tabular-nums outline-none placeholder:text-[#6b6b7e]"
					id="card-last-four-digits"
					inputMode="numeric"
					name="card-last-four-digits"
					onChange={event => onValueChange(lastFourInput(event.currentTarget.value, value))}
					pattern="[0-9]{4}"
					placeholder="1234"
					type="text"
					value={value}
				/>
			</div>
			<span className="text-xs text-[#75758a]">
				Colar o número inteiro guarda só os 4 últimos dígitos.
			</span>
		</div>
	);
}

export function NameField({
	onValueChange,
	value,
}: {
	onValueChange: (value: string) => void;
	value: string;
}) {
	return (
		<div className="flex flex-col gap-2">
			<label className="text-[13px] font-semibold text-[#c4c4d2]" htmlFor="account-name">
				Nome
			</label>
			<input
				autoComplete="off"
				className={textInput}
				id="account-name"
				name="account-name"
				onChange={event => onValueChange(event.currentTarget.value)}
				placeholder="Ex: Cartão Gold"
				type="text"
				value={value}
			/>
		</div>
	);
}

/** Countries the institution operates in; the chosen one sets the default currency. */
export function CountryChips({
	countries,
	hasInstitution,
	onValueChange,
	value,
}: {
	countries: { code: string; currency: null | string; label: string }[];
	hasInstitution: boolean;
	onValueChange: (value: string) => void;
	value: string | undefined;
}) {
	return (
		<fieldset className="m-0 min-w-0 border-0 p-0">
			<legend className="mb-2.5 flex w-full items-center justify-between gap-2 p-0">
				<span className="text-[13px] font-semibold text-[#c4c4d2]">País</span>
				<span className="text-xs text-[#75758a]">
					{hasInstitution ? "Define a moeda padrão" : "Escolha a instituição primeiro"}
				</span>
			</legend>
			{countries.length ? (
				<div className="flex flex-wrap gap-2">
					{countries.map(country => {
						const on = country.code === value;
						return (
							<Button
								aria-pressed={on}
								className={cn("rounded-full font-bold", on ? "text-white" : "text-[#c4c4d2]")}
								key={country.code}
								onClick={() => onValueChange(country.code)}
								size="lg"
								type="button"
								variant={on ? "accent" : "outline"}
							>
								{country.label}
								{country.currency ? (
									<span className="text-[11px] font-semibold text-[#8b8b9e]">
										{country.currency}
									</span>
								) : null}
							</Button>
						);
					})}
				</div>
			) : null}
		</fieldset>
	);
}

export interface OwnerTile {
	color: string;
	description: string;
	disabled?: boolean;
	id: string;
	label: string;
}

/** Whose account receives the card: the user or an owner who shared editing rights. */
export function OwnerTiles({
	onValueChange,
	owners,
	value,
}: {
	onValueChange: (value: string) => void;
	owners: OwnerTile[];
	value: string;
}) {
	return (
		<fieldset className="m-0 min-w-0 border-0 p-0">
			<legend className="mb-2.5 p-0 text-[13px] font-semibold text-[#c4c4d2]">Cadastrar para</legend>
			<div className="grid grid-cols-2 gap-2">
				{owners.map(owner => {
					const on = owner.id === value;
					return (
						<Button
							aria-pressed={on}
							className="h-auto min-w-0 justify-start gap-2.5 rounded-[14px] px-3 py-2.5 text-left font-normal whitespace-normal"
							disabled={owner.disabled}
							key={owner.id || "self"}
							onClick={() => onValueChange(owner.id)}
							type="button"
							variant={on ? "accent" : "outline"}
						>
							<span
								aria-hidden="true"
								className="flex size-[30px] shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white"
								style={{ background: owner.color }}
							>
								{owner.label.charAt(0).toUpperCase()}
							</span>
							<span className="flex min-w-0 flex-col gap-px">
								<span className="truncate text-[13px] font-bold text-[#f4f4f8]">
									{owner.label}
								</span>
								<span className="text-[11px] text-[#8b8b9e]">{owner.description}</span>
							</span>
						</Button>
					);
				})}
			</div>
		</fieldset>
	);
}
