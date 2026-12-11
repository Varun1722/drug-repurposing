// 010b failure case 15: /api/review parses PubMed with parsePubmedArticleSet. Its papers from the recorded 5-record
// efetch (tests/fixtures/pubmed-010b/efetch.route.xml) must equal what the route returned before for plain records:
// the expected text is computed in this file by HEAD's regex parser and prompt formatter, copied verbatim below from
// `git show HEAD:heisenberg/app/api/review/route.ts` (the commit before the swap) as the oracle. A document with an
// internal subset is refused: the disease search fails the review with its reason, the two drug searches degrade
// with a warning, as any PubMed failure does. The network is a mock; nothing leaves the process.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { POST as review } from "../app/api/review/route"
import { readSSEStream } from "../lib/sse"
import { mockFetch, res } from "./_fetch"
import { fixtureBytes } from "./_literature-010b"
import { testRun } from "./_run"

// ---------- HEAD's parser and formatter, verbatim (the oracle) ----------

interface PubmedPaper {
  title: string
  summary: string
  authors: string[]
  published: string
  pmid: string
  link: string
}

function stripTags(text: string): string {
  const withoutTags = text.replace(/<[^>]+>/g, "")
  return withoutTags
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

function headParsePubmedXml(xml: string): PubmedPaper[] {
  const papers: PubmedPaper[] = []
  const articleRegex = /<PubmedArticle>([\s\S]*?)<\/PubmedArticle>/g
  let match
  while ((match = articleRegex.exec(xml)) !== null) {
    const article = match[1]
    const pmidMatch = article.match(/<PMID[^>]*>(.*?)<\/PMID>/)
    const pmid = pmidMatch ? pmidMatch[1].trim() : ""
    const titleMatch = article.match(/<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/)
    const title = titleMatch ? stripTags(titleMatch[1]).trim() : ""
    const abstractParts: string[] = []
    const abstractTextRegex = /<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g
    let abMatch
    while ((abMatch = abstractTextRegex.exec(article)) !== null) {
      const text = stripTags(abMatch[2]).trim()
      if (!text) continue
      const labelMatch = abMatch[1].match(/Label="([^"]*)"/)
      abstractParts.push(labelMatch ? `${labelMatch[1]}: ${text}` : text)
    }
    const summary = abstractParts.join(" ")
    if (!title || !summary) continue
    const authors: string[] = []
    const authorRegex = /<Author[^>]*>([\s\S]*?)<\/Author>/g
    let authorMatch
    while ((authorMatch = authorRegex.exec(article)) !== null) {
      const authorBlock = authorMatch[1]
      const lastMatch = authorBlock.match(/<LastName>(.*?)<\/LastName>/)
      if (!lastMatch) continue
      const foreMatch = authorBlock.match(/<ForeName>(.*?)<\/ForeName>/)
      authors.push(foreMatch ? `${foreMatch[1]} ${lastMatch[1]}` : lastMatch[1])
    }
    let published = ""
    const pubDateMatch = article.match(/<PubDate>([\s\S]*?)<\/PubDate>/)
    if (pubDateMatch) {
      const yearMatch = pubDateMatch[1].match(/<Year>(.*?)<\/Year>/)
      if (yearMatch) {
        published = yearMatch[1]
      } else {
        const medlineDateMatch = pubDateMatch[1].match(/<MedlineDate>(.*?)<\/MedlineDate>/)
        if (medlineDateMatch) published = medlineDateMatch[1].slice(0, 4)
      }
    }
    papers.push({ title, summary, authors, published, pmid, link: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` })
  }
  return papers
}

function formatPapersForPrompt(papers: PubmedPaper[]): string {
  return papers
    .map((p, i) => {
      const authors = p.authors.slice(0, 3).join(", ") + (p.authors.length > 3 ? " et al." : "")
      return (
        `[${i + 1}] ${p.title}\n` +
        `    Authors: ${authors}\n` +
        `    Published: ${p.published}\n` +
        `    PMID: ${p.pmid}\n` +
        `    Abstract: ${p.summary.slice(0, 500)}...\n`
      )
    })
    .join("\n")
}

// ---------- the route on a mock network ----------

const ROUTE_XML = Buffer.from(fixtureBytes("efetch.route.xml")).toString("utf8")
const ROUTE_IDS = ["28724365", "31885755", "34721377", "36226244", "41037123"]
const SUBSET = ROUTE_XML.replace(/(<!DOCTYPE[^>]*)>/, '$1 [<!ENTITY x "crafted internal subset">]>')

let http: ReturnType<typeof mockFetch>
let firstPassUsers: string[]
beforeEach(() => {
  process.env.OPENAI_API_KEY = "test-key"
  process.env.EXA_API_KEY = "test-key"
  firstPassUsers = []
})
afterEach(() => http.restore())

function network(efetch: string[]) {
  http = mockFetch({
    "eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch": res(200, { esearchresult: { idlist: ROUTE_IDS } }),
    "eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch": efetch.map((xml) => res(200, xml)),
    "api.exa.ai": res(200, { results: [] }),
    "pubchem.ncbi.nlm.nih.gov": res(404),
    "api.openai.com": ({ init }) => {
      const body = JSON.parse(String(init.body))
      const system: string = body.messages[0].content
      const user: string = body.messages[1].content
      const reply = (content: string) => res(200, { choices: [{ finish_reason: "stop", message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } })
      if (system.includes("data-extraction")) return reply(JSON.stringify({ drugs: [] }))
      if (system.includes("research assistant")) return reply(JSON.stringify({ proteins: ["EGFR", "KRAS"] }))
      if (system.includes("expert biomedical researcher")) firstPassUsers.push(user)
      return reply("A review.")
    },
  })
}

async function runReview(runId: string) {
  const response = await review(new Request("http://t/api/review", { method: "POST", body: JSON.stringify({ disease: "test disease", runId }) }))
  const events: { type: string; [k: string]: unknown }[] = []
  try {
    await readSSEStream(response, (event) => void events.push(event as never), "review")
  } catch (error) {
    // readSSEStream throws on the route's "error" event; it is kept as one.
    events.push({ type: "error", message: error instanceof Error ? error.message : String(error) })
  }
  return events
}

describe("(15) /api/review reads PubMed through parsePubmedArticleSet", () => {
  let runId: string
  let close: () => Promise<void>
  before(async () => void ({ runId, close } = await testRun()))
  after(() => close())

  it("the recorded 5-record efetch gives the papers HEAD's parser gave (title, labelled summary, authors, year, PMID)", async () => {
    const expected = headParsePubmedXml(ROUTE_XML)
    assert.deepEqual(expected.map((p) => p.pmid), ROUTE_IDS, "the oracle reads all five")
    network([ROUTE_XML])
    const events = await runReview(runId)
    assert.ok(events.some((e) => e.type === "complete"), JSON.stringify(events.filter((e) => e.type === "error")))
    assert.equal(firstPassUsers.length, 1)
    const user = firstPassUsers[0]
    const papers = formatPapersForPrompt(expected)
    assert.ok(user.includes(papers), "the first-pass prompt carries the same papers, byte for byte")
    assert.ok(events.some((e) => e.type === "progress" && e.message === "Found 5 papers on PubMed"))
  })
  it("an internal subset in the disease search's efetch fails the review with the parser's reason", async () => {
    network([SUBSET])
    const events = await runReview(runId)
    const error = events.find((e) => e.type === "error")
    assert.ok(error, "the review fails")
    assert.match(String(error.message), /doctype|subset/i)
    assert.ok(!events.some((e) => e.type === "complete"))
    assert.equal(firstPassUsers.length, 0, "no paper reached the model")
  })
  it("an internal subset in the two drug searches degrades each with a warning; the review completes", async () => {
    network([ROUTE_XML, SUBSET])
    const events = await runReview(runId)
    const complete = events.find((e) => e.type === "complete") as { warnings: { target?: string; message: string }[] } | undefined
    assert.ok(complete, JSON.stringify(events.filter((e) => e.type === "error")))
    const pubmed = complete.warnings.filter((w) => w.target === "drug papers" || w.target === "repurposing papers")
    assert.deepEqual(pubmed.map((w) => w.target).sort(), ["drug papers", "repurposing papers"])
    for (const w of pubmed) assert.match(w.message, /doctype|subset/i)
  })
  it("(security 8) an efetch of 20 records (over the route's articlesMax 15) fails the disease search", async () => {
    const articles = /<PubmedArticle>[\s\S]*<\/PubmedArticle>/.exec(ROUTE_XML)![0]
    const doc = ROUTE_XML.replace(articles, articles.repeat(4))
    assert.equal((doc.match(/<PubmedArticle>/g) ?? []).length, 20)
    network([doc])
    const events = await runReview(runId)
    assert.ok(events.some((e) => e.type === "error"), "the review fails")
    assert.equal(firstPassUsers.length, 0)
  })
  it("(Amendment: route caps) one record with 30 abstract sections does not fail the review search", async () => {
    // crafted: the first record's Abstract replaced by 30 labelled sections (over the trace's 24 passages per record).
    const sections = Array.from({ length: 30 }, (_, i) => `<AbstractText Label="S${i}">section ${i}.</AbstractText>`).join("")
    const doc = ROUTE_XML.replace(/<Abstract>[\s\S]*?<\/Abstract>/, `<Abstract>${sections}</Abstract>`)
    network([doc])
    const events = await runReview(runId)
    assert.ok(events.some((e) => e.type === "complete"), JSON.stringify(events.filter((e) => e.type === "error")))
    assert.ok(events.some((e) => e.type === "progress" && e.message === "Found 5 papers on PubMed"))
    assert.ok(firstPassUsers[0].includes("S0: section 0."), "the long record's sections reach the prompt")
  })
  it("(security 8) an efetch over the route's 4 MiB byte cap fails the disease search", async () => {
    const doc = ROUTE_XML.replace("</PubmedArticleSet>", `</PubmedArticleSet>${"\n".repeat(4 * 1024 * 1024)}`)
    network([ROUTE_XML])
    // mockFetch hands out a clone (a tee) of each reply, and cancelling one branch of a tee waits for the other, which
    // nothing reads; real fetch bodies are not tees. So the oversized efetch is answered with a fresh Response here.
    const mocked = globalThis.fetch
    globalThis.fetch = (async (input: unknown, init?: RequestInit) =>
      String(input).includes("/efetch.fcgi") ? new Response(doc, { status: 200 }) : mocked(input as string, init)) as typeof fetch
    const events = await runReview(runId)
    assert.ok(events.some((e) => e.type === "error"), "the review fails")
    assert.equal(firstPassUsers.length, 0)
  })
})
