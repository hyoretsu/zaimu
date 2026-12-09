"""After a stable release, move the committed native version to the next patch.

tauri.conf.json always holds the upcoming release (see plan-cd.py): once `vX.Y.Z` is published, beta apps of
`X.Y.Z` would sort below it, so the next beta cycle needs `X.Y.(Z+1)`. A no-op unless the file still holds
the released version, which makes re-runs and manual minor/major bumps safe.
"""
import os
import re
from pathlib import Path

CONFIG = Path("frontend/src-tauri/tauri.conf.json")

released = os.environ["RELEASED_VERSION"]
text = CONFIG.read_text(encoding="utf-8")
match = re.search(r'("version"\s*:\s*")(\d+)\.(\d+)\.(\d+)(")', text)
if not match:
    raise SystemExit(f"No MAJOR.MINOR.PATCH version in {CONFIG}")
current = ".".join(match.group(2, 3, 4))
if current != released:
    print(f"::notice::{CONFIG} holds {current}, not the released {released}: nothing to bump.")
    raise SystemExit(0)
major, minor, patch = (int(match.group(i)) for i in (2, 3, 4))
upcoming = f"{major}.{minor}.{patch + 1}"
CONFIG.write_text(text[:match.start()] + f'{match.group(1)}{upcoming}{match.group(5)}' + text[match.end():], encoding="utf-8")
print(f"Bumped {CONFIG} from {released} to {upcoming}.")
with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
    output.write(f"version={upcoming}\n")
