import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

// Type-aware rules come from the preset (`options.typeAware`, backed by tsrs). Compiler errors stay with `tsc --noEmit`.
export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: cloudflare.ignorePatterns,
  rules: {
    // It already exempts *Error classes; the remaining uses are `instanceof Response`/`Node`, platform globals with one copy per process.
    "@nkzw/no-instanceof": "off",
    // Vercel keeps runtime logs 1 h (Hobby) / 1 d (Pro); durable information belongs in the run record, Sentry or Langfuse.
    "no-console": ["error", { allow: ["warn", "error"] }],
    // tigerstyle §5: a function longer than a screen hides its control flow.
    "max-lines-per-function": ["error", { max: 70, skipBlankLines: true, skipComments: true }],

    // ---- Rollout (Cloudflare migration guide): rules failing at adoption, off until fixed. Enable one rule per commit. ----
    "typescript/no-floating-promises": "off", // rollout: 620 findings
    curly: "off", // rollout: 602 findings
    "typescript/array-type": "off", // rollout: 507 findings
    "typescript/no-unsafe-type-assertion": "off", // rollout: 179 findings
    "import/consistent-type-specifier-style": "off", // rollout: 134 findings
    "import/no-namespace": "off", // rollout: 84 findings
    "typescript/no-non-null-assertion": "off", // rollout: 55 findings
    "unicorn/consistent-function-scoping": "off", // rollout: 39 findings
    "quality/no-unsafe-dictionary-type": "off", // rollout: 35 findings
    "unicorn/prefer-string-replace-all": "off", // rollout: 30 findings
    eqeqeq: "off", // rollout: 30 findings
    "unicorn/numeric-separators-style": "off", // rollout: 25 findings
    "typescript/no-unnecessary-type-assertion": "off", // rollout: 24 findings
    "quality/no-known-value-widening": "off", // rollout: 22 findings
    "no-promise-executor-return": "off", // rollout: 21 findings
    "unicorn/prefer-at": "off", // rollout: 16 findings
    "quality/no-chained-type-assertions": "off", // rollout: 16 findings
    "typescript/no-unsafe-assignment": "off", // rollout: 15 findings
    "unicorn/catch-error-name": "off", // rollout: 11 findings
    "typescript/no-misused-promises": "off", // rollout: 9 findings
    "unicorn/prefer-number-properties": "off", // rollout: 8 findings
    "typescript/use-unknown-in-catch-callback-variable": "off", // rollout: 8 findings
    "typescript/no-unsafe-argument": "off", // rollout: 8 findings
    "quality/no-conditional-empty-object-spread": "off", // rollout: 8 findings
    "quality/no-object-parameters": "off", // rollout: 7 findings
    "unicorn/prefer-structured-clone": "off", // rollout: 6 findings
    "typescript/require-array-sort-compare": "off", // rollout: 6 findings
    "typescript/no-unsafe-member-access": "off", // rollout: 6 findings
    "typescript/no-unsafe-call": "off", // rollout: 5 findings
    "quality/no-array-filter-map": "off", // rollout: 5 findings
    "object-shorthand": "off", // rollout: 5 findings
    "typescript/no-unsafe-return": "off", // rollout: 4 findings
    "typescript/consistent-type-imports": "off", // rollout: 4 findings (one in lib/llm.ts)
    "react/button-has-type": "off", // rollout: 4 findings
    "quality/no-unknown-returns": "off", // rollout: 4 findings
    "react/set-state-in-effect": "off", // rollout: 3 findings; each needs a render-flow change, not a mechanical fix
    "typescript/no-misused-spread": "off", // rollout: 2 findings; ScrambleNumber needs Intl.Segmenter, not a mechanical fix
    "react/refs": "off", // rollout: 2 findings; each needs a render-flow change
    "typescript/no-explicit-any": "off", // rollout: 1 finding; lib/pdb.ts RCSB response needs a schema
    "react/purity": "off", // rollout: 1 finding; components/ui/sidebar.tsx Math.random in render
    "react/no-unknown-property": "off", // rollout: 1 finding; cmdk's `cmdk-input-wrapper` attribute in components/ui/command.tsx
    "oxc/no-accumulating-spread": "off", // rollout: 1 finding; components/sections/chat-app/run-session.ts
  },
  overrides: [
    {
      // rollout: the preset's TypeScript override re-enables this rule, so it is turned off here too (count above).
      files: ["**/*.{ts,tsx,mts,cts}"],
      rules: { "@typescript-eslint/no-floating-promises": "off" },
    },
    {
      // React components are relaxed (tigerstyle §5): their length is markup, not control flow.
      files: ["**/*.tsx"],
      rules: { "max-lines-per-function": "off" },
    },
    {
      // Tests stub console to silence the code under test, and a describe() callback is a list of cases, not control flow.
      files: ["tests/**"],
      rules: { "no-console": "off", "max-lines-per-function": "off" },
    },
    {
      // Build scripts report to the terminal that ran them; stdout is their interface.
      files: ["scripts/**"],
      rules: { "no-console": "off" },
    },
    {
      // listed debt: only shrinks. Split a function below 70 lines, then remove its file here.
      files: [
        "app/api/analyze/route.ts",
        "app/api/expand/route.ts",
        "app/api/report/route.ts",
        "app/api/review/route.ts",
        "app/api/structures/route.ts",
        "lib/pdb.ts",
        "components/sections/chat-app/md/useMdRun.ts",
        "components/sections/chat-app/run-session.ts",
        "components/sections/footer/pixel-grid-math.ts",
        "components/sections/hero/matrixRainEngine.ts",
      ],
      rules: { "max-lines-per-function": "off" },
    },
  ],
});
