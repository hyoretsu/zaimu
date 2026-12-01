"""Mirror updater payloads and manifests into the public media bucket (CDN).

Private repositories cannot be read by installed apps, so each variant gets
`updates/<variant>/<version>/<payload>` plus `updates/<variant>/latest.json` for the stable channel, and the same
under `updates/<variant>/beta/` for the beta channel (manifest written last, so clients never see a manifest
whose files are missing). A stable release also becomes the beta channel's latest, so beta installs graduate to
it. Apps fall back to the GitHub release manifest when this is skipped.

Beta payloads accumulate with every main build: add a lifecycle rule to the bucket for `updates/*/beta/`.
"""
import json
import os
import subprocess
from pathlib import Path

required = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "CDN_URL", "S3_BUCKET", "S3_ENDPOINT"]
if any(not os.environ.get(name) for name in required):
    print("::notice::CDN updater mirror skipped: S3/CDN secrets or variables are not configured.")
    raise SystemExit(0)

assets = Path("release-assets")
cdn = os.environ["CDN_URL"].rstrip("/")
beta = os.environ.get("CHANNEL", "stable") == "beta"
prefix = os.environ.get("S3_PREFIX", "").strip("/")
bucket = f"s3://{os.environ['S3_BUCKET']}/" + (f"{prefix}/" if prefix else "")
endpoint = os.environ["S3_ENDPOINT"]

def upload(source: Path, key: str, *extra: str):
    subprocess.run(["aws", "s3", "cp", str(source), bucket + key, "--endpoint-url", endpoint, *extra], check=True)

manifests = sorted(assets.glob("updater-*.json"))
for manifest_file in manifests:
    variant = manifest_file.stem.removeprefix("updater-")
    manifest = json.loads(manifest_file.read_text())
    root = f"updates/{variant}" + ("/beta" if beta else "")
    folder = f"{root}/{manifest['version']}"
    for platform in manifest["platforms"].values():
        payload = platform["url"].rsplit("/", 1)[-1]
        upload(assets / payload, f"{folder}/{payload}")
        platform["url"] = f"{cdn}/{folder}/{payload}"
    mirrored = Path(os.environ["RUNNER_TEMP"]) / manifest_file.name
    mirrored.write_text(json.dumps(manifest, indent=2) + "\n")
    latest = [f"{root}/latest.json"] + ([] if beta else [f"updates/{variant}/beta/latest.json"])
    for key in latest:
        upload(mirrored, key, "--content-type", "application/json", "--cache-control", "no-cache")
print(f"Mirrored {len(manifests)} updater manifest(s) to {cdn}")
