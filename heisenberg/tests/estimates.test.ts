// 008c: lib/estimates.ts, the pure half of the spend gate: the reservation arithmetic, the ceilings and how an
// environment variable may move them, the estimate record and its hash, and the limits that depend on one
// another (tigerstyle §3). Numbers fixed by the contract (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md,
// 008c) are written out here as literals computed by hand; everything else is checked against a second computation.
// Also the GPU rule: the docking worker never asks Modal for a GPU.

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { canonicalJson } from "../lib/candidate-records"
import {
  ATTEMPTS_PER_CALL_MAX,
  CEILINGS,
  CHARGED_ATTEMPTS_PER_CALL_MAX,
  DEEP_STEPS,
  DEFAULT_RUN_MODE,
  DOCK_SUBMIT_MICROUSD,
  FAST_STEPS,
  INPUT_BYTES_MAX,
  LLM_RATES,
  OUTPUT_TOKENS_MAX,
  RATES_AS_OF,
  RUN_MODES,
  ceilingsFor,
  estimateRun,
  estimateSha256,
  exaReservation,
  llmReservation,
  stepsFor,
  type RunMode,
} from "../lib/estimates"

const MODES: readonly RunMode[] = ["fast", "deep"]

describe("llmReservation: the worst case of one attempt, held before it is sent", () => {
  it("gpt-5.6-terra with a 21,000-byte prompt reserves the contract's 149,064 tokens and 1,578,128 µUSD", () => {
    assert.deepEqual(llmReservation("openai", "gpt-5.6-terra", 21_000), { tokens: 149_064, microusd: 1_578_128 })
  })

  it("tokens are the prompt's bytes (a token covers at least one byte) plus 64 of framing plus the 128,000-token output cap", () => {
    for (const bytes of [0, 1, 999, 100_000, 200_000]) {
      assert.equal(llmReservation("glm", "glm-5.3", bytes).tokens, bytes + 64 + 128_000)
      assert.equal(llmReservation("openai", "gpt-5.6-terra", bytes).tokens, bytes + 64 + 128_000)
    }
  })

  it("µUSD are rounded UP from nano-USD: glm-5.3 at 2 bytes is 563,292.4, so 563,293, never 563,292", () => {
    // (2 + 64) * 1,400 + 128,000 * 4,400 = 563,292,400 nano-USD
    assert.equal(llmReservation("glm", "glm-5.3", 2).microusd, 563_293)
    // 0 bytes: 563,289.6 rounds up to 563,290 (a nearest-rounding bug passes this one, the one above catches it)
    assert.equal(llmReservation("glm", "glm-5.3", 0).microusd, 563_290)
  })

  it("a bigger prompt never reserves less (money is monotone in the prompt's size)", () => {
    for (const [provider, model] of [["openai", "gpt-5.6-terra"], ["glm", "glm-5.3"]] as const) {
      let prior = llmReservation(provider, model, 0)
      for (const bytes of [1, 7, 1_000, 50_000, 199_999, 200_000]) {
        const next = llmReservation(provider, model, bytes)
        assert.ok(next.microusd >= prior.microusd && next.tokens > prior.tokens, `${model} at ${bytes}`)
        prior = next
      }
    }
  })

  it("a prompt over INPUT_BYTES_MAX is refused prompt_too_large, and exactly INPUT_BYTES_MAX is not", () => {
    assert.doesNotThrow(() => llmReservation("openai", "gpt-5.6-terra", INPUT_BYTES_MAX))
    assert.throws(() => llmReservation("openai", "gpt-5.6-terra", INPUT_BYTES_MAX + 1), (e: unknown) => e instanceof Error && e.message.startsWith("prompt_too_large"))
  })

  it("a model with no rate is an error, never a free call", () => {
    assert.throws(() => llmReservation("openai", "gpt-unknown-1", 10))
    assert.throws(() => llmReservation("glm", "gpt-5.6-terra", 10))
  })

  it("the rate table is keyed provider:model and holds the vendors' per-token prices in nano-USD", () => {
    assert.deepEqual(LLM_RATES["openai:gpt-5.6-terra"], { inNanoUsdPerToken: 2_000, outNanoUsdPerToken: 12_000 })
    assert.deepEqual(LLM_RATES["glm:glm-5.3"], { inNanoUsdPerToken: 1_400, outNanoUsdPerToken: 4_400 })
    assert.equal(RATES_AS_OF, "2026-12-10")
  })
})

