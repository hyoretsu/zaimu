"""Plan explicit deployment targets; do not turn library builds into images."""
import json
import os
import re
import subprocess
from pathlib import Path

ALL_PLATFORMS = "windows,linux,macos,android,ios"
# Beta apps skip the 10x macOS runners by default; BETA_APP_PLATFORMS (repository variable) overrides.
DEFAULT_BETA_PLATFORMS = "windows,linux,android"

def variants():
    if not Path("branding/defaults").exists():
        return [{"slug": "", "suffix": ""}]
    requested = os.environ.get("REQUESTED_VARIANTS", "").replace(",", "\n")
    configured = requested.strip() or os.environ.get("VARIANTS", "")
    slugs = list(dict.fromkeys(s.strip() for s in configured.splitlines() if s.strip()))
    if any(not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) for slug in slugs):
        raise ValueError("Invalid variant slug")
    return [{"slug": s, "suffix": f"-{s}" if s else ""} for s in (slugs or [""])]

def release_exists(tag):
    """True when a non-draft GitHub release already uses this tag."""
    result = subprocess.run(["gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/releases/tags/{tag}"],
                            capture_output=True, text=True)
    return result.returncode == 0 and not json.loads(result.stdout)["draft"]

def plan_images(selected):
    affected = json.loads(os.environ["TASKS"]).get("build", [])
    target = os.environ.get("TARGET", "affected")
    services = [("backend", "backend", "backend/Dockerfile"),
                ("worker", "backend", "backend/Dockerfile.worker"),
                ("frontend", "frontend", "frontend/Dockerfile")]
    matrix, retag = [], []
    for service, package, dockerfile in services:
        for variant in selected:
            entry = dict(service=service, dockerfile=dockerfile, variant=variant)
            if target in ("all", service) or target == "affected" and package in affected:
                matrix.append(entry)
            elif target == "affected":
                # Unaffected: identical to the current beta, so it only needs this commit's sha tag.
                retag.append(entry)
    return {"matrix": matrix, "retag": retag}

def plan_apps(selected):
    platform = os.environ.get("PLATFORM", "all")
    publish = os.environ.get("PUBLISH", "false") == "true"
    channel = os.environ.get("CHANNEL", "stable")
    if channel not in ("beta", "stable"):
        raise ValueError("CHANNEL must be beta or stable")
    config_path = "branding/defaults/tauri.conf.json" if Path("branding/defaults").exists() else "frontend/src-tauri/tauri.conf.json"
    config = json.loads(Path(config_path).read_text())
    base = config["version"]
    if not isinstance(base, str) or not re.fullmatch(r"\d+\.\d+\.\d+", base):
        raise ValueError("Use a literal MAJOR.MINOR.PATCH version in tauri.conf.json (prereleases are generated for beta)")
    outputs = {"base": base, "channel": channel, "name": config["productName"], "publish": publish}
    if channel == "stable":
        # tauri.conf.json always holds the upcoming release: beta builds are `<it>-beta.<run>`, which sorts below it.
        version, tag = base, "v" + base
        if publish:
            # The tag must already exist and point at the commit being built (stable.yml tags the release commit it builds).
            remote = subprocess.run(["git", "ls-remote", "origin", f"refs/tags/{tag}"], capture_output=True, text=True, check=True).stdout.split()
            if not remote or remote[0] != (os.environ.get("SOURCE_SHA") or os.environ["GITHUB_SHA"]):
                raise ValueError(f"Publishing requires the existing tag {tag} on the built commit, matching the native app version")
    else:
        version, tag = f"{base}-beta.{os.environ['GITHUB_RUN_NUMBER']}", "beta"
    outputs.update(version=version, tag=tag, track="production" if channel == "stable" else "beta")
    platforms = [("windows", "ubuntu-latest", "desktop"),
                 ("linux", "ubuntu-latest", "desktop"),
                 ("macos", "macos-latest", "desktop"),
                 ("android", "ubuntu-latest", "android"),
                 ("ios", "macos-latest", "ios")]
    if channel == "beta" and publish:
        wanted = os.environ.get("BETA_PLATFORMS", "").strip() or DEFAULT_BETA_PLATFORMS
        wanted = set(wanted.replace("all", ALL_PLATFORMS).replace(" ", "").split(","))
        chosen = lambda p, k: p in wanted or k in wanted
    else:
        if publish and platform != "all":
            raise ValueError("Publishing a stable release requires every platform")
        chosen = lambda p, k: platform in ("all", p, k)
    matrix = [dict(platform=p, runner=r, kind=k, variant=v)
              for p, r, k in platforms for v in selected if chosen(p, k)]
    if channel == "beta" and publish and release_exists("v" + base):
        # Beta `X.Y.Z-beta.N` would sort below the already released `X.Y.Z`: nothing could update to it.
        print(f"::notice::Beta apps skipped: v{base} is already released. Bump the version in tauri.conf.json.")
        matrix = []
    outputs["matrix"] = matrix
    outputs["android"] = [m for m in matrix if m["platform"] == "android"]
    return outputs

def plan():
    selected = variants()
    outputs = {"variants": selected}
    if os.environ.get("CD_MODE", "images") == "images":
        outputs.update(plan_images(selected))
    else:
        outputs.update(plan_apps(selected))
    return outputs

if __name__ == "__main__":
    result = plan()
    lines = [f"{key}={json.dumps(value, separators=(',', ':')) if not isinstance(value, str) else value}\n"
             for key, value in result.items()]
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        output.writelines(lines)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
        summary.write(f"Commit: `{(os.environ.get('SOURCE_SHA') or os.environ['GITHUB_SHA'])}`\n\n")
        if "version" in result:
            summary.write(f"Channel: {result['channel']}, version `{result['version']}`\n\n")
        summary.write("Planned builds:\n\n")
        for item in result["matrix"]:
            summary.write(f"- {item.get('service', item.get('platform'))}{item['variant']['suffix']}\n")
        if not result["matrix"]:
            summary.write("No affected deployment targets.\n")
        for item in result.get("retag", []):
            summary.write(f"- {item['service']}{item['variant']['suffix']} (unchanged, retag only)\n")
