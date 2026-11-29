// The Clerk webhook (app/api/webhooks/clerk/route.ts): when a user deletes their account, their
// saved runs go too. Requests are signed here the way Clerk's sender (Svix) signs them, so the real
// verifyWebhook runs: only a correctly signed, fresh delivery may delete anything.

import assert from "node:assert/strict"
import { createHmac, randomBytes } from "node:crypto"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { NextRequest } from "next/server"

import { POST } from "../app/api/webhooks/clerk/route"
import { setDb, type Db } from "../lib/db"
import { appendChat, createDockJob, createRun, getRunDetail, saveStep } from "../lib/runs"
import { newTestDb } from "./_db"

const SECRET = `whsec_${randomBytes(24).toString("base64")}`
const ENV = "CLERK_WEBHOOK_SIGNING_SECRET"
const savedSecret = process.env[ENV]

let db: Db
let close: () => Promise<void>
before(async () => void ({ db, close } = await newTestDb()))
after(() => close())
beforeEach(async () => {
  const { runs } = await import("../lib/db-schema")
  await db.delete(runs)
  setDb(db)
  process.env[ENV] = SECRET
  console.error = () => {}
  console.info = () => {}
})
afterEach(() => {
  setDb(null)
  if (savedSecret === undefined) delete process.env[ENV]
  else process.env[ENV] = savedSecret
})

/** A delivery as Clerk sends it: svix-id, svix-timestamp and an HMAC-SHA256 signature of `${id}.${timestamp}.${body}`. */
function delivery(event: object, opts: { secret?: string; ageSeconds?: number; tamper?: boolean } = {}) {
  const body = JSON.stringify(event)
  const id = `msg_${randomBytes(8).toString("hex")}`
  const timestamp = String(Math.floor(Date.now() / 1000) - (opts.ageSeconds ?? 0))
  const key = Buffer.from((opts.secret ?? SECRET).replace(/^whsec_/, ""), "base64")
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")
  return new NextRequest("http://localhost/api/webhooks/clerk", {
    method: "POST",
    headers: { "content-type": "application/json", "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` },
    body: opts.tamper ? body.replace("user_a", "user_b") : body,
  })
}
const userDeleted = (id: string | null) => ({ type: "user.deleted", object: "event", data: { object: "user", id, deleted: true } })

async function seed() {
  const mine = await createRun(db, "user_a", "asthma")
  await saveStep(db, mine, { step: "review", output: {} })
  await createDockJob(db, mine, "job-1", 1)
  await appendChat(db, mine, [{ role: "user", content: "hi" }])
  const theirs = await createRun(db, "user_b", "gout")
  return { mine, theirs }
}

describe("POST /api/webhooks/clerk", () => {
  it("user.deleted removes every run of that user, with its steps, jobs and chat, and no one else's", async () => {
    const { mine, theirs } = await seed()
    await createRun(db, "user_a", "migraine")
    const out = await POST(delivery(userDeleted("user_a")))
    assert.equal(out.status, 200)
    assert.deepEqual(await out.json(), { deleted: 2 })
    assert.equal(await getRunDetail(db, "user_a", mine), null)
    assert.ok(await getRunDetail(db, "user_b", theirs))
    const { chatMessages, dockJobs, runSteps } = await import("../lib/db-schema")
    for (const table of [runSteps, dockJobs, chatMessages]) assert.equal((await db.select().from(table)).length, 0)
  })

  it("a repeated delivery (Clerk retries) is fine: nothing left to delete", async () => {
    await seed()
    assert.deepEqual(await (await POST(delivery(userDeleted("user_a")))).json(), { deleted: 1 })
    assert.deepEqual(await (await POST(delivery(userDeleted("user_a")))).json(), { deleted: 0 })
  })

  it("rejects with 400 and deletes nothing: no signature, a wrong secret, a changed body, or an old delivery", async () => {
    const { mine } = await seed()
    const unsigned = new NextRequest("http://localhost/api/webhooks/clerk", { method: "POST", body: JSON.stringify(userDeleted("user_a")) })
    const wrongSecret = delivery(userDeleted("user_a"), { secret: `whsec_${randomBytes(24).toString("base64")}` })
    const tampered = delivery(userDeleted("user_a"), { tamper: true })
    const replayed = delivery(userDeleted("user_a"), { ageSeconds: 60 * 60 })
    for (const [name, req] of Object.entries({ unsigned, wrongSecret, tampered, replayed })) {
      assert.equal((await POST(req)).status, 400, name)
    }
    assert.ok(await getRunDetail(db, "user_a", mine), "the run is untouched")
  })

  it("other events, and a deletion without a user id, are acknowledged and change nothing", async () => {
    const { mine } = await seed()
    for (const event of [{ type: "user.created", object: "event", data: { id: "user_a" } }, userDeleted(null)]) {
      assert.equal((await POST(delivery(event))).status, 200)
    }
    assert.ok(await getRunDetail(db, "user_a", mine))
  })

  it("without a signing secret it answers 503 (a setup problem, not the sender's) and deletes nothing", async () => {
    const { mine } = await seed()
    const req = delivery(userDeleted("user_a"))
    delete process.env[ENV]
    const out = await POST(req)
    assert.equal(out.status, 503)
    assert.match(((await out.json()) as { error: string }).error, /not configured/)
    assert.ok(await getRunDetail(db, "user_a", mine))
  })

  it("a database that is down is 503, so Clerk retries the delivery later, and its text is not sent back", async () => {
    setDb({
      delete() {
        throw new Error("connect ECONNREFUSED ep-cool-1234.us-east-2.aws.neon.tech:5432")
      },
    } as unknown as Db)
    const out = await POST(delivery(userDeleted("user_a")))
    assert.equal(out.status, 503)
    assert.doesNotMatch(await out.text(), /neon\.tech|ECONNREFUSED/)
  })
})