describe("exaReservation: $7.00 per 1,000 searches plus $1.00 per 1,000 results above ten", () => {
  it("is 7,000 µUSD up to ten results and 1,000 more for each result above ten", () => {
    for (const [n, want] of [[0, 7_000], [1, 7_000], [10, 7_000], [11, 8_000], [25, 22_000], [100, 97_000]] as const) {
      assert.equal(exaReservation(n), want, `numResults ${n}`)
    }
  })
})

describe("DOCK_SUBMIT_MICROUSD: the worst case of one Modal docking submit", () => {
  it("is the contract's arithmetic rounded up, not less", () => {
    // Modal CPU prices in nano-USD: $0.0000131 per physical core-second, $0.00000222 per GiB-second.
    const core = 13_100
    const gib = 2_220
    // 50 pairs x 600 s x (2 cores + 4 GiB), plus the job function 3,600 s x (0.25 core + 0.5 GiB)
    const ligandsNano = 50 * 600 * (2 * core + 4 * gib)
    const jobNano = 3_600 * (0.25 * core + 0.5 * gib)
    assert.equal(ligandsNano, 1_052_400_000, "the contract's $1.0524")
    const worstMicrousd = Math.ceil((ligandsNano + jobNano) / 1_000) // 1,068,186
    assert.ok(DOCK_SUBMIT_MICROUSD >= worstMicrousd, "a reservation below the worst case would let a run overspend")
    assert.ok(DOCK_SUBMIT_MICROUSD - worstMicrousd < 10_000, "rounded up to the next cent, not padded")
    assert.equal(DOCK_SUBMIT_MICROUSD, 1_070_000)
  })
})

describe("ceilings: pinned by mode, lowered and never raised by the environment", () => {
  it("the pinned table is the contract's, for Fast and for Deep", () => {
    assert.deepEqual(CEILINGS.fast, {
      deadlineMs: 600_000,
      candidatesMax: 100,
      dossiersMax: 0,
      tokensMax: 250_000,
      microusdMax: 2_500_000,
      llmInFlightMax: 2,
      routeCallsMax: 80,
      dockSubmitsMax: 0,
    })
    assert.deepEqual(CEILINGS.deep, {
      deadlineMs: 3_600_000,
      candidatesMax: 100,
      dossiersMax: 10,
      tokensMax: 1_000_000,
      microusdMax: 10_000_000,
      llmInFlightMax: 4,
      routeCallsMax: 200,
      dockSubmitsMax: 4,
    })
    assert.deepEqual([...RUN_MODES], ["fast", "deep"])
    assert.equal(DEFAULT_RUN_MODE, "deep", "an absent mode keeps today's browser flow its 1,000,000 tokens and 200 calls")
  })

  it("with no override, ceilingsFor is the pinned table", () => {
    for (const m of MODES) assert.deepEqual(ceilingsFor(m, {}), CEILINGS[m])
  })

  it("each variable lowers its own ceiling and no other", () => {
    const tokens = ceilingsFor("deep", { MAX_TOKENS_PER_RUN: "123456" })
    assert.deepEqual(tokens, { ...CEILINGS.deep, tokensMax: 123_456 })
    const calls = ceilingsFor("fast", { MAX_CALLS_PER_RUN: "7" })
    assert.deepEqual(calls, { ...CEILINGS.fast, routeCallsMax: 7 })
    const spend = ceilingsFor("deep", { MAX_SPEND_MICROUSD_PER_RUN: "4000000" })
    assert.deepEqual(spend, { ...CEILINGS.deep, microusdMax: 4_000_000 })
  })

  it("a variable above the pinned value cannot raise a ceiling (the browser and the environment only ever lower)", () => {
    for (const m of MODES) {
      const raised = ceilingsFor(m, { MAX_TOKENS_PER_RUN: "999999999", MAX_CALLS_PER_RUN: "999999", MAX_SPEND_MICROUSD_PER_RUN: "999999999999" })
      assert.deepEqual(raised, CEILINGS[m])
    }
  })

  it("a variable that is not a positive integer is ignored, not read as zero or as a fraction", () => {
    for (const bad of ["0", "-5", "1.5", "abc", "", " ", "1e3", "NaN"]) {
      for (const key of ["MAX_TOKENS_PER_RUN", "MAX_CALLS_PER_RUN", "MAX_SPEND_MICROUSD_PER_RUN"]) {
        assert.deepEqual(ceilingsFor("deep", { [key]: bad }), CEILINGS.deep, `${key}=${JSON.stringify(bad)}`)
      }
    }
  })

  it("with no env argument it reads process.env", () => {
    const saved = process.env.MAX_TOKENS_PER_RUN
    process.env.MAX_TOKENS_PER_RUN = "5000"
    try {
      assert.equal(ceilingsFor("deep").tokensMax, 5_000)
    } finally {
      if (saved === undefined) delete process.env.MAX_TOKENS_PER_RUN
      else process.env.MAX_TOKENS_PER_RUN = saved
    }
  })
})

