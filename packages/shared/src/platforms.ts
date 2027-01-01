export type PlatformId = "android" | "ios" | "windows" | "macos" | "linux" | "web";

export interface Platform {
  id: PlatformId;
  label: string;
  /** GitHub topics used to discover apps for this platform */
  topics: string[];
  minStars: number;
  /** release-asset matcher */
  asset: RegExp;
  /** case-sensitive extra matcher for CamelCase names ("WinMerge", "MacDown") that a case-insensitive token rule cannot tell from "winboat" or "machine" */
  assetCamel?: RegExp;
}

/** True when a release file name belongs to this platform. Use this instead of `asset.test` so the CamelCase matcher counts too. */
export function assetMatches(id: PlatformId, name: string): boolean {
  const p = PLATFORMS[id];
  return p.asset.test(name) || (p.assetCamel?.test(name) ?? false);
}

// Platform names must match as whole tokens, separated by "-", "_" or "." (or
// followed by a digit, as in "win64" and "windows10"). Substring matching put
// every "darwin" archive on Windows, because "darwin" contains "win", and
// offered "winboat-linux-unpacked.zip" as a Windows download.
const token = (names: string) => String.raw`(?:^|[._-])(?:${names})(?=[._-]|\d|$)`;
/** Archives every desktop platform ships in, not just .zip for Windows/macOS and .tar.gz for Linux. */
const ARCHIVE = String.raw`\.(?:zip|7z|tgz|tar(?:\.(?:gz|xz|bz2|zst))?)$`;
// Same archive endings, case-insensitive, for the CamelCase matchers below:
// their app-name prefix must stay case-sensitive ("WinMerge", not "winboat"),
// but "WinMerge-...-Setup.ZIP" is still a Windows archive.
const ARCHIVE_CI = String.raw`\.(?:[Zz][Ii][Pp]|7[Zz]|[Tt][Gg][Zz]|[Tt][Aa][Rr](?:\.(?:[Gg][Zz]|[Xx][Zz]|[Bb][Zz]2|[Zz][Ss][Tt]))?)$`;

// Android and Alpine share an extension. A Linux/Alpine package names its CPU
// right after the platform ("linux_amd64", "alpine-arm64"), sometimes with a
// version after that ("installer_alpine_arm64_2.5.18.apk"); an Android app
// with "linux" in its name ("linux-deploy-2.6.1.apk") has no CPU there.
// Cover the full Alpine/GoReleaser architecture set, not just the common four.
const CPU = "(?:amd64|x86_64|x64|arm64|aarch64|armv7l?|armv6l?|armhf|armel|386|i386|i686|x86|loong64|loongarch64|riscv64|ppc64le|s390x|mips64le)";
const LINUX_APK = String.raw`(?:^|[._-])(?:linux|alpine)[._-]${CPU}(?:[._-].*)?\.apk$`;

export const PLATFORMS: Record<PlatformId, Platform> = {
  android: { id: "android", label: "Android", topics: ["android-app", "android"], minStars: 300, asset: new RegExp(String.raw`^(?!.*${LINUX_APK}).*\.apk$`, "i") },
  ios: { id: "ios", label: "iOS", topics: ["ios-app", "ios"], minStars: 300, asset: /\.ipa$/i },
  windows: {
    id: "windows", label: "Windows", topics: ["windows-app", "windows"], minStars: 500,
    // ".exe" inside an archive name ("winmerge-...-ARM64-exe.zip") is a Windows build too.
    asset: new RegExp(String.raw`\.(?:exe|msi|msix|msixbundle|appx|appxbundle)$|(?:${token("windows|win|mingw(?:64|32)?")}|${token("exe")}).*${ARCHIVE}`, "i"),
    assetCamel: new RegExp(String.raw`^Win(?:dow)?(?=[A-Z]).*${ARCHIVE_CI}`),
  },
  macos: {
    id: "macos", label: "macOS", topics: ["macos-app", "macos"], minStars: 500,
    // A zipped ".app" bundle ("Maccy.app.zip") is a macOS build even with no platform token.
    asset: new RegExp(String.raw`\.(?:dmg|pkg)$|\.app\.(?:zip|7z)$|(?:${token("macos|mac-os|darwin|osx|mac")}).*${ARCHIVE}`, "i"),
    assetCamel: new RegExp(String.raw`^Mac(?=[A-Z]).*${ARCHIVE_CI}`),
  },
  linux: {
    id: "linux", label: "Linux", topics: ["linux-app", "linux"], minStars: 500,
    asset: new RegExp(String.raw`\.(?:appimage|deb|rpm|flatpak|snap)$|${LINUX_APK}|(?:${token("linux|alpine|ubuntu|debian|fedora|archlinux|opensuse")}).*${ARCHIVE}`, "i"),
  },
  web: { id: "web", label: "Web apps", topics: ["self-hosted"], minStars: 1500, asset: /^$/ },
};

export const PLATFORM_ORDER: PlatformId[] = ["android", "ios", "windows", "macos", "linux", "web"];

export function isPlatform(s: string): s is PlatformId {
  // `s in PLATFORMS` also answers true for "constructor" and "toString".
  return Object.hasOwn(PLATFORMS, s);
}

export function platformsFromAssets(names: string[]): PlatformId[] {
  return PLATFORM_ORDER.filter((id) => id !== "web" && names.some((n) => assetMatches(id, n)));
}
