// Writes .env.local from the running local Supabase stack, or, with
// `--target test`, writes .env.test from the separate test stack
// (supabase-test/, started by `npm run db:test:start`). The test target never
// reads or writes .env.local.
// Prints only variable names, never values.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

const TARGETS = {
  dev: {
    file: ".env.local",
    statusArgs: [],
    siteUrl: "http://localhost:3000",
    start: "npx supabase start",
    rerun: "npm run db:env",
  },
  test: {
    file: ".env.test",
    statusArgs: ["--workdir", "supabase-test"],
    siteUrl: "http://localhost:3300",
    start: "npm run db:test:start",
    rerun: "npm run db:test:env",
  },
};

const args = process.argv.slice(2);
const targetIndex = args.indexOf("--target");
const targetName = targetIndex === -1 ? "dev" : args[targetIndex + 1];
const target = TARGETS[targetName];
if (!target) {
  console.error(`Unknown --target "${targetName}". Use one of: ${Object.keys(TARGETS).join(", ")}`);
  process.exit(1);
}
const FILE = target.file;

let status;
try {
  const out = execFileSync("npx", ["supabase", "status", "-o", "json", ...target.statusArgs], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  status = JSON.parse(out.slice(out.indexOf("{")));
} catch {
  console.error(
    `Local Supabase is not running. Start it with \`${target.start}\`, then run \`${target.rerun}\` again.`,
  );
  process.exit(1);
}

const values = {
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY ?? status.SERVICE_ROLE_KEY,
  NEXT_PUBLIC_SITE_URL: target.siteUrl,
  NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN: "true",
};

const missing = Object.entries(values)
  .filter(([, v]) => !v)
  .map(([k]) => k);
if (missing.length > 0) {
  console.error(`Supabase status is missing values for: ${missing.join(", ")}`);
  process.exit(1);
}

// Secrets generated here are kept if the env file already has them: replacing
// ICAL_TOKEN_KEY would make every stored iCal token undecryptable.
// Parsing is tolerant (`KEY = value`, `export KEY=value`), unknown lines are
// preserved verbatim, and values are never printed.
const LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/;
const lines = existsSync(FILE)
  ? readFileSync(FILE, "utf8").replace(/\n$/, "").split("\n")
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

// Web Push (VAPID) keys come as a pair: generated together, kept once present (replacing them
// would orphan every device subscription). The subject is a contact the push services may use.
if (!present.has("NEXT_PUBLIC_VAPID_PUBLIC_KEY") || !present.has("VAPID_PRIVATE_KEY")) {
  const { default: webpush } = await import("web-push");
  const keys = webpush.generateVAPIDKeys();
  const drop = new Set(["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"]);
  for (let i = out.length - 1; i >= 0; i--) {
    const m = LINE.exec(out[i]);
    if (m && drop.has(m[1])) out.splice(i, 1);
  }
  out.push(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}`, `VAPID_PRIVATE_KEY=${keys.privateKey}`);
  added.push("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY");
}
if (!present.has("VAPID_SUBJECT")) {
  out.push("VAPID_SUBJECT=mailto:admin@example.invalid");
  added.push("VAPID_SUBJECT");
}

// Write to a private temp file, then rename, so the secrets are never world-readable.
const tmp = `${FILE}.${process.pid}.tmp`;
writeFileSync(tmp, out.join("\n") + "\n", { mode: 0o600 });
chmodSync(tmp, 0o600);
renameSync(tmp, FILE);
console.log(
  `Wrote ${FILE} (mode 600): refreshed ${Object.keys(values).join(", ")}` +
    (added.length ? `; generated ${added.join(", ")}` : "; kept existing generated secrets"),
);
