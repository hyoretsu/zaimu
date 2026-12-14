import { runtimeConfig } from "./runtime-config";

const cdnUrl = runtimeConfig.cdnUrl;

const defaultWidths = [160, 240, 320, 400, 480, 640, 800];

/** True when the URL points at a file served by the media CDN. */
export function isCdnMediaUrl(url: string): boolean {
	return !!cdnUrl && url.startsWith(`${cdnUrl}/`);
}

/** Builds a `srcset` of CDN-resized variants (`?width=`); non-CDN URLs get none. Pair with an accurate `sizes`. */
export function cdnSrcSet(
	url: string | null | undefined,
	widths: number[] = defaultWidths,
): string | undefined {
	if (!url || !isCdnMediaUrl(url)) return undefined;
	const base = url.split("?")[0];
	return widths.map(width => `${base}?width=${width} ${width}w`).join(", ");
}

/** Single CDN-resized variant of an image (e.g. a logo shown at a known size); other URLs are returned unchanged. */
export function cdnResizedUrl<T extends string | null | undefined>(url: T, width: number): T | string {
	if (!url || !isCdnMediaUrl(url)) return url;
	return `${url.split("?")[0]}?width=${width}`;
}
