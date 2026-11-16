import { queryRaw } from "~/shared/infra/sql";
import { requireUserId } from "./session";

/**
 * Which owners' data a read includes. `X-Zaimu-View` is `own` (default), `all` (own plus every
 * accepted share received) or `user:<ownerId>` (own plus that owner). Owners without an accepted
 * share are dropped silently, so a revoked share degrades to the own view instead of failing.
 */
export interface ViewContext {
	actorId: string;
	includeShared: boolean;
	/** Stable cache discriminator; empty for the own view so existing cache keys are unchanged. */
	key: string;
	/** Always starts with the actor. */
	ownerIds: string[];
}

const requestViews = new WeakMap<Request, Promise<ViewContext>>();

export const ownView = (actorId: string): ViewContext => ({
	actorId,
	includeShared: false,
	key: "",
	ownerIds: [actorId],
});

async function resolveView(request: Request): Promise<ViewContext> {
	const actorId = await requireUserId(request);
	const header = request.headers.get("x-zaimu-view")?.trim() ?? "own";
	if (header !== "all" && !header.startsWith("user:")) return ownView(actorId);
	const requested = header === "all" ? null : header.slice("user:".length, "user:".length + 36);
	const rows = await queryRaw<{ ownerId: string }>(
		`SELECT "ownerId" FROM "DataShare" WHERE "recipientId"=$1 AND "status"='ACCEPTED' AND ($2::varchar IS NULL OR "ownerId"=$2) ORDER BY "ownerId"`,
		[actorId, requested],
	);
	if (!rows.length) return ownView(actorId);
	const owners = rows.map(row => row.ownerId);
	return { actorId, includeShared: true, key: `view:${owners.join(",")}`, ownerIds: [actorId, ...owners] };
}

export const requireViewContext = (request: Request) => {
	const cached = requestViews.get(request);
	if (cached) return cached;
	const view = resolveView(request);
	requestViews.set(request, view);
	return view;
};
