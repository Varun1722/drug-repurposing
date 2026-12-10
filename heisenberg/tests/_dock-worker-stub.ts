// A stub of the Modal docking job API (services/docking/gnina_worker.py's job_api) over a real socket, for the
// 008c cancel tests (GNINA_JOB_API_URL = stub.url): /submit starts a job, /status/{id}?since=n returns the
// events a test scripted, and /cancel/{id} answers with the status the test chose (a worker that has the
// endpoint: 200; an older worker: 404; a broken one: 500). `calls` is the oracle for "the worker was asked once".
// Not a test file.

import { createServer } from "node:http"
import { setTimeout as sleep } from "node:timers/promises"
import type { AddressInfo, Socket } from "node:net"

import type { DockJobEvent } from "../lib/types"

export interface WorkerCall {
  method: string
  path: string
}

export interface DockWorkerStub {
  url: string
  /** The id `/submit` answers with (a job id is a primary key: one per test). */
  jobId: string
  calls: WorkerCall[]
  /** Events `/status` serves; push to simulate progress. */
  events: DockJobEvent[]
  /** What `/cancel/{id}` answers. */
  cancelStatus: number
  /** The `done` flag `/status` sends. */
  done: boolean
  /** What `/submit` answers (200 with the job id by default). */
  submitStatus: number
  /** Runs while a `/submit` is being answered, before the reply is sent (a cancel can commit "during the submit"). */
  onSubmit: (() => void | Promise<void>) | null
  /** Milliseconds a `/cancel` takes to answer. */
  cancelDelayMs: number
  /** Cancels in progress right now, and the most at once. */
  cancelsInFlight: number
  cancelsInFlightMax: number
  count(method: string, pathPrefix: string): number
  close(): Promise<void>
}

export async function startDockWorkerStub(jobId = "job-1"): Promise<DockWorkerStub> {
  const stub: DockWorkerStub = {
    url: "",
    jobId,
    calls: [],
    events: [],
    cancelStatus: 200,
    done: false,
    submitStatus: 200,
    onSubmit: null,
    cancelDelayMs: 0,
    cancelsInFlight: 0,
    cancelsInFlightMax: 0,
    count: (method, prefix) => stub.calls.filter((c) => c.method === method && c.path.startsWith(prefix)).length,
    close: async () => {},
  }
  const sockets = new Set<Socket>()
  const server = createServer(async (req, res) => {
    const path = req.url ?? ""
    stub.calls.push({ method: req.method ?? "", path })
    req.resume()
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" })
      res.end(JSON.stringify(body))
    }
    if (req.method === "POST" && path === "/submit") {
      await stub.onSubmit?.()
      return json(stub.submitStatus, stub.submitStatus === 200 ? { jobId } : { detail: "stub" })
    }
    if (req.method === "GET" && path.startsWith("/status/")) {
      const since = Number(new URL(path, "http://x").searchParams.get("since") ?? 0)
      return json(200, { events: stub.events.slice(since), nextIndex: stub.events.length, done: stub.done })
    }
    if (req.method === "POST" && path.startsWith("/cancel/")) {
      stub.cancelsInFlight++
      stub.cancelsInFlightMax = Math.max(stub.cancelsInFlightMax, stub.cancelsInFlight)
      if (stub.cancelDelayMs > 0) await sleep(stub.cancelDelayMs)
      stub.cancelsInFlight--
      return json(stub.cancelStatus, stub.cancelStatus === 200 ? { status: "cancelled" } : { detail: "stub" })
    }
    return json(404, { detail: "not found" })
  })
  server.on("connection", (s) => {
    sockets.add(s)
    s.on("close", () => sockets.delete(s))
  })
  const listening = Promise.withResolvers<void>()
  server.listen(0, "127.0.0.1", () => listening.resolve())
  await listening.promise
  stub.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  stub.close = async () => {
    for (const s of sockets) s.destroy()
    const closed = Promise.withResolvers<void>()
    server.close(() => closed.resolve())
    await closed.promise
  }
  return stub
}
