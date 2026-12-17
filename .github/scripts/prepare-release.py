"""Reject incomplete/mixed artifacts before any GitHub release mutation."""
import hashlib
import json
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path

matrix = json.loads(os.environ["MATRIX"])
output = Path("release-assets")
output.mkdir()
records = []
manifests = {}
for item in matrix:
    artifact = Path("downloaded") / f"app-{item['platform']}{item['variant']['suffix']}"
    metadata = json.loads((artifact / "metadata.json").read_text())
    expected = {"version": os.environ["EXPECTED_VERSION"], "commit": os.environ.get("SOURCE_SHA") or os.environ["GITHUB_SHA"],
                "platform": item["platform"], "variant": item["variant"]["slug"]}
    if any(metadata[key] != value for key, value in expected.items()):
        raise ValueError(f"Mismatched artifact metadata: {artifact}")
    if item["platform"] == "android" and not metadata["signed"]:
        raise ValueError("Cannot publish an unsigned Android release")
    files = list((artifact / "release").iterdir())
    if not files:
        raise ValueError(f"Empty artifact: {artifact}")
    for file in files:
        destination = output / file.name
        if destination.exists():
            raise ValueError(f"Duplicate asset: {file.name}")
        shutil.copy2(file, destination)
    updater_file = artifact / "updater.json"
    if updater_file.exists():
        fragment = json.loads(updater_file.read_text())
        if fragment["version"] != os.environ["EXPECTED_VERSION"] or not (output / fragment["asset"]).exists():
            raise ValueError(f"Invalid updater fragment: {artifact}")
        manifest = manifests.setdefault(item["variant"]["slug"] or "default", {})
        manifest[fragment["platform"]] = {
            "signature": fragment["signature"],
            "url": f"https://github.com/{os.environ['GITHUB_REPOSITORY']}/releases/download/{os.environ['RELEASE_TAG']}/{fragment['asset']}"}
    records.append(metadata)
# Installed apps read updater-<variant>.json from the repository's latest release (stable) or from the
# rolling `beta` prerelease (beta).
for slug, platforms in manifests.items():
    (output / f"updater-{slug}.json").write_text(json.dumps({
        "version": os.environ["EXPECTED_VERSION"],
        "pub_date": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "platforms": platforms}, indent=2) + "\n")
(output / "builds.json").write_text(json.dumps(records, indent=2) + "\n")
with (output / "SHA256SUMS").open("w") as checksums:
    for file in sorted(output.iterdir()):
        if file.name != "SHA256SUMS":
            checksums.write(f"{hashlib.sha256(file.read_bytes()).hexdigest()}  {file.name}\n")
