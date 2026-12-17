"""Verify the Android store bundle built by this very run before it is uploaded to Google Play."""
import hashlib
import json
import os
from pathlib import Path

actual = json.loads(Path("android/metadata.json").read_text())
expected = {"platform": "android", "version": os.environ["EXPECTED_VERSION"],
            "variant": os.environ["EXPECTED_VARIANT"], "commit": os.environ.get("SOURCE_SHA") or os.environ["GITHUB_SHA"], "signed": True}
if any(actual.get(key) != value for key, value in expected.items()):
    raise ValueError("Downloaded artifact is not the Android build planned for this run")
hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in Path("android/store").glob("*.aab")}
if not hashes or hashes != actual["storeSHA256"]:
    raise ValueError("Store bundles differ from the build metadata")
with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
    output.write(f"identifier={actual['identifier']}\nbuild-number={actual['buildNumber']}\n")
