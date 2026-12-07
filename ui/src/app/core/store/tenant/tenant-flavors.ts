/**
 * Tenant flavors live in the tenant's name. This mirrors the backend's rule
 * (`ProcessingFlavor.isActiveIn`), so the UI says what the backend will do:
 * a flavor is active when its key is the whole name, or a whole word of it
 * set off by spaces on both sides or by underscores on both sides (at the
 * start or end, one side is enough), in any case. "Clinic_SINGLENAME_R4" and
 * "clinic singlename" have them; "Clinic R45", "PAIN_PERDU" (the key is
 * PAINPERDU) and "Clinic SINGLENAME_R4" (a space before, an underscore
 * after) do not.
 */
export function flavorInName(name: string | null | undefined, key: string): boolean {
  if (!name?.trim() || !key) return false;
  const label = name.toUpperCase();
  const k = key.toUpperCase();
  return (
    label === k ||
    label.startsWith(`${k} `) ||
    label.endsWith(` ${k}`) ||
    label.indexOf(` ${k} `) > 0 ||
    label.startsWith(`${k}_`) ||
    label.endsWith(`_${k}`) ||
    label.indexOf(`_${k}_`) > 0
  );
}

/** The keys active in the name, in the order given. */
export function flavorsInName(name: string | null | undefined, keys: string[]): string[] {
  return keys.filter((key) => flavorInName(name, key));
}

/**
 * The name with exactly the wanted flavors active, among `keys` (the others'
 * words are left alone): the words of unwanted flavors are taken out, the
 * missing flavors appended, and every word joined by underscores. Tenant
 * names avoid spaces, and with one separator throughout, every flavor word
 * is read.
 */
export function nameWithFlavors(name: string, wanted: string[], keys: string[]): string {
  const all = new Set(keys.map((key) => key.toUpperCase()));
  const want = new Set(wanted.map((key) => key.toUpperCase()));
  const kept = name.split(/[\s_]+/).filter((word) => word && (!all.has(word.toUpperCase()) || want.has(word.toUpperCase())));
  const present = new Set(kept.map((word) => word.toUpperCase()));
  return [...kept, ...wanted.filter((key) => !present.has(key.toUpperCase()))].join('_');
}
