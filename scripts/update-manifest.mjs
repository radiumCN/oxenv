#!/usr/bin/env node
/**
 * Updates `manifest/packages.json` from official / authoritative release APIs.
 * Uses Node 20+ built-in fetch with zero external dependencies.
 * Every asset written includes a verified SHA-256 checksum whenever upstream provides one.
 */
import { createHash } from "node:crypto";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, "../manifest/packages.json");

const HEADERS = {
  "User-Agent": "oxenv-manifest-updater/1.0",
  Accept: "application/vnd.github+json, application/json, text/plain, */*",
  ...(process.env.GITHUB_TOKEN
    ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
    : {}),
};

async function getText(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function getJson(url) {
  const text = await getText(url);
  return JSON.parse(text);
}

function parseShaSums(text, filename) {
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    const hash = parts[0];
    const name = parts[1].replace(/^\*/, "");
    if (name === filename && /^[0-9a-fA-F]{64}$/.test(hash)) {
      return hash.toLowerCase();
    }
  }
  return "";
}

function parseAtomEntries(xml) {
  const out = [];
  for (const chunk of xml.split("<entry>").slice(1)) {
    const idMatch = chunk.match(/<id>[^<]*\/([^</]+)<\/id>/);
    const updMatch = chunk.match(/<updated>([^<]+)<\/updated>/);
    if (!idMatch) continue;
    const tag = idMatch[1].trim();
    const date = updMatch ? updMatch[1].split("T")[0] : undefined;
    out.push({ tag, date });
  }
  return out;
}

/**
 * Fetches filename -> sha256 map from GitHub's rate-limit-free `expanded_assets` HTML page.
 * Each asset block lists its download href and (for modern releases) a `sha256:<64hex>` digest.
 */
