import { HiCheck, HiDevicePhoneMobile, HiMoon, HiSun } from "react-icons/hi2";
import { type ThemeMode, useThemeStore } from "@/stores";

const themeOptions: { id: ThemeMode; label: string; icon: typeof HiSun; description: string }[] = [
	{ description: "Sempre usar tema claro", icon: HiSun, id: "light", label: "Claro" },
	{ description: "Sempre usar tema escuro", icon: HiMoon, id: "dark", label: "Escuro" },
	{
		description: "Acompanhar configuração do dispositivo",
		icon: HiDevicePhoneMobile,
		id: "system",
		label: "Sistema",
	},
];

export function ThemeSettings() {
	const { mode, setMode, resolvedTheme } = useThemeStore();

	return (
		<div className="animate-fade-in" style={{ animationDelay: "0.1s" }}>
			<p className="section-header">Aparência</p>
			<div className="card p-4">
				<div className="mb-4 flex items-center gap-4">
					<div className="icon-box-sm bg-primary-500/10 text-primary-500">
						{resolvedTheme === "dark" ? (
							<HiMoon className="h-5 w-5" />
						) : (
							<HiSun className="h-5 w-5" />
						)}
					</div>
					<div className="flex-1">
						<p className="text-foreground font-semibold">Tema</p>
						<p className="text-foreground-secondary text-sm">
							{resolvedTheme === "dark" ? "Usando o tema escuro" : "Usando o tema claro"}
						</p>
					</div>
				</div>

				<div className="space-y-2">
					{themeOptions.map(option => (
						<button
							className={`flex w-full cursor-pointer items-center gap-4 rounded-xl p-3 transition-all ${
								mode === option.id
									? "bg-primary-500 text-white"
									: "bg-background-card text-foreground hover:bg-primary-500/10"
							}`}
							key={option.id}
							onClick={() => setMode(option.id)}
							type="button"
						>
							<option.icon className="h-5 w-5" />
							<div className="flex-1 text-left">
								<p className="font-medium">{option.label}</p>
								<p
									className={`text-xs ${mode === option.id ? "text-white/70" : "text-foreground-secondary"}`}
								>
									{option.description}
								</p>
							</div>
							{mode === option.id && <HiCheck className="animate-scale-in h-5 w-5" />}
						</button>
					))}
				</div>
			</div>
		</div>
	);
}
