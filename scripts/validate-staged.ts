const staged = Bun.spawnSync(["git", "diff", "--cached", "--name-only", "-z"]);
if (staged.exitCode !== 0) process.exit(staged.exitCode);
const paths = staged.stdout.toString().split("\0");
if (
	paths.some(
		path =>
			path === "scripts/setup-worktree.ts" ||
			path === "scripts/test-runner.ts" ||
			path === "scripts/tsconfig.json" ||
			path.startsWith("scripts/testing/") ||
			path.startsWith("scripts/agent-hooks/"),
	)
) {
	const check = Bun.spawnSync(["bun", "check", "--project", "scripts/tsconfig.json"], {
		stderr: "inherit",
		stdout: "inherit",
	});
	if (check.exitCode !== 0) process.exit(check.exitCode);
}
// SOPS secrets: only ciphertext may be committed (see docs/development/secrets.md).
const secretProblems = paths.filter(Boolean).flatMap(path => {
	if (/(^|\/)\.env(\.[^/]*)?$/.test(path) && !path.endsWith(".example"))
		return [`${path}: plaintext env file`];
	if (/\.dec\.[^/]+$/.test(path)) return [`${path}: decrypted secret`];
	if (!/\.enc\.[^/]+$/.test(path)) return [];
	const blob = Bun.spawnSync(["git", "show", `:${path}`]);
	if (blob.exitCode !== 0) return []; // deleted
	const text = blob.stdout.toString();
	const sealed =
		/^sops_mac[=:]|^sops:|"sops":/m.test(text) && /ENC\[AES256_GCM|^sops_mac=ENC\[/m.test(text);
	return sealed ? [] : [`${path}: not a SOPS file (missing sops metadata or encrypted values)`];
});
if (secretProblems.length) {
	console.error(
		`Refusing to commit secrets in plaintext:\n${secretProblems.map(p => `  - ${p}`).join("\n")}`,
	);
	process.exit(1);
}
const observability = paths.some(path => path.startsWith("packages/observability/"));
const sql = paths.some(path => path.startsWith("packages/sql/"));
const finance = paths.some(path => path.startsWith("packages/finance/"));
const polpApi = paths.some(path => path.startsWith("packages/polp-api/"));
const shared = paths.some(path => path.startsWith("shared/"));
const backend =
	observability || shared || sql || finance || polpApi || paths.some(path => path.startsWith("backend/"));
const frontend = observability || shared || finance || paths.some(path => path.startsWith("frontend/"));
const packages = [
	...(observability ? ["@zaimu/observability"] : []),
	...(sql ? ["sql"] : []),
	...(finance ? ["@zaimu/finance"] : []),
	...(polpApi ? ["@zaimu/polp-api"] : []),
	...(backend ? ["backend"] : []),
	...(frontend ? ["frontend"] : []),
];
if (packages.length) {
	const check = Bun.spawnSync(
		[
			"bun",
			"x",
			"--no-install",
			"turbo",
			"run",
			"check-types",
			...packages.flatMap(name => ["--filter", name]),
		],
		{ stderr: "inherit", stdout: "inherit" },
	);
	if (check.exitCode !== 0) process.exit(check.exitCode);
}
if (shared || paths.some(path => path.startsWith("backend/src/"))) {
	const test = Bun.spawnSync(["bun", "run", "test:unit", "--changed", "--coverage"], {
		cwd: "backend",
		stderr: "inherit",
		stdout: "inherit",
	});
	if (test.exitCode !== 0) process.exit(test.exitCode);
}

for (const [staged, directory] of [
	[observability, "packages/observability/src"],
	[polpApi, "packages/polp-api/src"],
] as const) {
	if (!staged) continue;
	const test = Bun.spawnSync(["bun", "test", directory], { stderr: "inherit", stdout: "inherit" });
	if (test.exitCode) process.exit(test.exitCode);
}
