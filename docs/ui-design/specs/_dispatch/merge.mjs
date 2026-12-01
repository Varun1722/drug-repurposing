#!/usr/bin/env node
/**
 * merge.mjs — Phase 3.2/3.3: merge the 5 dimension fragments of a unit into docs/specs/<unit>.spec.md
 * and run the spec-quality checklist.
 *
 *   node docs/specs/_dispatch/merge.mjs <unit> [<unit> ...]        (run from project root)
 *   node docs/specs/_dispatch/merge.mjs --check                    (checklist for all units, no write)
 *
 * The merged file starts with an auto-collected "Flags from dimension agents" block (each fragment's
 * `## Flags for merge` section) and a placeholder "Cross-Agent Corrections & Resolved Discrepancies"
 * block that the orchestrator fills in by hand after reading the flags.
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const specs = path.join(ROOT, 'docs/specs');
const DIMS = [
  ['layout', 'Layout'],
  ['typography', 'Typography'],
  ['colors', 'Colors'],
  ['spacing', 'Spacing'],
  ['components', 'Components, Content & Behavior'],
];
const ALL = ['nav', 'hero', 'legibility-curve', 'vision', 'more-tools', 'pipeline', 'blog', 'faq', 'footer'];
const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const units = args.filter((a) => !a.startsWith('--'));
const targets = units.length ? units : ALL;

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);
const shift = (md) => md.replace(/^(#{1,5}) /gm, (_, h) => `${h}# `); // demote headings one level inside the merged doc

function flagsOf(md) {
  const m = md.match(/^##\s+Flags for merge\s*\n([\s\S]*?)(?=^##\s|\s*$(?![\s\S]))/m);
  return m ? m[1].trim() : '';
}

const rows = [];
for (const unit of targets) {
  const frag = {};
  for (const [d] of DIMS) frag[d] = read(path.join(specs, unit, `${d}.md`));
  const missing = DIMS.map(([d]) => d).filter((d) => !frag[d] || frag[d].trim().length < 800);
  const all = Object.values(frag).filter(Boolean).join('\n');
  const check = {
    unit,
    fragments: `${5 - missing.length}/5`,
    missing: missing.join(',') || '-',
    bytes: all.length,
    unclear: (all.match(/\[UNCLEAR\]/g) || []).length,
    unverified: (all.match(/\[UNVERIFIED\]/g) || []).length,
    // 3.3 checklist heuristics
    exactPx: /\b\d+(\.\d+)?px\b/.test(frag.typography || '') ? 'ok' : 'NO',
    colorsExact: /(#[0-9a-f]{3,8}\b|rgba?\()/i.test(frag.colors || '') ? 'ok' : 'NO',
    responsive: ['1440', '1024', '768', '390'].every((v) => (frag.layout || '').includes(v)) ? 'ok' : 'NO',
    states: /hover|focus|active|expanded|selected/i.test(frag.components || '') ? 'ok' : 'NO',
    interactionModel: /interaction model/i.test(frag.layout || '') ? 'ok' : 'NO',
  };
  rows.push(check);
  if (checkOnly || missing.length) continue;

  const flags = DIMS.map(([d, title]) => {
    const f = flagsOf(frag[d]);
    return f ? `### ${title} agent\n${f}` : '';
  }).filter(Boolean).join('\n\n');

  const md = `# ${unit} — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from \`docs/specs/${unit}/{layout,typography,colors,spacing,components}.md\`).
> Reference data: \`docs/qa/sections/${unit}/\` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

${flags || '_(no flags raised)_'}

---

${DIMS.map(([d, title]) => `# ${title}\n\n${shift(frag[d].trim())}`).join('\n\n---\n\n')}

---

## Screenshot Reference
\`docs/qa/sections/${unit}/shot-1440-r0.png\` (+ \`-1024-\`, \`-768-\`, \`-390-\`; multi-root units add \`-r1\`, \`-r2\`) — the ground truth for how the finished section must look at each viewport.
`;
  fs.writeFileSync(path.join(specs, `${unit}.spec.md`), md);
  console.log(`merged → docs/specs/${unit}.spec.md (${md.length} bytes)`);
}
console.table(rows);
