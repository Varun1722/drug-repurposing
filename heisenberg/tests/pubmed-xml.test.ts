// 010b, the XML trust boundary (lib/pubmed-xml.ts): failure cases 1 (structured abstract, negation, markup, the
// fast-check round trip), 6 (oversized or malformed XML, parser side) and 7 (entity expansion and external
// entities), and invariant I8. Written from the slice contract by an independent author; the expected passage texts
// come from this file's own decoder over the recorded bytes, never from the code under test.

import assert from "node:assert/strict"
import { createRequire, syncBuiltinESMExports } from "node:module"
import { after, before, describe, it } from "node:test"
import fc from "fast-check"

import { PUBMED_XML_DEPTH_MAX, PubmedXmlError, parsePubmedArticleSet } from "../lib/pubmed-xml"
import { blockNetwork, type NetworkBlock, type Obj } from "./_dossier"
import { XML_OPTIONS, abstractSections, decodeXml, escapeXml, fixtureBytes, recordedXml, setEntrez, setSection, titleText, utf8 } from "./_literature-010b"

const parse = (bytes: Uint8Array | string, o: Partial<typeof XML_OPTIONS> = {}) =>
  parsePubmedArticleSet(typeof bytes === "string" ? utf8(bytes) : bytes, { ...XML_OPTIONS, ...o }) as unknown as Obj[]
const one = (xml: string | Uint8Array, o: Partial<typeof XML_OPTIONS> = {}): Obj => {
  const out = parse(xml, o)
  assert.equal(out.length, 1)
  return out[0]
}
const refused = (kinds: string[], rule?: RegExp) => (e: unknown) => {
  assert.ok(e instanceof PubmedXmlError, `PubmedXmlError(${kinds.join("|")}), got ${String(e)}`)
  assert.ok(kinds.includes(e.kind), `kind ${kinds.join("|")}, got ${e.kind}: ${e.message}`)
  assert.equal(typeof e.rule, "string")
  assert.ok(e.rule.length > 0, "a rule is named")
  if (rule) assert.match(e.message, rule)
  return true
}

const XML_28724365 = recordedXml("28724365")
const HEAD = XML_28724365.slice(0, XML_28724365.indexOf("<PubmedArticleSet>"))
const DOCTYPE = `<!DOCTYPE PubmedArticleSet PUBLIC "-//NLM//DTD PubMedArticle, 1st January 2025//EN" "https://dtd.nlm.nih.gov/ncbi/pubmed/out/pubmed_250101.dtd">`
const NEGATED =
  "With leflunomide, significant reduction in memory B cells (p\u00a0<\u00a00.01) and pneumococcal antibody levels (p\u00a0<\u00a00.01) occurred without significant changes in B cells (P\u00a0>\u00a00.05), T cells (P\u00a0>\u00a00.05) or tetanus antibody levels (P\u00a0>\u00a00.05)."

let net: NetworkBlock
before(() => void (net = blockNetwork()))
after(() => {
  assert.equal(net.calls(), 0, "the parser never calls fetch")
  net.restore()
})

