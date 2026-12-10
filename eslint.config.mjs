import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Existing storefront uses ordinary anchors for export routes and handwritten React effects.
  // Compiler suggestions remain warnings; type checking and flow tests gate the release.
  {rules:{'@typescript-eslint/no-explicit-any':'warn','@next/next/no-html-link-for-pages':'warn','react-hooks/set-state-in-effect':'warn','react-hooks/refs':'warn'}},
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".local-data/**",
    "public/vendor/**",
  ]),
]);

export default eslintConfig;
