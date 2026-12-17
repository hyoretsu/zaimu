"""Build one native target and collect only distributable artifacts."""
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import tarfile
from pathlib import Path

root = Path.cwd()
frontend = root / "frontend"
native = frontend / "src-tauri"
platform = os.environ["PLATFORM"]
variant = os.environ.get("VARIANT", "")
output = root / "native-artifacts"
output.mkdir()
public = output / "release"
public.mkdir()
bun = shutil.which("bun")

def run(*args, cwd=frontend):
    subprocess.run(args, cwd=cwd, check=True)

def tauri(*args):
    run(bun, "run", "tauri", *args)

config = json.loads((native / "tauri.conf.json").read_text(encoding="utf-8"))
# tauri.conf.json holds the upcoming MAJOR.MINOR.PATCH; the shipped version (`X.Y.Z-beta.N` on the
# beta channel) is injected through the config overlay so the file never changes between channels.
base_version = os.environ["BASE_VERSION"]
version = os.environ["EXPECTED_VERSION"]
channel = os.environ.get("CHANNEL", "stable")
if config["version"] != base_version:
    raise ValueError("Prepared variant version differs from the planned base version")
# Source commit time is NOT unique or monotonic. A rerun also needs a new store code.
attempt = int(os.environ["GITHUB_RUN_ATTEMPT"])
if not 1 <= attempt <= 99:
    raise ValueError("At most 99 attempts per run; start a new workflow dispatch")
# Offset keeps codes above the old commit-timestamp/minute scheme.
build_number = 100_000_000 + int(os.environ["GITHUB_RUN_NUMBER"]) * 100 + attempt
if build_number > 2_100_000_000:
    raise ValueError("Android versionCode exceeds Google Play limit")
override = {"build": {"beforeBuildCommand": ""}, "version": version, "bundle": {
    "android": {"versionCode": build_number},
    "iOS": {"bundleVersion": str(build_number)}}}
if platform == "ios" and os.environ.get("IOS_SIGNING_ENABLED") == "true":
    # App Store Connect rejects prerelease marketing versions; the build number tells betas apart.
    override["version"] = base_version
# In-app updates (desktop only). Enabled solely when the public key is configured, because
# `createUpdaterArtifacts` fails the build without TAURI_SIGNING_PRIVATE_KEY.
# Variants share one release and tag, so each variant reads its own manifest asset from the
# repository's latest release; no rolling release is needed.
updater_pubkey = os.environ.get("TAURI_UPDATER_PUBKEY", "").strip()
updater = bool(updater_pubkey) and platform in ("windows", "linux", "macos")
if updater:
    if not os.environ.get("TAURI_SIGNING_PRIVATE_KEY"):
        raise ValueError("TAURI_UPDATER_PUBKEY requires the TAURI_SIGNING_PRIVATE_KEY secret")
    repository = os.environ["GITHUB_REPOSITORY"]
    manifest = f"updater-{variant or 'default'}.json"
    override["bundle"]["createUpdaterArtifacts"] = True
    # Each channel follows its own manifests: stable reads the repository's latest release, beta reads the
    # rolling `beta` prerelease (which a stable release also feeds, so beta installs graduate to stable).
    # Tried in order: the CDN mirror (works for private repositories) first, then the GitHub release.
    if channel == "beta":
        endpoints = [f"https://github.com/{repository}/releases/download/beta/{manifest}"]
        cdn_path = f"updates/{variant or 'default'}/beta/latest.json"
    else:
        endpoints = [f"https://github.com/{repository}/releases/latest/download/{manifest}"]
        cdn_path = f"updates/{variant or 'default'}/latest.json"
    cdn_url = os.environ.get("VITE_CDN_URL", "").strip().rstrip("/")
    if cdn_url:
        endpoints.insert(0, f"{cdn_url}/{cdn_path}")
    override["plugins"] = {"updater": {
        "endpoints": endpoints,
        "pubkey": updater_pubkey,
        "windows": {"installMode": "passive"}}}
ci_config = Path(os.environ["RUNNER_TEMP"]) / "tauri-ci.json"
ci_config.write_text(json.dumps(override), encoding="utf-8")
signed = False

def collect(pattern, destination=public):
    collected = []
    files = [p for p in native.glob(pattern) if p.is_file()]
    if not files:
        raise ValueError(f"No artifacts matched {pattern}")
    for file in files:
        # Prevent cross-platform or cross-variant name collisions in the release.
        # MSI adds a locale suffix; every file name carries the app version instead.
        base = file.name.replace("_en-US", "")
        if version not in base:
            stem, dot, ext = base.partition(".")
            base = f"{stem}_{version}{dot}{ext}"
        # GitHub rewrites unusual characters (spaces) in asset names; do it here so URLs are exact.
        name = re.sub(r"[^\w.+-]", ".", f"{platform}-{variant or 'default'}-{base}")
        dest = destination / name
        if dest.exists():
            raise ValueError(f"Duplicate artifact: {name}")
        shutil.copy2(file, dest)
        collected.append(dest)
    return collected

