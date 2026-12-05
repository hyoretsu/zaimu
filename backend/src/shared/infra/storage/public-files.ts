import { S3Client } from "bun";

/**
 * Public, long-lived files (institution logos) in an S3-compatible bucket. Optional: without `S3_BUCKET` and
 * `S3_PUBLIC_URL` nothing is uploaded and callers keep the original remote URL. Credentials, endpoint and
 * region come from the variables Bun's S3 client reads (`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`,
 * `S3_ENDPOINT`, `S3_REGION`). `S3_PREFIX` puts every key under a folder of a shared bucket.
 */
let cached: { key: string; client: S3Client } | null = null;

function client() {
	const bucket = process.env.S3_BUCKET;
	if (!bucket || !process.env.S3_PUBLIC_URL) return null;
	const key = [
		bucket,
		process.env.S3_ENDPOINT,
		process.env.S3_REGION,
		process.env.S3_ACCESS_KEY_ID,
		process.env.S3_SECRET_ACCESS_KEY,
	].join("\u0000");
	if (cached?.key !== key) cached = { client: new S3Client({ bucket }), key };
	return cached.client;
}

const objectKey = (key: string) => {
	const prefix = process.env.S3_PREFIX?.replace(/^\/+|\/+$/g, "");
	return prefix ? `${prefix}/${key}` : key;
};

export const publicStorageEnabled = () => client() !== null;

/** Uploads under a content-addressed key, so the URL changes whenever the bytes do. Null when disabled. */
export async function uploadPublicFile(key: string, body: Uint8Array, contentType: string) {
	const s3 = client();
	if (!s3) return null;
	const path = objectKey(key);
	await s3.file(path).write(body, { type: contentType });
	return `${process.env.S3_PUBLIC_URL!.replace(/\/+$/, "")}/${path}`;
}
