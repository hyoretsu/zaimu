/** Momentum physics for drag-to-scroll strips: the release velocity of a mouse drag and its friction decay. */

export interface DragSample {
	time: number;
	x: number;
}

/** Only the last moments of a drag decide how fast the strip keeps gliding. */
const VELOCITY_WINDOW_MS = 100;
/** Holding the pointer still this long before releasing means the user stopped: no glide. */
const STALE_RELEASE_MS = 150;
/** Fraction of speed kept every 16.67 ms frame. */
const FRICTION = 0.95;
/** Below this speed (px/ms) the glide stops. */
export const MIN_GLIDE_VELOCITY = 0.02;
const MAX_VELOCITY = 4;

/**
 * Pointer speed in px/ms at `releaseTime`, positive when the pointer moved right. Uses the samples of the last
 * 100 ms, or the last two when the browser delivered moves further apart.
 */
export function releaseVelocity(samples: DragSample[], releaseTime: number) {
	const last = samples.at(-1);
	if (!last || releaseTime - last.time > STALE_RELEASE_MS) return 0;
	const recent = samples.findIndex(sample => last.time - sample.time <= VELOCITY_WINDOW_MS);
	const first = samples[Math.min(recent, samples.length - 2)] ?? last;
	const elapsed = last.time - first.time;
	if (elapsed <= 0) return 0;
	const velocity = (last.x - first.x) / elapsed;
	return Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, velocity));
}

/** Speed after `elapsedMs` of friction, independent of the frame rate. */
export const decayVelocity = (velocity: number, elapsedMs: number) =>
	velocity * FRICTION ** (elapsedMs / (1000 / 60));
