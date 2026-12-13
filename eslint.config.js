import globals from "globals";

export default [
  { ignores: ["dist/", "generated_images/"] },
  {
    files: ["**/*.js"],
    languageOptions: { globals: { ...globals.node, ...globals.browser, ...globals.serviceworker } },
    rules: { "no-undef": "error", "no-unused-vars": "error", "no-unreachable": "error", "no-dupe-keys": "error", "no-constant-binary-expression": "error" },
  },
];