describe("(1) a structured abstract with a negated finding", () => {
  const article = one(fixtureBytes("pubmed.28724365.xml"))
  const expected = abstractSections(XML_28724365)

  it("PUBMED_XML_DEPTH_MAX is 64", () => assert.equal(PUBMED_XML_DEPTH_MAX, 64))
  it("28724365: the title then 5 sections in order, labels and categories verbatim, texts byte for byte", () => {
    assert.equal(article.pmid, "28724365")
    const passages = article.passages as Obj[]
    assert.deepEqual(
      passages.map((p) => [p.index, p.kind, p.label, p.nlm_category]),
      [
        [0, "title", null, null],
        [1, "abstract", "BACKGROUND", "BACKGROUND"],
        [2, "abstract", "METHODS", "METHODS"],
        [3, "abstract", "RESULTS", "RESULTS"],
        [4, "abstract", "CONCLUSIONS", "CONCLUSIONS"],
        [5, "abstract", "TRIAL REGISTRATION", "BACKGROUND"],
      ]
    )
    assert.equal(passages[0].text, titleText(XML_28724365))
    assert.deepEqual(passages.slice(1).map((p) => p.text), expected.map((s) => s.text))
  })
  it("RESULTS keeps the negated sentence byte for byte (no-break spaces kept, &lt; decoded)", () => {
    const results = (article.passages as Obj[]).find((p) => p.label === "RESULTS")!
    assert.ok(results.text.includes(NEGATED), results.text)
    assert.ok(results.text.includes("without significant changes in B cells"))
  })
  it("identifiers come from PubmedData's own ArticleIdList, not the references", () => {
    const ids = new Set((article.article_ids as Obj[]).map((a) => `${a.id_type}:${a.value}`))
    for (const id of ["pubmed:28724365", "pmc:PMC5518147", "doi:10.1186/s12891-017-1673-3"]) assert.ok(ids.has(id), id)
    assert.ok(!ids.has("pubmed:18512708"), "a reference's PMID is not the record's")
    assert.equal(article.pmid_version, "1")
    assert.ok((article.publication_types as string[]).includes("Randomized Controlled Trial"))
    assert.deepEqual(article.databanks, [], "registration numbers in free text are not parsed")
  })
  it("31885755 (recorded): a label with no NlmCategory gives null; inline <i> keeps a span", () => {
    const a = one(fixtureBytes("pubmed.31885755.xml"))
    const bg = (a.passages as Obj[]).find((p) => p.label === "BACKGROUND")!
    assert.equal(bg.nlm_category, null)
    const title = (a.passages as Obj[])[0]
    assert.equal(title.text, "Effect of Moxibustion on HIF-1\u03b1 and VEGF Levels in Patients with Rheumatoid Arthritis.")
    const at = title.text.indexOf("\u03b1")
    assert.deepEqual(title.markup, [{ tag: "i", start: at, end: at + 1 }])
  })
  it("crafted: `did <i>not</i> reduce` keeps 'not' with an i span; `10<sup>-5</sup>` a sup span; &lt; decodes", () => {
    const xml = setSection(XML_28724365, "RESULTS", "Leflunomide did <i>not</i> reduce B cells (p = 10<sup>-5</sup>; n &lt; 60).")
    const r = (one(xml).passages as Obj[]).find((p) => p.label === "RESULTS")!
    assert.equal(r.text, "Leflunomide did not reduce B cells (p = 10-5; n < 60).")
    const not = r.text.indexOf("not")
    const sup = r.text.indexOf("-5")
    assert.deepEqual(r.markup, [
      { tag: "i", start: not, end: not + 3 },
      { tag: "sup", start: sup, end: sup + 2 },
    ])
  })
  it("crafted: a label with no category gives null; an OtherAbstract gives other_abstract with type and language", () => {
    let xml = XML_28724365.replace('Label="METHODS" NlmCategory="METHODS"', 'Label="METHODS"')
    // OtherAbstract is a child of MedlineCitation, after the Article.
    xml = xml.replace("</MedlineCitation>", `<OtherAbstract Type="Publisher" Language="spa"><AbstractText>Resumen crafted.</AbstractText></OtherAbstract></MedlineCitation>`)
    const passages = one(xml).passages as Obj[]
    assert.equal(passages.find((p) => p.label === "METHODS")!.nlm_category, null)
    const other = passages.find((p) => p.kind === "other_abstract")
    assert.ok(other, "an other_abstract passage")
    assert.deepEqual([other.text, other.other], ["Resumen crafted.", { type: "Publisher", language: "spa" }])
    assert.equal(other.index, passages.length - 1, "document order")
  })
  it("whitespace is kept verbatim: no trim", () => {
    const r = (one(setSection(XML_28724365, "RESULTS", "  two\n\tlines  ")).passages as Obj[]).find((p) => p.label === "RESULTS")!
    assert.equal(r.text, "  two\n\tlines  ")
  })
  it("property: any string of XML characters escaped into an AbstractText parses back to itself", () => {
    const char = fc.oneof(
      fc.constantFrom("\t", "\n", "\r", "&", "<", ">", '"', "'", "]]>", "\u00a0"),
      fc.integer({ min: 0x20, max: 0xd7ff }).map((c) => String.fromCharCode(c)),
      fc.integer({ min: 0xe000, max: 0xfffd }).map((c) => String.fromCharCode(c)),
      fc.integer({ min: 0x10000, max: 0x10ffff }).map((c) => String.fromCodePoint(c))
    )
    fc.assert(
      fc.property(fc.array(char, { minLength: 1, maxLength: 200 }).map((cs) => cs.join("")), (s) => {
        const r = (one(setSection(XML_28724365, "RESULTS", escapeXml(s))).passages as Obj[]).find((p) => p.label === "RESULTS")!
        assert.equal(r.text, s)
      }),
      { numRuns: 300 }
    )
  })
})