describe("dependent limits: constants that only work together fail together", () => {
  const typical = (provider: "openai" | "glm", model: string) => llmReservation(provider, model, 21_000)

  it("one attempt's reservation (the contract's 21,000-byte prompt) fits each mode's token and spend ceiling, on both providers", () => {
    for (const m of MODES) {
      for (const [provider, model] of [["openai", "gpt-5.6-terra"], ["glm", "glm-5.3"]] as const) {
        const r = typical(provider, model)
        assert.ok(r.tokens <= CEILINGS[m].tokensMax, `${m} ${model} tokens`)
        assert.ok(r.microusd <= CEILINGS[m].microusdMax, `${m} ${model} µUSD`)
      }
    }
  })

  it("even the largest prompt the gate accepts fits each mode's spend ceiling (its money can always be reserved by a run that has not spent yet)", () => {
    for (const m of MODES) {
      for (const [provider, model] of [["openai", "gpt-5.6-terra"], ["glm", "glm-5.3"]] as const) {
        assert.ok(llmReservation(provider, model, INPUT_BYTES_MAX).microusd <= CEILINGS[m].microusdMax, `${m} ${model}`)
      }
    }
  })

  it("the output cap does not exceed either model's stated maximum output (128,000 tokens)", () => {
    assert.ok(OUTPUT_TOKENS_MAX <= 128_000)
  })

  it("one call's retry policy (150,000 ms in lib/llm.ts) fits inside Fast's deadline, the shorter one", () => {
    assert.ok(150_000 <= CEILINGS.fast.deadlineMs)
  })

  it("a call can charge at most CHARGED_ATTEMPTS_PER_CALL_MAX of its ATTEMPTS_PER_CALL_MAX attempts, and the worst call fits a Deep run", () => {
    assert.ok(CHARGED_ATTEMPTS_PER_CALL_MAX <= ATTEMPTS_PER_CALL_MAX)
    const worst = typical("openai", "gpt-5.6-terra")
    assert.ok(CHARGED_ATTEMPTS_PER_CALL_MAX * worst.tokens <= CEILINGS.deep.tokensMax)
    assert.ok(CHARGED_ATTEMPTS_PER_CALL_MAX * worst.microusd <= CEILINGS.deep.microusdMax)
  })

  it("Deep's four docking submits at their worst case plus the LLM and Exa expected total fit its spend ceiling", () => {
    const e = estimateRun("deep", "docking_first", {})
    const paidByModel = e.stages.filter((s) => s.kind === "llm" || s.kind === "exa").reduce((sum, s) => sum + s.microusd_expected, 0)
    assert.ok(CEILINGS.deep.dockSubmitsMax * DOCK_SUBMIT_MICROUSD + paidByModel <= CEILINGS.deep.microusdMax)
  })
})

