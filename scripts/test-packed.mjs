// Verify the published boundary, not the workspace's dist/, symlinks or source aliases.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(path.join(tmpdir(), "ntm-packed-"));
const version = JSON.parse(readFileSync(path.join(root, "package.json"))).version;
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run npm run test:packed");
function run(exe, args, cwd = temp) {
  return execFileSync(exe, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}
try {
  const [{ filename }] = JSON.parse(run(process.execPath, [npm, "pack", "--json", "--ignore-scripts", "--pack-destination", temp], root));
  writeFileSync(path.join(temp, "package.json"), '{"name":"packed-consumer","private":true,"version":"0.0.0"}');
  run(process.execPath, [npm, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "./" + filename]);
  const entries = { nowtempmail: "NowTempMail", "nowtempmail/webhooks": "verifyWebhook", "nowtempmail/playwright": "TestInbox", "nowtempmail/mcp": "createToolset" };
  for (const [name, member] of Object.entries(entries)) {
    for (const esm of [true, false]) {
      const load = esm ? "await import(" : "require(";
      assert.equal(run(process.execPath, [esm ? "--input-type=module" : "--input-type=commonjs", "-e",
        "console.log(typeof (" + load + JSON.stringify(name) + "))." + member + ")"]).trim(), "function", name);
    }
  }
  const meta = JSON.parse(readFileSync(path.join(temp, "node_modules/nowtempmail/package.json")));
  assert.equal(meta.version, version);
  assert.equal(run(process.execPath, [path.join(temp, "node_modules/nowtempmail", meta.bin.nowtempmail), "--version"]).trim(), version);
  // Compile a real consumer for both NodeNext resolution modes. The optional integration
  // declarations are checked separately by attw with the project's installed peers.
  for (const suffix of ["mts", "cts"]) {
    writeFileSync(path.join(temp, "consumer." + suffix), 'import { NowTempMail, type MessageFilter } from "nowtempmail"; const filter: MessageFilter = { subject: "fixture" }; void new NowTempMail({apiKey:"synthetic"}).mailboxes.attach("t@example.invalid").waitForCode(filter);');
  }
  run(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "--noEmit", "--strict",
    "--skipLibCheck", "--target", "ES2022", "--module", "NodeNext", "consumer.mts", "consumer.cts"]);
  console.log("Packed ESM, CommonJS, optional subpaths, CLI and TypeScript consumers passed.");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
