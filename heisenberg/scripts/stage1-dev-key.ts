// Writes a random local stage 1 key pair (slice 008s): the signer to heisenberg/.env.local
// (STAGE1_JOB_SIGNING_KEY) and the same key as the worker's keyring to services/stage1/.env.local
// (STAGE1_JOB_KEYS). Both files are gitignored. A dev key only: no real credential is provisioned here.
//
//   cd heisenberg && pnpm stage1:dev-key            # refuses if either file already has its entry
//   cd heisenberg && pnpm stage1:dev-key --force    # replaces both entries (restart the worker after)

import { randomBytes } from "node:crypto"
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseSigner } from "../lib/candidate-service"

const KID = "dev"
const CALLER = "heisenberg-dev"
const SECRET_BYTES = 32 // the worker's minimum, HMAC-SHA256's output size

const files = [
  { path: join(import.meta.dirname, "..", ".env.local"), name: "STAGE1_JOB_SIGNING_KEY" },
  { path: join(import.meta.dirname, "..", "..", "services", "stage1", ".env.local"), name: "STAGE1_JOB_KEYS" },
]

function main(): void {
  const force = process.argv.includes("--force")
  const entry = `${KID}:${CALLER}:${randomBytes(SECRET_BYTES).toString("base64url")}`
  parseSigner(entry) // the same rules the client and the worker apply
  const texts = files.map((f) => (existsSync(f.path) ? readFileSync(f.path, "utf8") : ""))
  // `NAME=` or `export NAME=`: either form is an existing entry.
  const entryLine = (name: string) => new RegExp(`^(export\\s+)?${name}=`)
  // Checked for both files before either is written, so a refusal leaves both unchanged.
  files.forEach((f, i) => {
    if (!force && texts[i].split("\n").some((line) => entryLine(f.name).test(line))) {
      throw new Error(`${f.path} already has ${f.name}; rerun with --force to replace it`)
    }
  })
  files.forEach((f, i) => {
    const kept = texts[i].split("\n").filter((line) => !entryLine(f.name).test(line))
    while (kept.length > 0 && kept[kept.length - 1] === "") kept.pop()
    writeFileSync(f.path, [...kept, `${f.name}=${entry}`, ""].join("\n"), { mode: 0o600 })
    chmodSync(f.path, 0o600) // `mode` applies only when the file is created
    console.log(`wrote ${f.name} to ${f.path}`)
  })
}

main()