async function fetchExpandedAssetDigests(repo, tag) {
  const html = await getText(`https://github.com/${repo}/releases/expanded_assets/${tag}`);
  const map = new Map();
  for (const block of html.split("<li").slice(1)) {
    const hrefMatch = block.match(/releases\/download\/[^"']+\/([^"'?#]+)/);
    const digestMatch = block.match(/sha256:([0-9a-f]{64})/);
    if (hrefMatch && digestMatch) {
      map.set(decodeURIComponent(hrefMatch[1]), digestMatch[1].toLowerCase());
    }
  }
  return map;
}

async function fetchNode() {
  const rows = await getJson("https://nodejs.org/dist/index.json");
  const ltsRows = rows.filter((r) => Boolean(r.lts)).slice(0, 4);
  const latestRows = rows.filter((r) => !r.lts).slice(0, 2);
  const selected = [...latestRows, ...ltsRows];
  const entries = [];
  const plats = [
    ["windows-x86_64", "win-x64-zip", "win-x64", "zip"],
    ["windows-aarch64", "win-arm64-zip", "win-arm64", "zip"],
    ["darwin-x86_64", "osx-x64-tar", "darwin-x64", "tar.gz"],
    ["darwin-aarch64", "osx-arm64-tar", "darwin-arm64", "tar.gz"],
    ["linux-x86_64", "linux-x64", "linux-x64", "tar.gz"],
    ["linux-aarch64", "linux-arm64", "linux-arm64", "tar.gz"],
  ];

  for (const row of selected) {
    const ver = row.version.replace(/^v/, "");
    let shasums = "";
    try {
      shasums = await getText(`https://nodejs.org/dist/v${ver}/SHASUMS256.txt`);
    } catch {
      continue;
    }
    const assets = {};
    for (const [plat, tag, slug, ext] of plats) {
      if (!row.files?.includes(tag)) continue;
      const filename = `node-v${ver}-${slug}.${ext}`;
      const sha256 = parseShaSums(shasums, filename);
      if (!sha256) continue;
      assets[plat] = {
        url: `https://nodejs.org/dist/v${ver}/${filename}`,
        sha256,
        archive_type: ext,
        strip_components: 1,
      };
    }
    if (Object.keys(assets).length > 0) {
      entries.push({
        service_id: "node",
        version: ver,
        lts: Boolean(row.lts),
        released_at: row.date,
        assets,
      });
    }
  }
  return entries;
}

async function fetchGo() {
  const rows = await getJson("https://go.dev/dl/?mode=json");
  const mapPlat = (os, arch) => {
    const key = `${os}-${arch}`;
    return {
      "windows-amd64": "windows-x86_64",
      "windows-arm64": "windows-aarch64",
      "darwin-amd64": "darwin-x86_64",
      "darwin-arm64": "darwin-aarch64",
      "linux-amd64": "linux-x86_64",
      "linux-arm64": "linux-aarch64",
    }[key];
  };
  return rows
    .filter((r) => r.stable)
    .slice(0, 4)
    .map((row) => {
      const ver = row.version.replace(/^go/, "");
      const assets = {};
      for (const f of row.files || []) {
        if (f.kind !== "archive") continue;
        const plat = mapPlat(f.os, f.arch);
        if (!plat || !f.sha256) continue;
        assets[plat] = {
          url: `https://go.dev/dl/${f.filename}`,
          sha256: f.sha256.toLowerCase(),
          archive_type: f.filename.endsWith(".zip") ? "zip" : "tar.gz",
          strip_components: 1,
        };
      }
      return { service_id: "go", version: ver, lts: false, assets };
    })
    .filter((e) => Object.keys(e.assets).length > 0);
}

async function fetchJava() {
  const entries = [];
  const targets = [
    ["windows-x86_64", "windows", "x64", "zip"],
    ["darwin-aarch64", "mac", "aarch64", "tar.gz"],
    ["darwin-x86_64", "mac", "x64", "tar.gz"],
    ["linux-x86_64", "linux", "x64", "tar.gz"],
    ["linux-aarch64", "linux", "aarch64", "tar.gz"],
  ];

  for (const major of [21, 17]) {
    const assets = {};
    let version = "";
    let released_at;
    for (const [plat, os, arch, ext] of targets) {
      try {
        const rows = await getJson(
          `https://api.adoptium.net/v3/assets/latest/${major}/hotspot?architecture=${arch}&image_type=jdk&os=${os}&vendor=eclipse`
        );
        const item = rows?.[0];
        const pkg = item?.binary?.package;
        if (!pkg?.link || !pkg?.checksum) continue;
        version =
          item.version?.openjdk_version?.split("+")[0] ||
          item.version?.semver ||
          String(major);
        released_at = item.binary?.updated_at?.split("T")[0];
        assets[plat] = {
          url: pkg.link,
          sha256: pkg.checksum.toLowerCase(),
          archive_type: ext,
          strip_components: 1,
        };
      } catch {
        // Skip unavailable arch/platform
      }
    }
    if (Object.keys(assets).length > 0) {
      entries.push({ service_id: "java", version, lts: true, released_at, assets });
    }
  }
  return entries;
}

async function fetchFlutter() {
  const byVersion = new Map();
  const upsert = (plat, rel, baseUrl) => {
    if (!rel?.sha256 || !rel?.archive) return;
    const cur = byVersion.get(rel.version) || {
      service_id: "flutter",
      version: rel.version,
      lts: false,
      released_at: rel.release_date?.split("T")[0],
      assets: {},
    };
    cur.assets[plat] = {
      url: `${baseUrl}/${rel.archive}`,
      sha256: rel.sha256.toLowerCase(),
      archive_type: "zip",
      strip_components: 1,
    };
    byVersion.set(rel.version, cur);
  };

  try {
    const winData = await getJson(
      "https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json"
    );
    for (const rel of (winData.releases || [])
      .filter((r) => r.channel === "stable" && r.sha256)
      .slice(0, 2)) {
      upsert("windows-x86_64", rel, winData.base_url);
    }
  } catch {
    // skip
  }

  try {
    const macData = await getJson(
      "https://storage.googleapis.com/flutter_infra_release/releases/releases_macos.json"
    );
    const stable = (macData.releases || []).filter(
      (r) => r.channel === "stable" && r.sha256
    );
    for (const rel of stable
      .filter((r) => r.dart_sdk_arch === "arm64")
      .slice(0, 2)) {
      upsert("darwin-aarch64", rel, macData.base_url);
    }
    for (const rel of stable
      .filter((r) => r.dart_sdk_arch === "x64")
      .slice(0, 2)) {
      upsert("darwin-x86_64", rel, macData.base_url);
    }
  } catch {
    // skip
  }

  return [...byVersion.values()]
    .sort((a, b) => (b.released_at || "").localeCompare(a.released_at || ""))
    .slice(0, 3);
}

async function fetchFromAtomWithChecksums(serviceId, repo, checksumFn, assetMapFn, strip) {
  const xml = await getText(`https://github.com/${repo}/releases.atom`);
  const tags = parseAtomEntries(xml)
    .filter((t) => !/(alpha|beta|rc|nightly)/i.test(t.tag))
    .slice(0, 4);
  const entries = [];
  for (const { tag, date } of tags) {
    const ver = tag.replace(/^bun-v/, "").replace(/^v/, "");
    const base = `https://github.com/${repo}/releases/download/${tag}`;
    let checksumText = "";
    const csUrl = checksumFn(base, tag, ver);
    if (csUrl) {
      try {
        checksumText = await getText(csUrl);
      } catch {
        // Optional per-file checksums handled below
      }
    }
    const specs = assetMapFn(tag, ver);
    const assets = {};
    for (const [plat, filename, ext, perFileCs] of specs) {
      let sha256 = checksumText ? parseShaSums(checksumText, filename) : "";
      if (!sha256 && perFileCs) {
        try {
          const single = await getText(`${base}/${perFileCs}`);
          sha256 = parseShaSums(single, filename) || (single.trim().match(/^([0-9a-fA-F]{64})/)?.[1]?.toLowerCase() ?? "");
        } catch {
          // leave empty if unavailable
        }
      }
      if (!sha256) continue;
      assets[plat] = {
        url: `${base}/${filename}`,
        sha256,
        archive_type: ext,
        strip_components: strip,
      };
    }
    if (Object.keys(assets).length > 0) {
      entries.push({
        service_id: serviceId,
        version: ver,
        lts: false,
        released_at: date,
        assets,
      });
    }
  }
  return entries;
}

async function fetchPython() {
  const xml = await getText("https://github.com/astral-sh/python-build-standalone/releases.atom");
  const latest = parseAtomEntries(xml).find((t) => /^\d{8}$/.test(t.tag));
  if (!latest) return [];
  const base = `https://github.com/astral-sh/python-build-standalone/releases/download/${latest.tag}`;
  const sums = await getText(`${base}/SHA256SUMS`);

  const targetMap = [
    ["windows-x86_64", "x86_64-pc-windows-msvc"],
    ["windows-aarch64", "aarch64-pc-windows-msvc"],
    ["darwin-aarch64", "aarch64-apple-darwin"],
    ["darwin-x86_64", "x86_64-apple-darwin"],
    ["linux-x86_64", "x86_64-unknown-linux-gnu"],
    ["linux-aarch64", "aarch64-unknown-linux-gnu"],
  ];

  // Pick the latest patch for each target minor series (3.14, 3.13, 3.12).
  const byMinor = new Map();
  for (const line of sums.split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9a-fA-F]{64})\s+\*?(cpython-(3\.(?:14|13|12)\.\d+)\+\d+-([^-]+-[^-]+-[^-]+(?:-[^-]+)?)-install_only\.tar\.gz)$/);
    if (!m) continue;
    const [, hash, filename, fullVer, triple] = m;
    const target = targetMap.find(([, tr]) => tr === triple);
    if (!target) continue;
    const minor = fullVer.split(".").slice(0, 2).join(".");
    const entry = byMinor.get(minor) || {
      service_id: "python",
      version: fullVer,
      lts: false,
      released_at: latest.date,
      assets: {},
    };
    entry.assets[target[0]] = {
      url: `${base}/${filename}`,
      sha256: hash.toLowerCase(),
      archive_type: "tar.gz",
      strip_components: 1,
    };
    byMinor.set(minor, entry);
  }
  return [...byMinor.values()].filter((e) => Object.keys(e.assets).length > 0);
}