describe("(6) oversized or malformed XML: each refused with its rule, never repaired", () => {
  const cases: [string, () => Uint8Array | string, string[], Partial<typeof XML_OPTIONS>?][] = [
    ["over bytesMax", () => fixtureBytes("pubmed.28724365.xml"), ["oversized"], { bytesMax: 1000 }],
    ["truncated", () => XML_28724365.slice(0, Math.floor(XML_28724365.length / 2)), ["malformed"]],
    ["another root", () => XML_28724365.replaceAll("PubmedArticleSet>", "PubmedBookArticleSet>").replace(/<!DOCTYPE[^>]*>/, DOCTYPE.replace("PubmedArticleSet", "PubmedBookArticleSet")), ["structure", "doctype"]],
    ["two articles in one document (articlesMax 1)", () => XML_28724365.replace(/(<PubmedArticle>[\s\S]*<\/PubmedArticle>)/, "$1$1"), ["structure", "over_cap"]],
    ["invalid UTF-8", () => {
      const b = fixtureBytes("pubmed.28724365.xml")
      const i = Buffer.from(b).indexOf("Baseline")
      return Uint8Array.from([...b.slice(0, i), 0xc3, 0x28, ...b.slice(i)])
    }, ["encoding"]],
    ["a byte-order mark", () => Uint8Array.from([0xef, 0xbb, 0xbf, ...fixtureBytes("pubmed.28724365.xml")]), ["encoding"]],
    ["depth 65", () => setSection(XML_28724365, "RESULTS", `${"<i>".repeat(59)}deep${"</i>".repeat(59)}`), ["structure"]],
    ["a processing instruction", () => XML_28724365.replace("<PubmedArticleSet>", `<PubmedArticleSet><?xml-stylesheet href="x.xsl"?>`), ["structure", "malformed"]],
    ["a History date 2014-02-30", () => setEntrez(XML_28724365, "2014", "2", "30"), ["malformed"]],
    ["no DOCTYPE", () => XML_28724365.replace(/<!DOCTYPE[^>]*>/, ""), ["doctype"]],
    ["two DOCTYPEs", () => XML_28724365.replace(/(<!DOCTYPE[^>]*>)/, "$1\n$1"), ["doctype", "malformed"]],
    ["more than passagesMax passages", () => XML_28724365, ["over_cap"], { passagesMax: 3 }],
    ["a passage over passageCharsMax", () => XML_28724365, ["over_cap"], { passageCharsMax: 100 }],
  ]
  for (const [name, doc, kinds, o] of cases) {
    it(`${name}: ${kinds.join(" or ")}`, () => assert.throws(() => parse(doc(), o), refused(kinds)))
  }
  it("depth 64 (the cap) parses, the nested text kept", () => {
    const r = (one(setSection(XML_28724365, "RESULTS", `${"<i>".repeat(58)}deep${"</i>".repeat(58)}`)).passages as Obj[]).find((p) => p.label === "RESULTS")!
    assert.equal(r.text, "deep")
  })
  it("a 2014-02-28 History date parses (the date rule is real days, not a refusal of every edit)", () => {
    assert.equal(one(setEntrez(XML_28724365, "2014", "2", "28")).pmid, "28724365")
  })
  it("(security 8) a valid PubMed DOCTYPE with a PubmedBookArticleSet root: structure (not an empty result)", () => {
    const doc = XML_28724365.replace("<PubmedArticleSet>", "<PubmedBookArticleSet>").replace("</PubmedArticleSet>", "</PubmedBookArticleSet>")
    assert.ok(doc.includes(DOCTYPE), "the DOCTYPE is unchanged")
    assert.throws(() => parse(doc), refused(["structure"]))
  })
  it("(security 8) two MedlineCitation/PMID elements: refused", () => {
    const doc = XML_28724365.replace('<PMID Version="1">28724365</PMID>', '<PMID Version="1">28724365</PMID><PMID Version="1">28724366</PMID>')
    assert.throws(() => parse(doc), refused(["structure", "malformed"]))
  })
  it("(security 8) no MedlineCitation/PMID: refused", () => {
    assert.throws(() => parse(XML_28724365.replace('<PMID Version="1">28724365</PMID>', "")), refused(["structure", "malformed"]))
  })
  it("(security 8) a declared encoding other than UTF-8: refused", () => {
    const doc = XML_28724365.replace('<?xml version="1.0" ?>', '<?xml version="1.0" encoding="ISO-8859-1"?>')
    assert.notEqual(doc, XML_28724365)
    assert.throws(() => parse(doc), refused(["encoding", "malformed"]))
  })
  it("(security 10) XML 1.1 is refused malformed, rule xml_version (its &#1; would change passage text)", () => {
    const doc = setSection(XML_28724365.replace('<?xml version="1.0" ?>', '<?xml version="1.1" ?>'), "RESULTS", "a&#1;b")
    assert.throws(() => parse(doc), (e: unknown) => {
      refused(["malformed"])(e)
      assert.match((e as PubmedXmlError).rule, /xml_version/)
      return true
    })
  })
  it("a declared UTF-8 encoding (any case) parses", () => {
    assert.equal(one(XML_28724365.replace('<?xml version="1.0" ?>', '<?xml version="1.0" encoding="utf-8"?>')).pmid, "28724365")
  })
  it("markupSpansMax: 64 spans in a record parse; 65 are over_cap (spans counted over all its passages)", () => {
    const spans = (n: number) => setSection(XML_28724365, "RESULTS", "<i>a</i>".repeat(n))
    assert.equal((one(spans(64)).passages as Obj[]).reduce((n, p) => n + p.markup.length, 0), 64)
    assert.throws(() => parse(spans(65)), refused(["over_cap"]))
    const split = setSection(XML_28724365, "METHODS", "<b>m</b>".repeat(33)).replace(/(<AbstractText Label="RESULTS"[^>]*>)/, `$1${"<i>r</i>".repeat(32)}`)
    assert.throws(() => parse(split), refused(["over_cap"]), "33 + 32 spans across two passages")
  })
})

