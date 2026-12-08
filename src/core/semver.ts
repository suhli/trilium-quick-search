export function parseSemver(version: string | null | undefined): [number, number, number] {
  if (!version) {
    return [0, 0, 0];
  }
  const cleaned = version.trim().replace(/^v/i, "").split("-")[0] ?? "";
  const parts = cleaned.split(".");
  const major = Number.parseInt(parts[0] ?? "0", 10);
  const minor = Number.parseInt(parts[1] ?? "0", 10);
  const patch = Number.parseInt(parts[2] ?? "0", 10);
  return [
    Number.isFinite(major) ? major : 0,
    Number.isFinite(minor) ? minor : 0,
    Number.isFinite(patch) ? patch : 0
  ];
}

export function compareSemver(a: string | null | undefined, b: string | null | undefined): number {
  const [aMaj, aMin, aPat] = parseSemver(a);
  const [bMaj, bMin, bPat] = parseSemver(b);
  if (aMaj !== bMaj) {
    return aMaj > bMaj ? 1 : -1;
  }
  if (aMin !== bMin) {
    return aMin > bMin ? 1 : -1;
  }
  if (aPat !== bPat) {
    return aPat > bPat ? 1 : -1;
  }
  return 0;
}