async function fetchPostgres() {
  const xml = await getText("https://github.com/theseus-rs/postgresql-binaries/releases.atom");
  const tags = parseAtomEntries(xml)
    .filter((t) => /^\d+\.\d+\.\d+$/.test(t.tag))
    .slice(0, 4);

  // Pick at most one latest release per major version (e.g. 19, 18, 17).
  const seenMajor = new Set();
  const picked = [];
  for (const t of tags) {
    const major = t.tag.split(".")[0];
    if (seenMajor.has(major)) continue;
    seenMajor.add(major);
    picked.push(t);
  }

  const targets = [
    ["windows-x86_64", "x86_64-pc-windows-msvc"],
    ["windows-aarch64", "aarch64-pc-windows-msvc"],
    ["darwin-aarch64", "aarch64-apple-darwin"],
    ["darwin-x86_64", "x86_64-apple-darwin"],
    ["linux-x86_64", "x86_64-unknown-linux-gnu"],
    ["linux-aarch64", "aarch64-unknown-linux-gnu"],
  ];

  const entries = [];
  for (const { tag, date } of picked) {
    const digests = await fetchExpandedAssetDigests("theseus-rs/postgresql-binaries", tag);
    const base = `https://github.com/theseus-rs/postgresql-binaries/releases/download/${tag}`;
    const assets = {};
    for (const [plat, triple] of targets) {
      const filename = `postgresql-${tag}-${triple}.tar.gz`;
      const sha256 = digests.get(filename);
      if (!sha256) continue;
      assets[plat] = {
        url: `${base}/${filename}`,
        sha256,
        archive_type: "tar.gz",
        strip_components: 1,
      };
    }
    if (Object.keys(assets).length > 0) {
      entries.push({
        service_id: "postgres",
        version: tag,
        lts: false,
        released_at: date,
        assets,
      });
    }
  }
  return entries;
}