if platform == "android":
    os.environ["NDK_HOME"] = os.environ["ANDROID_NDK_LATEST_HOME"]
    run("rustup", "target", "add", "aarch64-linux-android", "armv7-linux-androideabi",
        "i686-linux-android", "x86_64-linux-android")
    # Initialize after branding; generated package paths must use the actual identifier.
    if not (native / "gen/android/app/build.gradle.kts").exists():
        tauri("android", "init", "--ci")
    gradle = native / "gen/android/app/build.gradle.kts"
    text = gradle.read_text(encoding="utf-8")
    # Existing generated projects may carry an obsolete Play target SDK.
    # Keep changes ephemeral; release build configuration belongs to this pipeline.
    sdk = int(os.environ.get("ANDROID_TARGET_SDK", "36"))
    if sdk < 35:
        raise ValueError("Android release target SDK must be at least 35")
    text = re.sub(r"compileSdk\s*=\s*\d+", f"compileSdk = {sdk}", text)
    text = re.sub(r"targetSdk\s*=\s*\d+", f"targetSdk = {sdk}", text)
    gradle.write_text(text, encoding="utf-8")
    # API 36 requires AGP >= 8.9.1; old checked-in projects use AGP 8.5.1.
    # Pin a compatible wrapper together, rather than upgrading only targetSdk.
    project_gradle = native / "gen/android/build.gradle.kts"
    if project_gradle.exists():
        project_text = project_gradle.read_text(encoding="utf-8")
        project_text = re.sub(r"com\.android\.tools\.build:gradle:[0-9.]+",
                              "com.android.tools.build:gradle:8.9.1", project_text)
        project_gradle.write_text(project_text, encoding="utf-8")
    wrapper = native / "gen/android/gradle/wrapper/gradle-wrapper.properties"
    if wrapper.exists():
        wrapper_text = re.sub(r"gradle-[0-9.]+-(bin|all)\.zip", "gradle-8.11.1-bin.zip",
                              wrapper.read_text(encoding="utf-8"))
        wrapper.write_text(wrapper_text, encoding="utf-8")
    keystore = os.environ.get("ANDROID_KEYSTORE_BASE64", "")
    signed = bool(keystore)
    if signed:
        password = os.environ["ANDROID_KEYSTORE_PASSWORD"]
        alias = os.environ["ANDROID_KEY_ALIAS"]
        if not password or not alias:
            raise ValueError("Missing Android signing password or alias")
        key_path = Path(os.environ["RUNNER_TEMP"]) / "release.p12"
        key_path.write_bytes(base64.b64decode(keystore, validate=True))
        key_path.chmod(0o600)
        # A generated template project needs the signing block; Zaimu already has it.
        if 'rootProject.file("keystore.properties")' not in text:
            marker = "android {"
            signing = """
val releaseKeystore = java.util.Properties().apply {
    rootProject.file("keystore.properties").inputStream().use { load(it) }
}
android {
    signingConfigs {
        create("release") {
            storeFile = file(releaseKeystore.getProperty("storeFile"))
            storePassword = releaseKeystore.getProperty("password")
            keyAlias = releaseKeystore.getProperty("keyAlias")
            keyPassword = releaseKeystore.getProperty("password")
            storeType = "PKCS12"
        }
    }
"""
            if marker not in text:
                raise ValueError("Unknown generated Android Gradle layout")
            text = text.replace(marker, signing, 1)
            # Separate DSL block avoids relying on the generated release block layout.
            text += '\nandroid.buildTypes.getByName("release").signingConfig = android.signingConfigs.getByName("release")\n'
            gradle.write_text(text, encoding="utf-8")
        def property_value(value):
            return value.replace("\\", "\\\\").replace("\r", "\\r").replace("\n", "\\n").replace(" ", "\\ ")
        props = native / "gen/android/keystore.properties"
        props.write_text("\n".join(f"{k}={property_value(v)}" for k, v in {
            "storeFile": str(key_path), "password": password,
            "keyAlias": alias, "storeType": "PKCS12"}.items()) + "\n", encoding="utf-8")
        props.chmod(0o600)
        tauri("android", "build", "--apk", "--aab", "--ci", "--config", str(ci_config))
        collect("gen/android/app/build/outputs/apk/**/*-release.apk")
        store = output / "store"
        store.mkdir()
        collect("gen/android/app/build/outputs/bundle/**/*.aab", store)
    else:
        tauri("android", "build", "--debug", "--apk", "--ci", "--config", str(ci_config))
        collect("gen/android/app/build/outputs/apk/**/*-debug.apk")
