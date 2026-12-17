"""Set the release version everywhere the repository records it.

Usage: python .github/scripts/set-version.py X.Y.Z

Updates the root and frontend `package.json`, the Tauri config, the Tauri and push plugin crates in `Cargo.toml` and their
entries in `Cargo.lock` (so `--locked` builds keep working). Formatting is preserved, and every file must hold
the expected number of matches: a layout change fails loudly instead of leaving versions out of sync. Imported by
bump-version.py. The push plugin crate follows the app version too.
"""
import re
import sys
from pathlib import Path

VERSION = re.compile(r"\d+\.\d+\.\d+")
# (file, pattern with the version in group 2).
TARGETS = [
    ("package.json", r'(^\t"version": ")([^"]*)(")'),
    ("frontend/package.json", r'(^\t"version": ")([^"]*)(")'),
    ("frontend/src-tauri/tauri.conf.json", r'(^\t"version": ")([^"]*)(")'),
    ("frontend/src-tauri/Cargo.toml", r'(\[package\]\nname = "zaimu"\nversion = ")([^"]*)(")'),
    ("frontend/src-tauri/plugins/push/Cargo.toml", r'(\[package\]\nname = "tauri-plugin-push"\nversion = ")([^"]*)(")'),
    ("frontend/src-tauri/Cargo.lock", r'(\[\[package\]\]\nname = "(?:zaimu|tauri-plugin-push)"\nversion = ")([^"]*)(")', 2),
]


def set_version(version, root=Path(".")):
    if not VERSION.fullmatch(version):
        raise SystemExit(f"Version must be MAJOR.MINOR.PATCH, got {version!r}")
    for name, pattern, *expected in TARGETS:
        path = root / name
        text = path.read_text(encoding="utf-8")
        updated, count = re.subn(pattern, lambda m: m.group(1) + version + m.group(3), text, flags=re.M)
        if count != (expected[0] if expected else 1):
            raise SystemExit(f"{name}: unexpected number of versions to update: {count}")
        path.write_text(updated, encoding="utf-8")
        print(f"{name} -> {version}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    set_version(sys.argv[1])
