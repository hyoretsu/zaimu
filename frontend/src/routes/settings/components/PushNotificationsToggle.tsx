import { useState } from "react";
import { HiBell } from "react-icons/hi2";
import { disablePushNotifications, enablePushNotifications } from "@/lib/push-notifications";
import { showToast, useAuthStore } from "@/stores";

const hasStoredDevice = () => {
	try {
		return Boolean(JSON.parse(localStorage.getItem("zaimu-push-device") ?? "null")?.id);
	} catch {
		return false;
	}
};

export function PushNotificationsToggle() {
	const canUse = useAuthStore(state => state.isAuthenticated);
	const [enabled, setEnabled] = useState(hasStoredDevice);
	const [pending, setPending] = useState(false);

	const toggle = async () => {
		const next = !enabled;
		setPending(true);
		setEnabled(next);
		try {
			if (next) {
				await enablePushNotifications();
				if (!hasStoredDevice()) throw new Error("Não foi possível registrar este dispositivo.");
			} else await disablePushNotifications();
			showToast(next ? "Notificações push ativadas" : "Notificações push desativadas", "positive");
		} catch (error) {
			setEnabled(!next);
			showToast(
				error instanceof Error ? error.message : "Não foi possível alterar as notificações.",
				"negative",
			);
		} finally {
			setPending(false);
		}
	};

	return (
		<div className="card p-4">
			<div className="flex items-center gap-4">
				<div className="icon-box-sm bg-primary-500/10 text-primary-500">
					<HiBell className="h-5 w-5" />
				</div>
				<div className="flex-1">
					<p className="text-foreground font-semibold">Notificações push</p>
					<p className="text-foreground-secondary text-sm">
						{canUse
							? "Receba alertas e lembretes neste dispositivo"
							: "Entre na sua conta para receber alertas"}
					</p>
				</div>
				<button
					aria-checked={enabled}
					aria-label="Notificações push"
					className="toggle cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
					data-checked={enabled}
					disabled={pending || !canUse}
					onClick={() => void toggle()}
					role="switch"
					type="button"
				>
					<span className="toggle-thumb" />
				</button>
			</div>
		</div>
	);
}
