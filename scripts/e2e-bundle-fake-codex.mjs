import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const fixtures = new URL("../tests/e2e/fixtures/fake-agent/", import.meta.url);
const source = readFileSync(new URL("fake-codex", fixtures), "utf8");
const protocol = readFileSync(new URL("scenarios.mjs", fixtures), "utf8").replace(/^export /gm, "");
const imports = /^import \{[^\n]+\} from "\.\/scenarios\.mjs";$/m;
if (!imports.test(source)) throw new Error("Synthetic fixture imports changed");
const output = process.argv[2] ?? new URL("fake-codex-bundled", fixtures);
writeFileSync(output, source.replace(imports, () => protocol));
chmodSync(output, 0o755);
const path = typeof output === "string" ? output : output.pathname;
execFileSync(process.execPath, [path, "login", "status"], { stdio: "ignore" });
console.log("Synthetic agent bundle passed the login-status contract.");
