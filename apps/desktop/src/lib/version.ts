/**
 * Extract a clean numeric version (e.g. "1.26.12", "26.15.1", "21.0.12.1")
 * from arbitrary CLI version output such as:
 * - "go version go1.26.12 windows/amd64"
 * - "v26.15.1"
 * - "rustc 1.100.1 (abc123 2026-11-01)"
 * - "openjdk version \"21.0.12.1\" 2026-10-15"
 * - "nginx version: nginx/1.31.11"
 * - "Redis server v=7.4.2 sha=..."
 */
export function extractSemver(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = raw.match(/(?:^|[^\d.])(\d+\.\d+(?:\.\d+){0,2})(?=[^\d.]|$)/);
  return match ? match[1] : null;
}

export function parseSemverParts(ver: string): number[] {
  const clean = extractSemver(ver) ?? ver.trim().replace(/^v/i, "");
  return clean
    .split(/[-+]/)[0]
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const av = pa[i] ?? 0;
    const bv = pb[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareSemver(candidate, current) > 0;
}

export function isPrereleaseVersion(ver: string | null | undefined): boolean {
  if (!ver) return false;
  return /[-_](?:alpha|beta|rc|pre|preview|nightly|canary|dev)(?:[.\-\d]|$)/i.test(
    ver.trim()
  );
}

export function isSameVersion(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (!a || !b) return false;
  const ea = extractSemver(a);
  const eb = extractSemver(b);
  if (!ea || !eb) return a.trim() === b.trim();
  return ea === eb;
}

export function isPathInside(childPath: string, parentDir: string): boolean {
  const norm = (p: string) =>
    p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const c = norm(childPath);
  const p = norm(parentDir);
  return c === p || c.startsWith(`${p}/`);
}
