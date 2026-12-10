import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    // The E2E dev server's build directory (NEXT_DIST_DIR in playwright.config.ts).
    ".next-test/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Agent worktrees and tooling live under .claude/ and have their own builds.
    ".claude/**",
  ]),
  {
    // The secret key is read in exactly one file: the admin client.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/supabase/admin.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "MemberExpression[object.object.name='process'][object.property.name='env'][property.name='SUPABASE_SECRET_KEY']",
          message: "Secret key bypasses RLS; read it only in src/server/supabase/admin.ts (ADR-0001).",
        },
      ],
    },
  },
  {
    // And the admin client is imported only by the sync service, cron routes, account deletion, the demo and the owner's dashboard.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/sync/**", "src/app/api/cron/**", "src/server/supabase/admin.ts", "src/server/account/**", "src/server/demo/**", "src/server/admin/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/supabase/admin", "**/server/supabase/admin", "**/supabase/admin"],
              message:
                "The admin client bypasses RLS; import it only from src/sync/**, src/app/api/cron/**, src/server/account/**, src/server/demo/** or src/server/admin/** (ADR-0001, ADR-0014, ADR-0019).",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