async function fetchFromExpandedAssets(serviceId, repo, assetMapFn, strip, maxReleases = 3) {
  const xml = await getText(`https://github.com/${repo}/releases.atom`);
  const tags = parseAtomEntries(xml)
    .filter((t) => !/(alpha|beta|rc|nightly)/i.test(t.tag))
    .slice(0, maxReleases);
  const entries = [];
  for (const { tag, date } of tags) {
    const ver = tag.replace(/^bun-v/, "").replace(/^v/, "");
    const base = `https://github.com/${repo}/releases/download/${tag}`;
    const digests = await fetchExpandedAssetDigests(repo, tag);
    const assets = {};
    for (const [plat, filename, ext] of assetMapFn(tag, ver)) {
      const sha256 = digests.get(filename);
      if (!sha256) continue;
      assets[plat] = {
        url: `${base}/${filename}`,
        sha256,
        archive_type: ext,
        strip_components: strip,
      };
    }
    if (Object.keys(assets).length > 0) {
      entries.push({
        service_id: serviceId,
        version: ver,
        lts: false,
        released_at: date,
        assets,
      });
    }
  }
  return entries;
}

async function fetchRedisWindows() {
  const xml = await getText("https://github.com/redis-windows/redis-windows/releases.atom");
  const tags = parseAtomEntries(xml)
    .filter((t) => !/(alpha|beta|rc)/i.test(t.tag))
    .slice(0, 3);
  const entries = [];
  for (const { tag, date } of tags) {
    const ver = tag.replace(/^v/, "");
    const digests = await fetchExpandedAssetDigests("redis-windows/redis-windows", tag);
    const hit = [...digests.entries()].find(([name]) =>
      name.toLowerCase().includes("x64") && name.endsWith(".zip")
    );
    if (!hit) continue;
    const [filename, sha256] = hit;
    entries.push({
      service_id: "redis",
      version: ver,
      lts: false,
      released_at: date,
      assets: {
        "windows-x86_64": {
          url: `https://github.com/redis-windows/redis-windows/releases/download/${tag}/${filename}`,
          sha256,
          archive_type: "zip",
          strip_components: 1,
        },
      },
    });
  }
  return entries;
}

async function fetchNginx() {
  const xml = await getText("https://github.com/nginx/nginx/releases.atom");
  const tags = parseAtomEntries(xml)
    .filter((t) => /^release-\d+\.\d+\.\d+$/.test(t.tag))
    .slice(0, 3);
  const entries = [];
  for (const { tag, date } of tags) {
    const ver = tag.replace(/^release-/, "");
    const digests = await fetchExpandedAssetDigests("nginx/nginx", tag);
    const filename = `nginx-${ver}.zip`;
    const sha256 = digests.get(filename);
    if (!sha256) continue;
    entries.push({
      service_id: "nginx",
      version: ver,
      lts: false,
      released_at: date,
      assets: {
        "windows-x86_64": {
          url: `https://github.com/nginx/nginx/releases/download/${tag}/${filename}`,
          sha256,
          archive_type: "zip",
          strip_components: 1,
        },
      },
    });
  }
  return entries;
}

