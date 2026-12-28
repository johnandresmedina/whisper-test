import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

// Exports go together at the end of the file, never inline on a declaration.
const exportsAtEnd = [
  "error",
  {
    selector: "ExportNamedDeclaration[declaration]",
    message: "Export this at the end of the file: export { name };",
  },
  {
    selector:
      "Program > ExportNamedDeclaration ~ :not(ExportNamedDeclaration, ExportDefaultDeclaration, ExportAllDeclaration)",
    message: "Move this above the exports, which go at the end of the file.",
  },
];

export default defineConfig(
  { ignores: ["dist/", ".test-build/"] },
  js.configs.recommended,
  { rules: { "no-restricted-syntax": exportsAtEnd } },
  {
    files: ["src/**/*.ts"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // node:test handles the promises that test() returns.
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            { from: "package", name: "test", package: "node:test" },
          ],
        },
      ],
    },
  },
  {
    // Fakes are async to match the real methods, even when they have nothing to wait for.
    files: ["src/**/*.spec.ts"],
    rules: { "@typescript-eslint/require-await": "off" },
  },
  { files: ["public/**/*.js"], languageOptions: { globals: globals.browser } },
  { files: ["test/**/*.js"], languageOptions: { globals: globals.node } },
  prettier,
);
