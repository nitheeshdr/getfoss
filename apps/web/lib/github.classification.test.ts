import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isPlatform, platformsFromAssets } from "./platforms";
import { parseDownload } from "./downloads";

// Also isolates the README disk cache, which resolves its directory on import.
const root = process.cwd();
let scratch: string;
let github: typeof import("./github");

test.before(async () => {
  scratch = await mkdtemp(join(tmpdir(), "getfoss-classification-"));
  process.chdir(scratch);
  github = await import("./github");
});

function asset(name: string) {
  return { name, size: 1, url: "https://example.invalid/" + name, downloads: 0, platforms: platformsFromAssets([name]) };
}

test("Linux-family APKs do not become Android downloads", () => {
  const alpine = asset("sample-doctor_2.6.0_linux_amd64.apk");
  const linux = asset("sample-doctor_2.6.0_linux_amd64.deb");
  const android = asset("sample-mobile-universal.apk");
  assert.deepEqual(alpine.platforms, ["linux"]);
  assert.deepEqual(platformsFromAssets(["sample-ALPINE-AARCH64.APK"]), ["linux"]);
  assert.deepEqual(platformsFromAssets(["linux-deploy-2.6.1.apk"]), ["android"]);
  assert.equal(github.pickAsset([alpine], "android"), undefined);
  assert.equal(github.pickAsset([alpine, android], "android")?.name, android.name);
  assert.equal(github.pickAsset([alpine, linux], "linux")?.name, linux.name);
  assert.equal(github.pickAsset([alpine], "linux")?.name, alpine.name);
});

test("darwin archives are macOS downloads, not Windows", () => {
  // "darwin" contains "win": substring matching offered these as Windows.
  for (const name of [
    "gogs_v0.14.4_darwin_amd64.zip",
    "Wave-darwin-x64-0.14.5.zip",
    "dx-aarch64-apple-darwin.zip",
    "app-darwin-arm64.tar.gz",
  ]) {
    assert.deepEqual(platformsFromAssets([name]), ["macos"], name);
  }
  const darwin = asset("gogs_v0.14.4_darwin_amd64.zip");
  const windows = asset("gogs_v0.14.4_windows_amd64.zip");
  assert.equal(github.pickAsset([darwin], "windows"), undefined);
  assert.equal(github.pickAsset([darwin, windows], "windows")?.name, windows.name);
  assert.equal(github.pickAsset([darwin, windows], "macos")?.name, darwin.name);
});

test("platform names match as tokens, in every desktop archive type", () => {
  assert.deepEqual(platformsFromAssets(["winboat-linux-unpacked.zip"]), ["linux"]);
  assert.deepEqual(platformsFromAssets(["app-linux-x64.zip"]), ["linux"]);
  assert.deepEqual(platformsFromAssets(["app-linux-x64.tar.bz2"]), ["linux"]);
  assert.deepEqual(platformsFromAssets(["app-windows-x64.7z"]), ["windows"]);
  assert.deepEqual(platformsFromAssets(["app-win64-portable.zip"]), ["windows"]);
  assert.deepEqual(platformsFromAssets(["scrcpy-win32-v5.2.zip"]), ["windows"]);
  assert.deepEqual(platformsFromAssets(["app-macos-arm64.tar.gz"]), ["macos"]);
  assert.deepEqual(platformsFromAssets(["ASF-osx-arm64.zip"]), ["macos"]);
  assert.deepEqual(platformsFromAssets(["NX2Apple-windows-x64.zip"]), ["windows"]);
  // Names that merely contain a platform substring are not platform builds.
  assert.deepEqual(platformsFromAssets(["machine-learning.zip"]), []);
  assert.deepEqual(platformsFromAssets(["twin-peaks.zip"]), []);
  assert.deepEqual(platformsFromAssets(["swing-browser.zip"]), []);
});

