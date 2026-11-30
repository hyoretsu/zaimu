import { HttpException } from "~/shared/errors";
import type { BankSyncProvider } from "../../domain/provider";
import { PolpClient } from "./polp/PolpClient";

const instances = new Map<string, { key: string; provider: BankSyncProvider }>();
const factories: Record<string, { key: () => string; create: () => BankSyncProvider }> = {
	POLP: {
		create: () => PolpClient.fromEnv(),
		// Rebuilt only when credentials change; keeps the per-process request spacing and institutions cache.
		key: () =>
			[
				process.env.POLP_API_CLIENT,
				process.env.POLP_API_SECRET,
				process.env.POLP_SANDBOX,
				process.env.POLP_WEBHOOK_SECRET,
			].join("\u0000"),
	},
};
export const providerIds = () => Object.keys(factories);
export function findProvider(id: string): BankSyncProvider | null {
	const factory = factories[id];
	if (!factory) return null;
	const key = factory.key();
	const cached = instances.get(id);
	if (cached?.key === key) return cached.provider;
	const provider = factory.create();
	instances.set(id, { key, provider });
	return provider;
}
export function getProvider(id: string): BankSyncProvider {
	const provider = findProvider(id);
	if (!provider) throw new HttpException("Provedor de sincronização bancária desconhecido", 404);
	if (!provider.available())
		throw new HttpException("Sincronização bancária indisponível neste servidor", 503);
	return provider;
}
export const listProviders = () => providerIds().map(id => findProvider(id) as BankSyncProvider);
export const bankSyncAvailable = () => listProviders().some(provider => provider.available());