async function fetchPhpWindows() {
  const data = await getJson("https://windows.php.net/downloads/releases/releases.json");
  const entries = [];
  const majors = Object.keys(data).filter((k) => /^8\.[23456]$/.test(k)).sort().reverse().slice(0, 4);
  for (const k of majors) {
    const row = data[k];
    if (!row?.version) continue;
    const buildKey = Object.keys(row).find((x) => /^ts-.*-x64$/.test(x)) || Object.keys(row).find((x) => /^nts-.*-x64$/.test(x));
    const zip = buildKey ? row[buildKey]?.zip : null;
    if (!zip?.path || !zip?.sha256 || !/^[0-9a-fA-F]{64}$/.test(zip.sha256)) continue;
    entries.push({
      service_id: "php",
      version: row.version,
      lts: false,
      released_at: row[buildKey]?.mtime?.split("T")[0],
      assets: {
        "windows-x86_64": {
          url: `https://windows.php.net/downloads/releases/${zip.path}`,
          sha256: zip.sha256.toLowerCase(),
          archive_type: "zip",
          strip_components: 0,
        },
      },
    });
  }
  return entries;
}

async function fetchRuby() {
  const xml = await getText("https://github.com/ruby/ruby-builder/releases.atom");
  const tags = parseAtomEntries(xml)
    .filter((t) => /^ruby-\d+\.\d+\.\d+$/.test(t.tag))
    .slice(0, 3);
  const entries = [];
  for (const { tag, date } of tags) {
    const ver = tag.replace(/^ruby-/, "");
    const digests = await fetchExpandedAssetDigests("ruby/ruby-builder", tag);
    const specs = [
      ["darwin-aarch64", `${tag}-darwin-arm64.tar.gz`],
      ["darwin-x86_64", `${tag}-darwin-x64.tar.gz`],
      ["linux-x86_64", `${tag}-ubuntu-24.04-x64.tar.gz`],
      ["linux-aarch64", `${tag}-ubuntu-24.04-arm64.tar.gz`],
    ];
    const assets = {};
    for (const [plat, filename] of specs) {
      const sha256 = digests.get(filename);
      if (!sha256) continue;
      assets[plat] = {
        url: `https://github.com/ruby/ruby-builder/releases/download/${tag}/${filename}`,
        sha256,
        archive_type: "tar.gz",
        strip_components: 1,
      };
    }
    if (Object.keys(assets).length > 0) {
      entries.push({
        service_id: "ruby",
        version: ver,
        lts: false,
        released_at: date,
        assets,
      });
    }
  }
  return entries;
}

