import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";

const SHARED_BUTTON =
  "JSXOpeningElement[name.name=/^(Button|Toggle|ToggleGroupItem)$/] > JSXAttribute[name.name='className'] ";
const RESTYLE =
  "/(^|\\s)([a-z-]+:)*(bg-|text-(?!left|center|right|start|end|wrap|nowrap|balance|pretty)|border|shadow|rounded|h-|min-h-|size-|p[xytrbl]?-)/";
const RESTYLE_MESSAGE =
  "Don't restyle <Button>/<Toggle>/<ToggleGroupItem>. Pick a variant, or add one in src/components/ui/ and document it in docs/design/block-shadow.md.";

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      "blob-report/**",
      "ios/**",
      "android/**",
    ],
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
      reactHooks.configs.flat["recommended-latest"],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.js"],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "dexie",
              message:
                "Only src/storage/ may import Dexie directly. Import hooks from @/storage/queries instead.",
            },
            {
              name: "dexie-react-hooks",
              message:
                "Only src/storage/ may import Dexie directly. Import hooks from @/storage/queries instead.",
            },
          ],
          patterns: [
            {
              group: ["dexie/*", "dexie-react-hooks/*"],
              message:
                "Only src/storage/ may import Dexie directly. Import hooks from @/storage/queries instead.",
            },
          ],
        },
      ],
    },
  },
  {
    // The storage boundary rule above (no-restricted-imports) is off here on purpose:
    // src/storage/** is the one place allowed to import Dexie directly.
    files: ["src/storage/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": "off",
    },
  },
  {
    // Project-wide: screens and app shell are on Typography. See docs/design/block-shadow.md
    // "Components". src/components/** is exempt: it defines the px sizes these variants use.
    files: ["src/features/**/*.tsx", "src/app/**/*.tsx"],
    ignores: ["**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name=/^(h[1-6]|p)$/]",
          message: "Use <Typography> from @/components/typography for headings and paragraphs.",
        },
        {
          selector: "JSXAttribute[name.name='className'] Literal[value=/text-\\[/]",
          message: "Arbitrary text sizes are not allowed here. Use a <Typography> variant.",
        },
        {
          selector: "JSXOpeningElement[name.name='button']",
          message:
            "Use <Button>, a ToggleGroup, or <Pressable> from @/components/pressable. Raw buttons drift from the design.",
        },
        {
          selector: `${SHARED_BUTTON}Literal[value=${RESTYLE}]`,
          message: RESTYLE_MESSAGE,
        },
        {
          selector: `${SHARED_BUTTON}TemplateElement[value.raw=${RESTYLE}]`,
          message: RESTYLE_MESSAGE,
        },
        {
          selector: "CallExpression[callee.name='buttonVariants'] Property[key.name='className']",
          message:
            "buttonVariants takes a variant and size only. Add a variant to button.tsx instead.",
        },
        {
          selector:
            "CallExpression[callee.name='cn'] > CallExpression[callee.name='buttonVariants']",
          message:
            "buttonVariants already merges its classes. Pick a variant instead of adding classes.",
        },
      ],
    },
  },
  {
    // StorageProvider and useStorage are deliberately co-located here, not split across two
    // files to satisfy fast-refresh's one-component-per-file heuristic.
    files: ["src/storage/storage-context.tsx"],
    rules: {
      "react-refresh/only-export-components": ["error", { allowExportNames: ["useStorage"] }],
    },
  },
  {
    // shadcn/ui generates components that co-locate a cva() variants helper with the
    // component export. That's upstream, CLI-regenerated code, not an app fast-refresh boundary.
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  {
    // These helpers are co-located with the components that render them, so the table and
    // card list read the same mapping instead of keeping two copies.
    files: ["src/features/routes/route-presentation.tsx"],
    rules: {
      "react-refresh/only-export-components": [
        "error",
        {
          allowExportNames: [
            "STATUS_LABEL",
            "rowSpeciesId",
            "chipForRouteRow",
            "canLogEncounter",
            "rowTapAction",
            "routeBucket",
            "summariseRouteRows",
            "ROUTE_FILTER_BUCKETS",
            "filterRouteRows",
            "searchRouteRows",
            "filterBonusRows",
            "searchBonusRows",
            "chipForBonusMon",
          ],
        },
      ],
    },
  },
  {
    // describeReset is a pure message builder, exported for its own tests, co-located with the
    // dialog that calls it rather than split into a separate file.
    files: ["src/features/routes/reset-encounter-dialog.tsx"],
    rules: {
      "react-refresh/only-export-components": ["error", { allowExportNames: ["describeReset"] }],
    },
  },
  {
    // statusChipFill is StatusChip's own colour lookup, exported so other chip-style controls
    // reuse the one mapping instead of copying it.
    files: ["src/components/status-chip.tsx"],
    rules: {
      "react-refresh/only-export-components": ["error", { allowExportNames: ["statusChipFill"] }],
    },
  },
  {
    // TYPE_FILL is TypeBadge's own colour lookup, exported so other type-coloured controls
    // reuse the one mapping instead of copying it.
    files: ["src/components/type-badge.tsx"],
    rules: {
      "react-refresh/only-export-components": ["error", { allowExportNames: ["TYPE_FILL"] }],
    },
  },
  {
    // partyMembers is PartyScreen's own filter and sort, exported for its own tests rather than
    // split into a separate file.
    files: ["src/features/party/party-screen.tsx"],
    rules: {
      "react-refresh/only-export-components": ["error", { allowExportNames: ["partyMembers"] }],
    },
  },
  {
    // boxedMons is BoxesScreen's own filter and sort, exported for its own tests.
    files: ["src/features/boxes/boxes-screen.tsx"],
    rules: {
      "react-refresh/only-export-components": ["error", { allowExportNames: ["boxedMons"] }],
    },
  },
  eslintConfigPrettier,
);