test("CamelCase and bundle names keep working", () => {
  assert.deepEqual(platformsFromAssets(["WinMerge-2.16.60.2-Setup.zip"]), ["windows"]);
  assert.deepEqual(platformsFromAssets(["WindowSweaters-1.5.0.zip"]), ["windows"]);
  assert.deepEqual(platformsFromAssets(["Win11Debloat.zip"]), ["windows"]);
  assert.deepEqual(platformsFromAssets(["winmerge-2.16.60.2-ARM64-exe.zip"]), ["windows"]);
  assert.deepEqual(platformsFromAssets(["Maccy.app.zip"]), ["macos"]);
  // The CamelCase prefix is case-sensitive, the archive ending is not.
  assert.deepEqual(platformsFromAssets(["WinMerge-2.16.60.2-Setup.ZIP"]), ["windows"]);
  assert.deepEqual(platformsFromAssets(["MacDown.ZIP"]), ["macos"]);
});

test("Linux APKs are recognised for every architecture and name shape", () => {
  for (const name of [
    "witr-0.5.0-linux-loong64.apk",
    "watchyourlan_2.1.4_linux_386.apk",
    "installer_alpine_arm64_2.5.18.apk",
    "sample_1.0_linux_riscv64.apk",
    "sample_1.0_alpine_ppc64le.apk",
  ]) {
    assert.deepEqual(platformsFromAssets([name]), ["linux"], name);
    assert.equal(github.pickAsset([asset(name)], "android"), undefined, name);
  }
});

test("symbol archives are junk, like checksums", () => {
  const symbols = asset("VCMI-Windows-arm64-symbols.zip");
  const exe = asset("VCMI-Windows-arm64.exe");
  const pdb = asset("WinMerge-2.16.60.2-x64-pdb.7z");
  assert.equal(github.pickAsset([symbols, exe], "windows")?.name, exe.name);
  assert.equal(github.pickAsset([symbols], "windows"), undefined);
  assert.equal(github.pickAsset([pdb], "windows"), undefined);
  const debug = asset("app-windows-debug.zip");
  assert.equal(github.pickAsset([debug], "windows"), undefined);
  const provenance = asset("app-windows-provenance.zip");
  assert.equal(github.pickAsset([provenance], "windows"), undefined);
  // Names that merely contain those words are real downloads, not junk.
  for (const [name, id] of [
    ["symbol-editor-windows.zip", "windows"],
    ["appdb.exe", "windows"],
    ["debugger-windows.zip", "windows"],
    ["Provenance.ipa", "ios"],
  ] as const) {
    assert.equal(github.pickAsset([asset(name)], id)?.name, name, name);
  }
});

test("isPlatform only accepts real platform ids", () => {
  assert.equal(isPlatform("windows"), true);
  assert.equal(isPlatform("constructor"), false);
  assert.equal(isPlatform("toString"), false);
});

test("parseDownload records the real platform and survives odd file names", () => {
  assert.equal(
    parseDownload("https://github.com/gogs/gogs/releases/download/v0.14.4/gogs_v0.14.4_darwin_amd64.zip")?.platform,
    "macos",
  );
  assert.equal(
    parseDownload("https://github.com/o/r/releases/download/v1/app-linux-x64.tar.bz2")?.platform,
    "linux",
  );
  const odd = parseDownload("https://github.com/o/r/releases/download/v1/app%zz-windows.zip");
  assert.equal(odd?.file, "app%zz-windows.zip");
  assert.equal(odd?.platform, "windows");
});

test("labels Scoop and winget by their own command names", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("```sh\nscoop install sample-doctor\nwinget install sample-doctor\n```\n"));
  const commands = await github.getInstallCommands("sample-org", "sample-doctor");
  assert.deepEqual(commands, [
    { manager: "scoop", cmd: "scoop install sample-doctor" },
    { manager: "winget", cmd: "winget install sample-doctor" },
  ]);
});

test.after(async () => {
  process.chdir(root);
  if (scratch) await rm(scratch, { recursive: true, force: true });
});
