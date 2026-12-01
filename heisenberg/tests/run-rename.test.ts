// Renaming and starring a run: the database function and the PATCH route. A run is only ever
// changed by its owner, a bad body changes nothing, and renaming is not progress (updated_at stays).

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { PATCH } from "../app/api/runs/[id]/route"
import { setAuthResolver } from "../lib/auth"
import { setDb, type Db } from "../lib/db"
import { runs } from "../lib/db-schema"
import { createRun, getRunDetail, listRuns, updateRun } from "../lib/runs"
import { newTestDb } from "./_db"

let db: Db
let close: () => Promise<void>
before(async () => {
  ;({ db, close } = await newTestDb())
  setDb(db)
})
after(async () => {
  setDb(null)
  setAuthResolver(null)
  await close()
})
beforeEach(async () => {
  await db.delete(runs)
  setAuthResolver(async () => ({ isAuthenticated: true, userId: "user_a" }))
})
afterEach(() => setAuthResolver(null))

const patch = (id: string, body: unknown) =>
  PATCH(new Request("http://localhost/api/runs/x", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) })

describe("updateRun", () => {
  it("a new run has no title and is not a favourite", async () => {
    const id = await createRun(db, "user_a", "lupus")
    const [row] = await listRuns(db, "user_a")
    assert.equal(row.id, id)
    assert.equal(row.title, null)
    assert.equal(row.favorite, false)
  })

  it("sets the title and the favourite, together or alone, and null brings the disease back", async () => {
    const id = await createRun(db, "user_a", "lupus")
    assert.equal(await updateRun(db, "user_a", id, { title: "SLE targets" }), true)
    assert.equal((await listRuns(db, "user_a"))[0].title, "SLE targets")
    assert.equal((await listRuns(db, "user_a"))[0].favorite, false)
    await updateRun(db, "user_a", id, { favorite: true })
    assert.deepEqual([(await listRuns(db, "user_a"))[0].title, (await listRuns(db, "user_a"))[0].favorite], ["SLE targets", true])
    await updateRun(db, "user_a", id, { title: null })
    assert.equal((await listRuns(db, "user_a"))[0].title, null)
  })

  it("does not touch updated_at: renaming is not progress", async () => {
    const id = await createRun(db, "user_a", "lupus")
    const before = (await getRunDetail(db, "user_a", id))!.run.updatedAt
    await new Promise((r) => setTimeout(r, 15))
    await updateRun(db, "user_a", id, { title: "x" })
    assert.deepEqual((await getRunDetail(db, "user_a", id))!.run.updatedAt, before)
  })

  it("is false for another user's run, which stays as it was", async () => {
    const id = await createRun(db, "user_a", "lupus")
    assert.equal(await updateRun(db, "user_b", id, { title: "hijack", favorite: true }), false)
    const [row] = await listRuns(db, "user_a")
    assert.deepEqual([row.title, row.favorite], [null, false])
  })

  it("an empty patch is true for the owner and false for anyone else", async () => {
    const id = await createRun(db, "user_a", "lupus")
    assert.equal(await updateRun(db, "user_a", id, {}), true)
    assert.equal(await updateRun(db, "user_b", id, {}), false)
  })
})

describe("PATCH /api/runs/[id]", () => {
  it("renames and stars the caller's run and answers 204", async () => {
    const id = await createRun(db, "user_a", "lupus")
    assert.equal((await patch(id, { title: "  My run  ", favorite: true })).status, 204)
    const [row] = await listRuns(db, "user_a")
    assert.deepEqual([row.title, row.favorite], ["My run", true])
  })

  it("answers 404 for another user's run, an unknown run and an id that is not a uuid", async () => {
    const id = await createRun(db, "user_b", "lupus")
    assert.equal((await patch(id, { title: "x" })).status, 404)
    assert.equal((await patch("00000000-0000-4000-8000-000000000000", { title: "x" })).status, 404)
    assert.equal((await patch("not-a-uuid", { title: "x" })).status, 404)
    assert.equal((await listRuns(db, "user_b"))[0].title, null)
  })

  it("rejects a body that changes nothing or is wrong, and changes nothing", async () => {
    const id = await createRun(db, "user_a", "lupus")
    for (const body of [{}, null, { title: "" }, { title: "   " }, { title: "x".repeat(201) }, { title: 5 }, { favorite: "yes" }, { title: "ok", favorite: 1 }]) {
      assert.equal((await patch(id, body)).status, 400, JSON.stringify(body))
    }
    const [row] = await listRuns(db, "user_a")
    assert.deepEqual([row.title, row.favorite], [null, false])
  })

  it("answers 400 for a body that is not JSON", async () => {
    const id = await createRun(db, "user_a", "lupus")
    const out = await PATCH(new Request("http://localhost/api/runs/x", { method: "PATCH", body: "nope" }), { params: Promise.resolve({ id }) })
    assert.equal(out.status, 400)
  })
})