async function fetchMariaDb() {
  const data = await getJson("https://downloads.mariadb.org/rest-api/mariadb/all-releases/");
  const stable = (data.releases || [])
    .filter((r) => r.status === "stable" && !r.archived)
    .slice(0, 3);
  const entries = [];
  for (const rel of stable) {
    const ver = rel.release_number;
    const det = await getJson(`https://downloads.mariadb.org/rest-api/mariadb/${ver}/`);
    const files = det.release_data?.[ver]?.files || [];
    const assets = {};
    const win = files.find((f) => (f.file_name || "").endsWith("winx64.zip") && f.checksum?.sha256sum);
    if (win) {
      const url = String(win.file_download_url || "").replace(/^http:\/\//i, "https://");
      const sha256 = String(win.checksum.sha256sum).toLowerCase();
      if (url.startsWith("https://") && /^[0-9a-f]{64}$/.test(sha256)) {
        assets["windows-x86_64"] = { url, sha256, archive_type: "zip", strip_components: 1 };
      }
    }
    const linux = files.find(
      (f) =>
        (f.file_name || "").startsWith(`mariadb-${ver}-linux-systemd-x86_64`) &&
        (f.file_name || "").endsWith(".tar.gz") &&
        f.checksum?.sha256sum
    );
    if (linux) {
      const url = String(linux.file_download_url || "").replace(/^http:\/\//i, "https://");
      const sha256 = String(linux.checksum.sha256sum).toLowerCase();
      if (url.startsWith("https://") && /^[0-9a-f]{64}$/.test(sha256)) {
        assets["linux-x86_64"] = { url, sha256, archive_type: "tar.gz", strip_components: 1 };
      }
    }
    if (Object.keys(assets).length === 0) continue;
    entries.push({
      service_id: "mariadb",
      version: ver,
      lts: rel.release_support_type === "Long Term Support",
      assets,
    });
  }
  return entries;
}

async function fetchRust() {
  const xml = await getText("https://github.com/rust-lang/rust/releases.atom");
  const releases = parseAtomEntries(xml)
    .filter((e) => /^\d+\.\d+\.\d+$/.test(e.tag))
    .slice(0, 4);

  const targets = [
    ["windows-x86_64", "x86_64-pc-windows-msvc"],
    ["windows-aarch64", "aarch64-pc-windows-msvc"],
    ["darwin-aarch64", "aarch64-apple-darwin"],
    ["darwin-x86_64", "x86_64-apple-darwin"],
    ["linux-x86_64", "x86_64-unknown-linux-gnu"],
    ["linux-aarch64", "aarch64-unknown-linux-gnu"],
  ];

  const entries = [];
  for (const { tag, date } of releases) {
    let toml = "";
    try {
      toml = await getText(`https://static.rust-lang.org/dist/channel-rust-${tag}.toml`);
    } catch {
      continue;
    }

    // Extract `[pkg.rust.target.<triple>]` blocks strictly up to the next section header.
    const sections = new Map();
    const lines = toml.split(/\r?\n/);
    let currentTarget = null;
    for (const line of lines) {
      const header = line.match(/^\[([^\]]+)\]$/);
      if (header) {
        const m = header[1].match(/^pkg\.rust\.target\.([^.]+)$/);
        currentTarget = m ? m[1] : null;
        if (currentTarget && !sections.has(currentTarget)) {
          sections.set(currentTarget, {});
        }
        continue;
      }
      if (!currentTarget) continue;
      const kv = line.match(/^([a-z_]+)\s*=\s*(.+)$/);
      if (!kv) continue;
      const rawVal = kv[2].trim();
      const val = rawVal.startsWith('"') && rawVal.endsWith('"') ? rawVal.slice(1, -1) : rawVal;
      sections.get(currentTarget)[kv[1]] = val;
    }

    const assets = {};
    for (const [plat, triple] of targets) {
      const info = sections.get(triple);
      if (!info || info.available !== "true") continue;
      const url = String(info.url || "");
      const sha256 = String(info.hash || "").toLowerCase();
      if (!url.startsWith("https://") || !url.endsWith(".tar.gz")) continue;
      if (!/^[0-9a-f]{64}$/.test(sha256)) continue;
      assets[plat] = {
        url,
        sha256,
        archive_type: "tar.gz",
        strip_components: 1,
      };
    }

    if (Object.keys(assets).length > 0) {
      entries.push({
        service_id: "rust",
        version: tag,
        lts: false,
        released_at: date,
        assets,
      });
    }
  }
  return entries;
}

async function headOk(url) {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      headers: HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function streamVerifyMd5AndComputeSha256(url, md5Url) {
  const md5Text = await getText(md5Url);
  const md5Match = md5Text.match(/\b([0-9a-fA-F]{32})\b/);
  if (!md5Match) {
    throw new Error(`No valid MD5 digest found at ${md5Url}`);
  }
  const expectedMd5 = md5Match[1].toLowerCase();

  console.log(`  [mysql] streaming & verifying ${url} ...`);
  const res = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(300000),
  });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }

  const md5 = createHash("md5");
  const sha256 = createHash("sha256");
  const reader = res.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    md5.update(value);
    sha256.update(value);
  }

  const actualMd5 = md5.digest("hex").toLowerCase();
  if (actualMd5 !== expectedMd5) {
    throw new Error(`MD5 mismatch for ${url}: expected ${expectedMd5}, got ${actualMd5}`);
  }
  return sha256.digest("hex").toLowerCase();
}