// ---------- (7) entity expansion and external entities ----------

const req = createRequire(import.meta.url)
const fsCjs = req("node:fs") as Obj
const READS = ["readFileSync", "readFile", "openSync", "open", "createReadStream", "readSync", "read"]
/** Count every file open or read while `fn` runs (node:fs and node:fs/promises, ESM bindings synced). */
function fileReadsDuring(fn: () => void): number {
  let n = 0
  const real = new Map<string, unknown>()
  const realP = new Map<string, unknown>()
  for (const k of READS) {
    real.set(k, fsCjs[k])
    fsCjs[k] = (...args: unknown[]) => {
      n++
      return (real.get(k) as (...a: unknown[]) => unknown)(...args)
    }
  }
  for (const k of ["readFile", "open"]) {
    realP.set(k, fsCjs.promises[k])
    fsCjs.promises[k] = (...args: unknown[]) => {
      n++
      return (realP.get(k) as (...a: unknown[]) => unknown)(...args)
    }
  }
  syncBuiltinESMExports()
  try {
    fn()
  } finally {
    for (const [k, v] of real) fsCjs[k] = v
    for (const [k, v] of realP) fsCjs.promises[k] = v
    syncBuiltinESMExports()
  }
  return n
}

const withSubset = (subset: string, body = "&lol9;") =>
  setSection(XML_28724365.replace(/<!DOCTYPE[^>]*>/, DOCTYPE.replace(/>$/, ` [${subset}]>`)), "RESULTS", body)

