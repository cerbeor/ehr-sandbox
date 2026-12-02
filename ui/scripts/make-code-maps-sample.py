"""Trim a GET /ehr/code_maps response to a small test sample (argv: in.json out.ts)."""
import json, sys
src = json.load(open(sys.argv[1]))
dep = lambda c: ((c.get('codeStatus') or {}).get('status') or '').lower() == 'deprecated'
sample = {}
for codeset, codes in sorted(src['codeBaseMap'].items()):
    vals = list(codes.values())
    keep = [c for c in vals if not dep(c)][:2] + [c for c in vals if dep(c)][:1]
    sample[codeset] = {c['value']: c for c in keep}
body = json.dumps({'codeBaseMap': sample, 'productMap': {}}, indent=2, ensure_ascii=False)
open(sys.argv[2], 'w').write(f"""/**
 * Trimmed copy of a real `GET /ehr/code_maps` response (Gson, served as
 * text/plain), taken from a running backend on 2026-12-02: every codeset with
 * its first two visible codes and first deprecated one, fields verbatim. The
 * other top-level keys (`productMap` contents, `dtf`, `base`) are dropped.
 *
 * Note the `null` codeset: CDC_PHIN_VADS and CONTRAINDICATION_OR_PRECATION are
 * in Compiled.xml but not in codebase-client's CodesetType enum, so Gson files
 * them under `null` and only one survives. EHR cannot serve them by name.
 *
 * Regenerate: curl -s localhost:4200/ehr/code_maps > code_maps.json, then
 * python3 ui/scripts/make-code-maps-sample.py code_maps.json ui/src/testing/code-maps-sample.ts
 */
export const CODE_MAPS_SAMPLE: object = {body};
""")
