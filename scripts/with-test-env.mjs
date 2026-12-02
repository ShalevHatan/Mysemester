// Runs a command with the test stack's environment (.env.test), e.g.
// `node scripts/with-test-env.mjs next build`. `node --env-file` cannot be used for
// Next: its build workers inherit the flag through NODE_OPTIONS, where Node rejects it.
import { spawnSync } from "node:child_process";
import { applyTestEnv } from "../tests/test-env.mjs";

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("Usage: node scripts/with-test-env.mjs <command> [args...]");
  process.exit(1);
}
applyTestEnv();
const result = spawnSync("npx", [command, ...args], { stdio: "inherit" });
process.exit(result.status ?? 1);