async function fetchMySql(prevPackages) {
  const cached = new Map();
  for (const pkg of prevPackages || []) {
    if (pkg.service_id !== "mysql" || !pkg.assets) continue;
    for (const [plat, asset] of Object.entries(pkg.assets)) {
      if (asset?.url && /^[0-9a-f]{64}$/i.test(asset.sha256 || "")) {
        cached.set(`${pkg.version}|${plat}|${asset.url}`, asset.sha256.toLowerCase());
      }
    }
  }

  const rows = await getJson("https://endoflife.date/api/mysql.json");
  // Track the main LTS / widely deployed series: active LTS series plus 8.4 and 8.0.
  const wantedCycles = new Set(["9.7", "8.4", "8.0"]);
  const selected = rows
    .filter((r) => wantedCycles.has(String(r.cycle)) || (r.lts && r.eol === false))
    .slice(0, 3);

  const entries = [];
  for (const row of selected) {
    const cycle = String(row.cycle);
    const ver = String(row.latest || "").trim();
    if (!/^\d+\.\d+\.\d+$/.test(ver)) continue;
    const base = `https://cdn.mysql.com/Downloads/MySQL-${cycle}`;

    const candidates = [
      { plat: "windows-x86_64", urls: [`${base}/mysql-${ver}-winx64.zip`], ext: "zip" },
      {
        plat: "darwin-aarch64",
        urls: [
          `${base}/mysql-${ver}-macos15-arm64.tar.gz`,
          `${base}/mysql-${ver}-macos14-arm64.tar.gz`,
        ],
        ext: "tar.gz",
      },
      {
        plat: "darwin-x86_64",
        urls: [
          `${base}/mysql-${ver}-macos15-x86_64.tar.gz`,
          `${base}/mysql-${ver}-macos14-x86_64.tar.gz`,
        ],
        ext: "tar.gz",
      },
    ];

    const assets = {};
    for (const { plat, urls, ext } of candidates) {
      for (const url of urls) {
        const cacheKey = `${ver}|${plat}|${url}`;
        const hit = cached.get(cacheKey);
        if (hit) {
          assets[plat] = { url, sha256: hit, archive_type: ext, strip_components: 1 };
          break;
        }
        const md5Url = `${url}.md5`;
        if ((await headOk(url)) && (await headOk(md5Url))) {
          const sha256 = await streamVerifyMd5AndComputeSha256(url, md5Url);
          assets[plat] = { url, sha256, archive_type: ext, strip_components: 1 };
          break;
        }
      }
    }

    if (Object.keys(assets).length > 0) {
      entries.push({
        service_id: "mysql",
        version: ver,
        lts: Boolean(row.lts) || cycle === "8.4",
        released_at: row.latestReleaseDate || undefined,
        assets,
      });
    }
  }
  return entries;
}

async function streamComputeSha256(url) {
  console.log(`  [hash] streaming ${url} ...`);
  const res = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const sha256 = createHash("sha256");
  const reader = res.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    sha256.update(value);
  }
  return sha256.digest("hex").toLowerCase();
}

async function fetchMkcert(prevPackages) {
  const cached = new Map();
  for (const pkg of prevPackages || []) {
    if (pkg.service_id !== "mkcert" || !pkg.assets) continue;
    for (const [plat, asset] of Object.entries(pkg.assets)) {
      if (asset?.url && /^[0-9a-f]{64}$/i.test(asset.sha256 || "")) {
        cached.set(`${pkg.version}|${plat}|${asset.url}`, asset.sha256.toLowerCase());
      }
    }
  }

  const xml = await getText("https://github.com/FiloSottile/mkcert/releases.atom");
  const rel = parseAtomEntries(xml).find((e) => /^v?\d+\.\d+\.\d+$/.test(e.tag));
  if (!rel) return [];
  const tag = rel.tag;
  const ver = tag.replace(/^v/, "");
  const digests = await fetchExpandedAssetDigests("FiloSottile/mkcert", tag);

  const specs = [
    ["windows-x86_64", `mkcert-${tag}-windows-amd64.exe`],
    ["windows-aarch64", `mkcert-${tag}-windows-arm64.exe`],
    ["darwin-aarch64", `mkcert-${tag}-darwin-arm64`],
    ["darwin-x86_64", `mkcert-${tag}-darwin-amd64`],
    ["linux-x86_64", `mkcert-${tag}-linux-amd64`],
    ["linux-aarch64", `mkcert-${tag}-linux-arm64`],
  ];

  const assets = {};
  for (const [plat, filename] of specs) {
    const url = `https://github.com/FiloSottile/mkcert/releases/download/${tag}/${filename}`;
    const cacheKey = `${ver}|${plat}|${url}`;
    const sha256 =
      digests.get(filename) ||
      cached.get(cacheKey) ||
      ((await headOk(url)) ? await streamComputeSha256(url) : "");
    if (!/^[0-9a-f]{64}$/.test(sha256)) continue;
    assets[plat] = {
      url,
      sha256,
      archive_type: "raw",
      strip_components: 0,
    };
  }

  if (Object.keys(assets).length === 0) return [];
  return [
    {
      service_id: "mkcert",
      version: ver,
      lts: false,
      released_at: rel.date,
      assets,
    },
  ];
}

async function runAdapter(name, fn) {
  try {
    const rows = await fn();
    console.log(`[ok] ${name}: ${rows.length} releases`);
    return rows;
  } catch (err) {
    console.warn(`[skip] ${name}: ${err.message}`);
    return [];
  }
}