describe("(7, I8) entity expansion and external entities: refused, no expansion, no request, no file read, < 1 s", () => {
  const laughs = [`<!ENTITY lol "lol">`, ...Array.from({ length: 9 }, (_, i) => `<!ENTITY lol${i + 1} "${`&lol${i === 0 ? "" : i};`.repeat(10)}">`)].join("")
  const big = "x".repeat(64 * 1024)
  const docs: [string, string, string[]][] = [
    ["billion laughs", withSubset(laughs), ["doctype", "malformed"]],
    ["quadratic blow-up (one 64 KiB entity referenced 1,000 times)", withSubset(`<!ENTITY a "${big}">`, "&a;".repeat(1000)), ["doctype", "malformed"]],
    ["SYSTEM file:///etc/passwd", withSubset(`<!ENTITY xxe SYSTEM "file:///etc/passwd">`, "&xxe;"), ["doctype", "malformed"]],
    ["SYSTEM http://127.0.0.1/", withSubset(`<!ENTITY xxe SYSTEM "http://127.0.0.1/">`, "&xxe;"), ["doctype", "malformed"]],
    ["a parameter entity", withSubset(`<!ENTITY % pe SYSTEM "http://127.0.0.1/x.dtd"> %pe;`, "text"), ["doctype", "malformed"]],
    ["an internal subset with no reference", withSubset(`<!ENTITY unused "u">`, "text"), ["doctype"]],
    ["another public id", XML_28724365.replace("-//NLM//DTD PubMedArticle, 1st January 2025//EN", "-//W3C//DTD XHTML 1.0 Strict//EN"), ["doctype"]],
    ["another system id host", XML_28724365.replace("https://dtd.nlm.nih.gov/ncbi/pubmed/out/", "https://evil.example/ncbi/pubmed/out/"), ["doctype"]],
    ["an http system id", XML_28724365.replace("https://dtd.nlm.nih.gov/", "http://dtd.nlm.nih.gov/"), ["doctype"]],
    ["a SYSTEM-only DOCTYPE", XML_28724365.replace(/<!DOCTYPE[^>]*>/, `<!DOCTYPE PubmedArticleSet SYSTEM "https://dtd.nlm.nih.gov/ncbi/pubmed/out/pubmed_250101.dtd">`), ["doctype"]],
    ["&nbsp;", setSection(XML_28724365, "RESULTS", "p&nbsp;=&nbsp;0.93"), ["doctype", "malformed"]],
    ["&#0;", setSection(XML_28724365, "RESULTS", "nul &#0; here"), ["malformed", "encoding"]],
  ]
  for (const [name, doc, kinds] of docs) {
    it(name, () => {
      const calls = net.calls()
      const t0 = performance.now()
      const reads = fileReadsDuring(() => assert.throws(() => parse(doc, { bytesMax: 1024 * 1024 }), refused(kinds)))
      assert.ok(performance.now() - t0 < 1000, `within 1 s (${performance.now() - t0} ms)`)
      assert.equal(net.calls(), calls, "0 fetch calls")
      assert.equal(reads, 0, "no file read")
    })
  }
  it("a 1 MiB deeply nested document is refused (structure) within 1 s", () => {
    const doc = setSection(XML_28724365, "RESULTS", `${"<i>".repeat(110_000)}x${"</i>".repeat(110_000)}`)
    assert.ok(utf8(doc).length <= 1024 * 1024, "within the byte cap")
    const t0 = performance.now()
    assert.throws(() => parse(doc), refused(["structure"]))
    assert.ok(performance.now() - t0 < 1000, `${performance.now() - t0} ms`)
  })
  it("a 1 MiB document with 40,000 attributes on one element is refused or parsed within 1 s", () => {
    const attrs = Array.from({ length: 40_000 }, (_, i) => ` a${i}="v"`).join("")
    const doc = XML_28724365.replace('<AbstractText Label="RESULTS"', `<AbstractText${attrs} Label="RESULTS"`)
    assert.ok(utf8(doc).length <= 1024 * 1024, "within the byte cap")
    const t0 = performance.now()
    try {
      const r = (one(doc).passages as Obj[]).find((p) => p.label === "RESULTS")!
      assert.equal(r.text, abstractSections(XML_28724365)[2].text)
    } catch (e) {
      assert.ok(e instanceof PubmedXmlError, `refused with PubmedXmlError, got ${String(e)}`)
    }
    assert.ok(performance.now() - t0 < 1000, `${performance.now() - t0} ms`)
  })
  it("the recorded DOCTYPE (PUBLIC id and https system id under dtd.nlm.nih.gov, no subset) is accepted with no file read", () => {
    assert.notEqual(HEAD.indexOf(DOCTYPE), -1, "the recorded DOCTYPE")
    assert.equal(fileReadsDuring(() => void one(XML_28724365)), 0)
    assert.equal(decodeXml("&amp;lt;"), "&lt;", "our own decoder decodes once")
  })
})
