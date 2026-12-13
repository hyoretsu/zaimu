/**
 * Safety-net poll for lists that realtime pushes keep fresh (invitations, shares, notifications): it only
 * catches pushes lost while the stream was down; window focus and the stale time cover the rest.
 */
export const IDLE_POLL_MS = 5 * 60_000;
