// A real HTTP server that speaks the chat-completions protocol, for the 008c spend-gate tests: a stub provider
// the app reaches over a socket (LLM_PROVIDER=glm with GLM_BASE_URL set to `stub.url`), so an abort, a closed
// connection and a held reply are the real thing, not a mock. It can answer, answer an HTTP error, hold a
// reply until the test releases it, send a `usage` above what the request could have cost, drop the
// connection, or never answer. `requests` is the oracle for "nothing was sent after the stop". Port 0, so
// parallel test files never collide. Not a test file.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo, Socket } from "node:net"
import { setTimeout as sleep } from "node:timers/promises"

export interface Usage {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
}

export type Plan =
  | { kind: "reply"; content?: string; usage?: Usage | null }
  | { kind: "status"; status: number; body?: unknown; headers?: Record<string, string> }
  /** Answers nothing until `release()` (or never: a stub that never answers). */
  | { kind: "hold" }
  /** Destroys the socket: a dropped connection. */
  | { kind: "drop" }

/** The request body the app sends (the fields the tests read). */
export interface ChatBody {
  model?: string
  messages?: { role: string; content: string }[]
  max_tokens?: number
  max_completion_tokens?: number
  [field: string]: unknown
}

export interface StubRequest {
  n: number
  method: string
  path: string
  headers: IncomingMessage["headers"]
  raw: string
  body: ChatBody | null
  /** The client closed the connection before the stub answered (an abort). */
  closedByClient: boolean
  closedAt: number | null
  receivedAt: number
}

export const DEFAULT_USAGE: Usage = { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 }

export interface ProviderStub {
  /** Base URL without a path: GLM_BASE_URL. */
  url: string
  requests: StubRequest[]
  /** Plans are consumed one per request, the last repeating; a function decides from the request. Default: a normal reply. */
  plan(...plans: (Plan | ((req: StubRequest) => Plan))[]): void
  /** Answers every held request; returns how many. */
  release(reply?: { content?: string; usage?: Usage | null }): number
  held(): number
  closedCount(): number
  waitFor(condition: () => boolean, ms?: number): Promise<void>
  waitForRequests(n: number, ms?: number): Promise<void>
  waitForClosed(n: number, ms?: number): Promise<void>
  close(): Promise<void>
}

const body = (content: string, usage: Usage | null | undefined) => ({
  id: "stub",
  choices: [{ finish_reason: "stop", message: { content } }],
  ...(usage === null ? {} : { usage: usage ?? DEFAULT_USAGE }),
})

export async function startProviderStub(): Promise<ProviderStub> {
  const requests: StubRequest[] = []
  const plans: (Plan | ((req: StubRequest) => Plan))[] = []
  const heldResponses: { res: ServerResponse; req: StubRequest }[] = []
  const sockets = new Set<Socket>()

  const send = (res: ServerResponse, status: number, payload: unknown, headers: Record<string, string> = {}) => {
    if (res.destroyed) return
    res.writeHead(status, { "content-type": "application/json", ...headers })
    res.end(typeof payload === "string" ? payload : JSON.stringify(payload))
  }

  const server = createServer((incoming, res) => {
    const chunks: Buffer[] = []
    incoming.on("data", (c: Buffer) => chunks.push(c))
    incoming.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8")
      let parsed: ChatBody | null = null
      try {
        parsed = JSON.parse(raw)
      } catch {
        // a body that is not JSON stays in `raw`
      }
      const req: StubRequest = {
        n: requests.length + 1,
        method: incoming.method ?? "",
        path: incoming.url ?? "",
        headers: incoming.headers,
        raw,
        body: parsed,
        closedByClient: false,
        closedAt: null,
        receivedAt: Date.now(),
      }
      requests.push(req)
      res.on("close", () => {
        if (!res.writableFinished) {
          req.closedByClient = true
          req.closedAt = Date.now()
        }
      })
      const next = plans.length > 1 ? plans.shift()! : plans[0]
      const plan: Plan = typeof next === "function" ? next(req) : (next ?? { kind: "reply", content: "ok" })
      switch (plan.kind) {
        case "reply":
          return send(res, 200, body(plan.content ?? "ok", plan.usage))
        case "status":
          return send(res, plan.status, plan.body ?? { error: { message: "stub error" } }, plan.headers)
        case "hold":
          heldResponses.push({ res, req })
          return
        case "drop":
          res.socket?.destroy()
          return
      }
    })
  })
  server.on("connection", (socket) => {
    sockets.add(socket)
    socket.on("close", () => sockets.delete(socket))
  })
  const listening = Promise.withResolvers<void>()
  server.listen(0, "127.0.0.1", () => listening.resolve())
  await listening.promise
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  const waitFor = async (condition: () => boolean, ms = 5_000) => {
    const end = Date.now() + ms
    while (!condition()) {
      if (Date.now() > end) throw new Error("stub: timed out waiting for a condition")
      await sleep(10)
    }
  }

  return {
    url,
    requests,
    plan: (...next) => void plans.splice(0, plans.length, ...next),
    release: (reply = {}) => {
      const open = heldResponses.splice(0).filter((h) => !h.res.destroyed && !h.req.closedByClient)
      for (const { res } of open) send(res, 200, body(reply.content ?? "ok", reply.usage))
      return open.length
    },
    held: () => heldResponses.filter((h) => !h.res.destroyed && !h.req.closedByClient).length,
    closedCount: () => requests.filter((r) => r.closedByClient).length,
    waitFor,
    waitForRequests: (n, ms) => waitFor(() => requests.length >= n, ms),
    waitForClosed: (n, ms) => waitFor(() => requests.filter((r) => r.closedByClient).length >= n, ms),
    close: async () => {
      for (const { res } of heldResponses.splice(0)) res.destroy()
      for (const s of sockets) s.destroy()
      const closed = Promise.withResolvers<void>()
      server.close(() => closed.resolve())
      await closed.promise
    },
  }
}
