import { type PointerEvent, useCallback, useEffect, useRef } from "react";
import { decayVelocity, type DragSample, MIN_GLIDE_VELOCITY, releaseVelocity } from "@/lib/drag-momentum";

const DRAG_THRESHOLD = 5;

/**
 * Mouse drag-to-scroll for a horizontal strip, with momentum after release: the strip keeps gliding at the
 * pointer's speed and slows down until it stops wherever it lands. Touch keeps the browser's native scrolling.
 * Spread `handlers` on the strip and ignore clicks while `wasDragged()` is true.
 */
export function useDragScroll(viewport: () => HTMLElement | null | undefined) {
	const drag = useRef<{
		moved: boolean;
		pointerId: number;
		samples: DragSample[];
		scrollLeft: number;
		x: number;
	} | null>(null);
	const glide = useRef(0);
	const dragged = useRef(false);

	const stopGlide = useCallback(() => {
		cancelAnimationFrame(glide.current);
		glide.current = 0;
	}, []);
	useEffect(() => stopGlide, [stopGlide]);

	const startGlide = (container: HTMLElement, initialVelocity: number) => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		let velocity = initialVelocity;
		// Track the position as a float: per-frame steps are often under a pixel and scrollLeft rounds them away.
		let position = container.scrollLeft;
		const max = container.scrollWidth - container.clientWidth;
		let previous = performance.now();
		const frame = (now: number) => {
			const elapsed = Math.min(now - previous, 64);
			previous = now;
			position = Math.max(0, Math.min(max, position - velocity * elapsed));
			container.scrollLeft = position;
			velocity = decayVelocity(velocity, elapsed);
			if (Math.abs(velocity) < MIN_GLIDE_VELOCITY || position === 0 || position === max) {
				glide.current = 0;
				return;
			}
			glide.current = requestAnimationFrame(frame);
		};
		glide.current = requestAnimationFrame(frame);
	};

	const end = (event: PointerEvent<HTMLElement>) => {
		const state = drag.current;
		drag.current = null;
		const container = viewport();
		if (!state?.moved || !container) return;
		if (event.currentTarget.hasPointerCapture(state.pointerId))
			event.currentTarget.releasePointerCapture(state.pointerId);
		container.style.cursor = "";
		dragged.current = true;
		// The click that ends a drag must not select a card.
		setTimeout(() => {
			dragged.current = false;
		}, 50);
		if (event.type === "pointerup")
			startGlide(container, releaseVelocity(state.samples, event.timeStamp));
	};

	return {
		handlers: {
			onPointerCancel: end,
			onPointerDown: (event: PointerEvent<HTMLElement>) => {
				stopGlide();
				if (event.pointerType !== "mouse" || event.button !== 0) return;
				const container = viewport();
				if (!container) return;
				drag.current = {
					moved: false,
					pointerId: event.pointerId,
					samples: [{ time: event.timeStamp, x: event.clientX }],
					scrollLeft: container.scrollLeft,
					x: event.clientX,
				};
			},
			onPointerMove: (event: PointerEvent<HTMLElement>) => {
				const state = drag.current;
				const container = viewport();
				if (!state || !container) return;
				const delta = event.clientX - state.x;
				if (!state.moved && Math.abs(delta) > DRAG_THRESHOLD) {
					state.moved = true;
					// Keep following the pointer even when it leaves the strip.
					event.currentTarget.setPointerCapture(state.pointerId);
					container.style.cursor = "grabbing";
				}
				if (!state.moved) return;
				container.scrollLeft = state.scrollLeft - delta;
				state.samples.push({ time: event.timeStamp, x: event.clientX });
				if (state.samples.length > 12) state.samples.shift();
			},
			onPointerUp: end,
			onWheel: stopGlide,
		},
		stopGlide,
		wasDragged: () => dragged.current,
	};
}