async function main() {
  const prev = existsSync(OUT_PATH)
    ? JSON.parse(readFileSync(OUT_PATH, "utf8"))
    : { packages: [] };

  const results = [
    ...(await runAdapter("node", fetchNode)),
    ...(await runAdapter("go", fetchGo)),
    ...(await runAdapter("rust", fetchRust)),
    ...(await runAdapter("python", fetchPython)),
    ...(await runAdapter("java", fetchJava)),
    ...(await runAdapter("flutter", fetchFlutter)),
    ...(await runAdapter("bun", () =>
      fetchFromAtomWithChecksums(
        "bun",
        "oven-sh/bun",
        (base) => `${base}/SHASUMS256.txt`,
        () => [
          ["windows-x86_64", "bun-windows-x64.zip", "zip"],
          ["darwin-aarch64", "bun-darwin-aarch64.zip", "zip"],
          ["darwin-x86_64", "bun-darwin-x64.zip", "zip"],
          ["linux-x86_64", "bun-linux-x64.zip", "zip"],
          ["linux-aarch64", "bun-linux-aarch64.zip", "zip"],
        ],
        1
      )
    )),
    ...(await runAdapter("deno", () =>
      fetchFromExpandedAssets(
        "deno",
        "denoland/deno",
        () => [
          ["windows-x86_64", "deno-x86_64-pc-windows-msvc.zip", "zip"],
          ["windows-aarch64", "deno-aarch64-pc-windows-msvc.zip", "zip"],
          ["darwin-aarch64", "deno-aarch64-apple-darwin.zip", "zip"],
          ["darwin-x86_64", "deno-x86_64-apple-darwin.zip", "zip"],
          ["linux-x86_64", "deno-x86_64-unknown-linux-gnu.zip", "zip"],
          ["linux-aarch64", "deno-aarch64-unknown-linux-gnu.zip", "zip"],
        ],
        0,
        4
      )
    )),
    ...(await runAdapter("caddy", () =>
      fetchFromExpandedAssets(
        "caddy",
        "caddyserver/caddy",
        (_tag, ver) => [
          ["windows-x86_64", `caddy_${ver}_windows_amd64.zip`, "zip"],
          ["windows-aarch64", `caddy_${ver}_windows_arm64.zip`, "zip"],
          ["darwin-aarch64", `caddy_${ver}_mac_arm64.tar.gz`, "tar.gz"],
          ["darwin-x86_64", `caddy_${ver}_mac_amd64.tar.gz`, "tar.gz"],
          ["linux-x86_64", `caddy_${ver}_linux_amd64.tar.gz`, "tar.gz"],
          ["linux-aarch64", `caddy_${ver}_linux_arm64.tar.gz`, "tar.gz"],
        ],
        0
      )
    )),
    ...(await runAdapter("postgres", fetchPostgres)),
    ...(await runAdapter("mysql", () => fetchMySql(prev.packages))),
    ...(await runAdapter("redis", fetchRedisWindows)),
    ...(await runAdapter("nginx", fetchNginx)),
    ...(await runAdapter("php", fetchPhpWindows)),
    ...(await runAdapter("ruby", fetchRuby)),
    ...(await runAdapter("mariadb", fetchMariaDb)),
    ...(await runAdapter("mkcert", () => fetchMkcert(prev.packages))),
    ...(await runAdapter("mailpit", () =>
      fetchFromExpandedAssets(
        "mailpit",
        "axllent/mailpit",
        () => [
          ["windows-x86_64", "mailpit-windows-amd64.zip", "zip"],
          ["windows-aarch64", "mailpit-windows-arm64.zip", "zip"],
          ["darwin-aarch64", "mailpit-darwin-arm64.tar.gz", "tar.gz"],
          ["darwin-x86_64", "mailpit-darwin-amd64.tar.gz", "tar.gz"],
          ["linux-x86_64", "mailpit-linux-amd64.tar.gz", "tar.gz"],
          ["linux-aarch64", "mailpit-linux-arm64.tar.gz", "tar.gz"],
        ],
        0
      )
    )),
  ];

  // Preserve previous packages for any adapter that failed temporarily.
  const fetchedIds = new Set(results.map((r) => r.service_id));
  const merged = [
    ...results,
    ...(prev.packages || []).filter((p) => !fetchedIds.has(p.service_id)),
  ];

  if (merged.length === 0) {
    console.error("No packages collected; aborting without overwriting manifest.");
    process.exit(1);
  }

  const manifest = {
    schema_version: 1,
    updated_at: new Date().toISOString().split("T")[0],
    packages: merged,
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(`Wrote ${merged.length} release entries to ${OUT_PATH}`);
}

main();