elif platform == "ios":
    signed = os.environ.get("IOS_SIGNING_ENABLED") == "true"
    if signed:
        for key in ("APPLE_DEVELOPMENT_TEAM", "IOS_CERTIFICATE", "IOS_CERTIFICATE_PASSWORD", "IOS_MOBILE_PROVISION"):
            if not os.environ.get(key):
                raise ValueError(f"{key} required for a signed IPA")
    else:
        # Never pass partially configured signing material to an unsigned build.
        for key in ("IOS_CERTIFICATE", "IOS_CERTIFICATE_PASSWORD", "IOS_MOBILE_PROVISION", "APPLE_DEVELOPMENT_TEAM"):
            os.environ.pop(key, None)
    run("rustup", "target", "add", "aarch64-apple-ios", "aarch64-apple-ios-sim")
    if not (native / "gen/apple").exists():
        tauri("ios", "init", "--ci")
    if signed:
        tauri("ios", "build", "--ci", "--target", "aarch64", "--export-method", "app-store-connect", "--config", str(ci_config))
        collect("gen/apple/build/**/*.ipa")
    else:
        tauri("ios", "build", "--ci", "--target", "aarch64-sim", "--no-sign", "--config", str(ci_config))
        apps = [p for p in native.glob("gen/apple/build/**/*.app") if p.is_dir()]
        if not apps:
            raise ValueError("iOS simulator build produced no .app bundle")
        archive = public / f"ios-{variant or 'default'}-simulator_{version}.tar.gz"
        with tarfile.open(archive, "w:gz") as tar:
            for app in apps:
                tar.add(app, arcname=app.name)
else:
    # Bundle only what is published; the default "all" also builds unused formats.
    # Windows is cross-compiled from Linux (cargo-xwin + NSIS): MSI needs WiX, so only
    # the NSIS installer exists. Linux minutes cost 1x versus 2x for Windows runners.
    windows_target = "x86_64-pc-windows-msvc"
    extra = {
        "windows": ["--runner", "cargo-xwin", "--target", windows_target, "--bundles", "nsis"],
        "linux": ["--bundles", "deb,rpm,appimage"],
        # The updater archive is made from the .app bundle.
        "macos": ["--bundles", "app,dmg" if updater else "dmg"],
    }[platform]
    tauri("build", "--ci", "--config", str(ci_config), *extra)
    patterns = {
        "windows": [f"target/{windows_target}/release/bundle/nsis/*.exe"],
        "linux": ["target/release/bundle/deb/*.deb", "target/release/bundle/rpm/*.rpm", "target/release/bundle/appimage/*.AppImage"],
        "macos": ["target/release/bundle/dmg/*.dmg"],
    }
    for pattern in patterns[platform]:
        collect(pattern)
    if updater:
        # NSIS setup and AppImage are their own update payloads; macOS ships a .app.tar.gz.
        updater_payloads = {
            "windows": ("windows-x86_64", [f"target/{windows_target}/release/bundle/nsis/*-setup.exe.sig"]),
            "linux": ("linux-x86_64", ["target/release/bundle/appimage/*.AppImage.sig"]),
            "macos": ("darwin-aarch64", ["target/release/bundle/macos/*.app.tar.gz", "target/release/bundle/macos/*.app.tar.gz.sig"]),
        }
        updater_key, updater_patterns = updater_payloads[platform]
        for pattern in updater_patterns:
            for file in collect(pattern):
                if file.name.endswith(".sig"):
                    signature = file.read_text(encoding="utf-8").strip()
                    payload = file.name[:-len(".sig")]
        if not (public / payload).exists():
            raise ValueError("Updater payload missing next to its signature")
        # Merged into the per-variant manifest by prepare-release.py.
        (output / "updater.json").write_text(json.dumps({
            "version": version, "platform": updater_key,
            "signature": signature, "asset": payload}), encoding="utf-8")

metadata = {"platform": platform, "variant": variant, "version": version, "channel": channel,
            "identifier": config["identifier"], "commit": os.environ.get("SOURCE_SHA") or os.environ["GITHUB_SHA"],
            "signed": signed, "buildNumber": build_number}
metadata["storeSHA256"] = {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                           for p in (output / "store").glob("*.aab")}
(output / "metadata.json").write_text(json.dumps(metadata), encoding="utf-8")
with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
    summary.write(f"Built {platform}/{variant or 'default'} `{version}` ({channel}) from `{metadata['commit']}`.\n\n")
    if platform == "ios":
        summary.write("Signed IPA.\n" if signed else "Unsigned ARM64 iOS Simulator bundle (not installable on devices).\n")
