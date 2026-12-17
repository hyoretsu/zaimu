"""Decrypt a SOPS yaml of flat string secrets and export the non-empty ones through GITHUB_ENV.

Every line of every value is masked first, so nothing reaches the log. Empty values are skipped, which keeps
optional features (Grafana sync, desktop updater, iOS signing) disabled until their secret is filled.
"""

import json
import os
import secrets
import subprocess
import sys

path = sys.argv[1]
if not os.environ.get("SOPS_AGE_KEY"):
    raise SystemExit(f"::error::age key for {path} is not configured")
result = subprocess.run(
    ["sops", "decrypt", "--output-type", "json", path],
    capture_output=True,
    text=True,
    check=False,
)
if result.returncode != 0:
    raise SystemExit(f"::error::could not decrypt {path} (wrong key or corrupted file)")
values = json.loads(result.stdout)
for value in values.values():
    lines = str(value).splitlines()
    # Masking is per line; structural lines of multi-line values ("{", "}") would garble every log if masked.
    for line in lines if len(lines) == 1 else [line for line in lines if len(line.strip()) >= 8]:
        if line.strip():
            print(f"::add-mask::{line}")
exported = []
with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as env:
    for key, value in sorted(values.items()):
        if not isinstance(value, str):
            raise SystemExit(f"::error::{key} in {path} must be a string")
        if not value:
            continue
        delimiter = f"EOF_{secrets.token_hex(16)}"
        env.write(f"{key}<<{delimiter}\n{value}\n{delimiter}\n")
        exported.append(key)
print(f"Loaded {len(exported)} of {len(values)} secrets from {path}: {', '.join(exported)}")
