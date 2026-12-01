// Writes .env.local from the running local Supabase stack.
// Prints only variable names, never values.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

let status;
try {
  const out = execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  status = JSON.parse(out.slice(out.indexOf("{")));
} catch {
  console.error(
    "Local Supabase is not running. Start it with `npx supabase start`, then run `npm run db:env` again.",
  );
  process.exit(1);
}

const values = {
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY ?? status.SERVICE_ROLE_KEY,
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN: "true",
};

const missing = Object.entries(values)
  .filter(([, v]) => !v)
  .map(([k]) => k);
if (missing.length > 0) {
  console.error(`Supabase status is missing values for: ${missing.join(", ")}`);
  process.exit(1);
}

// Secrets generated here are kept if .env.local already has them: replacing
// ICAL_TOKEN_KEY would make every stored iCal token undecryptable.
const existing = new Map();
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) existing.set(m[1], m[2]);
  }
}
const generated = {
  ICAL_TOKEN_KEY: () => randomBytes(32).toString("base64"),
  CRON_SECRET: () => randomBytes(24).toString("hex"),
};
for (const [name, make] of Object.entries(generated)) {
  values[name] = existing.get(name) || make();
}

writeFileSync(
  ".env.local",
  Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n") + "\n",
);
console.log(`Wrote .env.local with: ${Object.keys(values).join(", ")}`);