describe("estimateRun: what a run is expected to cost, written before any paid work", () => {
  it("the expected totals are within each mode's token and spend ceiling (else POST /api/runs would refuse every run)", () => {
    for (const m of MODES) {
      const e = estimateRun(m, "docking_first", {})
      assert.ok(e.expected_total_microusd <= CEILINGS[m].microusdMax, `${m} µUSD ${e.expected_total_microusd}`)
      assert.ok(e.expected_total_tokens <= CEILINGS[m].tokensMax, `${m} tokens ${e.expected_total_tokens}`)
    }
  })

  it("the totals are the sums of the stages, and a stage's maximum is never below its expectation", () => {
    for (const m of MODES) {
      const e = estimateRun(m, "docking_first", {})
      assert.equal(e.expected_total_microusd, e.stages.reduce((n, s) => n + s.microusd_expected, 0))
      assert.equal(e.expected_total_tokens, e.stages.reduce((n, s) => n + s.tokens_expected, 0))
      for (const s of e.stages) assert.ok(s.microusd_max >= s.microusd_expected && s.calls_max >= 0, s.step)
    }
  })

  it("records the mode, the rates' date, the ceilings it used, and that no GPU is ever bought", () => {
    for (const m of MODES) {
      const e = estimateRun(m, "docking_first", {})
      assert.equal(e.estimate_version, 1)
      assert.equal(e.mode, m)
      assert.equal(e.rates_as_of, RATES_AS_OF)
      assert.equal(e.gpu, false)
      assert.deepEqual(e.ceilings, CEILINGS[m])
    }
  })

  it("Fast has the four stages it may run, Deep those plus five, in the order the contract lists them", () => {
    assert.deepEqual(new Set(estimateRun("fast", "docking_first", {}).stages.map((s) => s.step)), new Set(["stage1_candidates", "stage1_treatment_overlap", "review", "report"]))
    assert.deepEqual(
      new Set(estimateRun("deep", "docking_first", {}).stages.map((s) => s.step)),
      new Set(["stage1_candidates", "stage1_treatment_overlap", "review", "report", "structures", "analyze", "expand", "dock", "paper"])
    )
    assert.deepEqual(estimateRun("fast", "docking_first", {}).stages.map((s) => s.step), [...FAST_STEPS])
    assert.deepEqual(estimateRun("deep", "docking_first", {}).stages.map((s) => s.step), [...DEEP_STEPS])
    assert.deepEqual([...stepsFor("fast", "docking_first")], [...FAST_STEPS])
    assert.deepEqual([...stepsFor("deep", "docking_first")], [...DEEP_STEPS])
  })

  it("Fast plans no docking submit; Deep plans at most its ceiling of them", () => {
    assert.equal(estimateRun("fast", "docking_first", {}).stages.some((s) => s.kind === "dock"), false)
    const dock = estimateRun("deep", "docking_first", {}).stages.find((s) => s.kind === "dock")
    assert.ok(dock && dock.calls_max <= CEILINGS.deep.dockSubmitsMax && dock.calls_max > 0)
  })

  it("an environment ceiling lowers the recorded ceilings, and an estimate above it is visible in its totals (the 422 case)", () => {
    const e = estimateRun("deep", "docking_first", { MAX_SPEND_MICROUSD_PER_RUN: "1000" })
    assert.equal(e.ceilings.microusdMax, 1_000)
    assert.ok(e.expected_total_microusd > e.ceilings.microusdMax)
  })

  it("the hash is the sha256 of the estimate's canonical JSON, differs by mode, and is stable for the same inputs", () => {
    const fast = estimateRun("fast", "docking_first", {})
    const again = estimateRun("fast", "docking_first", {})
    assert.equal(estimateSha256(fast), estimateSha256(again))
    assert.equal(estimateSha256(fast), createHash("sha256").update(canonicalJson(fast), "utf8").digest("hex"))
    assert.match(estimateSha256(fast), /^[0-9a-f]{64}$/)
    assert.notEqual(estimateSha256(fast), estimateSha256(estimateRun("deep", "docking_first", {})))
    assert.notEqual(
      estimateSha256(estimateRun("deep", "docking_first", {})),
      estimateSha256(estimateRun("deep", "docking_first", { MAX_TOKENS_PER_RUN: "900000" })),
      "approving one estimate is not approving a lowered one"
    )
  })
})

// ---------- GPU: the worker never asks for one ----------

/** The lines of `source` that pass a `gpu=` argument, ignoring comments. */
export function gpuArguments(source: string): string[] {
  return source
    .split("\n")
    .map((line) => line.replace(/#.*$/, ""))
    .filter((line) => /(^|[\s,(])gpu\s*=/.test(line))
}

describe("docking worker: no GPU, ever", () => {
  const workerSource = readFileSync(new URL("../../services/docking/gnina_worker.py", import.meta.url), "utf8")

  it("services/docking/gnina_worker.py passes no gpu= argument anywhere and runs gnina with --no_gpu", () => {
    assert.deepEqual(gpuArguments(workerSource), [], "a GPU kind needs its own contract and approval")
    assert.ok(workerSource.includes("--no_gpu"), "gnina must be told not to look for a GPU")
  })

  it("the scanner fails on a planted gpu= argument and ignores a comment that mentions one", () => {
    assert.deepEqual(gpuArguments('@app.function(image=image, gpu="T4", timeout=600)'), ['@app.function(image=image, gpu="T4", timeout=600)'])
    assert.deepEqual(gpuArguments("@app.function(cpu=2, gpu = None)").length, 1)
    assert.deepEqual(gpuArguments("@app.function(cpu=2)  # never gpu=T4"), [])
    assert.deepEqual(gpuArguments("use_gpu_flag = '--no_gpu'"), [])
  })
})
