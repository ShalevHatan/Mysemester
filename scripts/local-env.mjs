// Writes .env.local from the running local Supabase stack.
// Prints only variable names, never values.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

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
// Parsing is tolerant (`KEY = value`, `export KEY=value`), unknown lines are
// preserved verbatim, and values are never printed.
const LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/;
const lines = existsSync(".env.local")
  ? readFileSync(".env.local", "utf8").replace(/\n$/, "").split("\n")
  : [];
const present = new Set();
for (const line of lines) {
  const m = LINE.exec(line);
  const v = m?.[2].replace(/^(['"])(.*)\1$/, "$2");
  if (m && v) present.add(m[1]);
}

// Supabase-derived values are refreshed in place; everything else stays as is.
const written = new Set();
const out = lines.map((line) => {
  const m = LINE.exec(line);
  if (!m || !(m[1] in values)) return line;
  written.add(m[1]);
  return `${m[1]}=${values[m[1]]}`;
});
for (const [k, v] of Object.entries(values)) {
  if (!written.has(k)) out.push(`${k}=${v}`);
}

const generated = {
  ICAL_TOKEN_KEY: () => randomBytes(32).toString("base64"),
  CRON_SECRET: () => randomBytes(24).toString("hex"),
};
const added = [];
for (const [name, make] of Object.entries(generated)) {
  if (present.has(name)) continue;
  out.push(`${name}=${make()}`);
  added.push(name);
}

// Write to a private temp file, then rename, so the secrets are never world-readable.
const tmp = `.env.local.${process.pid}.tmp`;
writeFileSync(tmp, out.join("\n") + "\n", { mode: 0o600 });
chmodSync(tmp, 0o600);
renameSync(tmp, ".env.local");
console.log(
  `Wrote .env.local (mode 600): refreshed ${Object.keys(values).join(", ")}` +
    (added.length ? `; generated ${added.join(", ")}` : "; kept existing generated secrets"),
);
