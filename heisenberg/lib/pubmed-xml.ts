// PubMed XML (efetch retmode=xml) under the 010b parser rules (docs/rolling-wave/heisenberg/slices/
// 010-evidence-and-counter-evidence-dossier.md, 010b, Parser D1). Pure, and the only module that parses XML.
//
// saxes 6.0.0 is a strict XML 1.0 parser that never reads a DTD: it expands only the five predefined entities and
// numeric character references and refuses any other entity reference, so no external entity and no entity
// expansion can happen. Our rules on top are refusals with their rule, never repairs: a byte cap before decoding,
// strict UTF-8 with no byte-order mark, exactly one NLM PubMedArticle DOCTYPE with no internal subset, no
// processing instruction, root PubmedArticleSet, an article cap and a depth cap. A passage is the verbatim
// concatenation of its element's character data; inline elements become markup spans.

import { SaxesParser, type SaxesTagPlain } from "saxes"
import { z } from "zod/v4"
import { assert } from "./assert"

/** Element depth (the root is 1). */
export const PUBMED_XML_DEPTH_MAX = 64

export type PubmedXmlErrorKind = "oversized" | "encoding" | "doctype" | "malformed" | "structure" | "over_cap"

/** A refused document. `rule` names the rule; it never quotes document text. */
export class PubmedXmlError extends Error {
  name = "PubmedXmlError"
  readonly kind: PubmedXmlErrorKind
  readonly rule: string
  constructor(kind: PubmedXmlErrorKind, rule: string) {
    super(`${kind}: ${rule}`)
    this.kind = kind
    this.rule = rule
  }
}

/** An inline element inside a passage, as UTF-16 offsets into the passage text. */
export interface PubmedMarkup {
  tag: string
  start: number
  end: number
}

export interface PubmedPassage {
  /** 0-based, document order: the title first. */
  index: number
  kind: "title" | "abstract" | "other_abstract"
  /** The element's path, 1-based among same-name siblings: /PubmedArticleSet/PubmedArticle[1]/MedlineCitation[1]/... */
  path: string
  label: string | null
  nlm_category: string | null
  other: { type: string | null; language: string | null } | null
  text: string
  /** In order of the inline elements' start tags (an outer element before the inner one). */
  markup: PubmedMarkup[]
}

/** One PubmedArticle: the fields the 010b trace keeps verbatim, plus the review route's authors and year. */
export interface PubmedArticle {
  pmid: string
  pmid_version: string | null
  medline_status: string | null
  publication_status: string | null
  publication_types: string[]
  /** PubmedData/ArticleIdList only (not the reference list's). */
  article_ids: { id_type: string; value: string }[]
  comments_corrections: { ref_type: string; pmid: string | null; ref_source: string | null }[]
  databanks: { name: string; accession_numbers: string[] }[]
  /** History PubMedPubDate, verbatim; each a real calendar date (checked). */
  history: { pub_status: string; year: string; month: string; day: string }[]
  /** The Abstract's CopyrightInformation. */
  copyright: string | null
  authors: { last_name: string | null; fore_name: string | null }[]
  /** Journal issue PubDate. */
  pub_date: { year: string | null; medline_date: string | null }
  passages: PubmedPassage[]
}

export interface PubmedParseOptions {
  bytesMax: number
  articlesMax: number
  passagesMax: number
  /** UTF-16 code units of one passage. */
  passageCharsMax: number
  /** Markup spans over all of one article's passages. */
  markupSpansMax: number
}

const BOM = [0xef, 0xbb, 0xbf]
// The doctype text saxes hands over (after "<!DOCTYPE"): an NLM PubMedArticle public id and a system id under the
// NLM PubMed DTD directory, nothing else (an internal subset would add "[...]").
const DOCTYPE =
  /^\s+PubmedArticleSet\s+PUBLIC\s+"-\/\/NLM\/\/DTD PubMedArticle, [^"/]+\/\/EN"\s+"https:\/\/dtd\.nlm\.nih\.gov\/ncbi\/pubmed\/out\/[^"\s]+"\s*$/
const isCalendarDate = (year: string, month: string, day: string) =>
  /^\d{4}$/.test(year) &&
  /^\d{1,2}$/.test(month) &&
  /^\d{1,2}$/.test(day) &&
  z.iso.date().safeParse(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`).success

interface Frame {
  name: string
  /** 1-based among same-name siblings. */
  position: number
  children: Map<string, number>
  /** Element names below PubmedArticle joined by "/", or null outside an article or below the depth read. */
  rel: string | null
}

/** Character data being collected for one element: its text and the spans of the inline elements inside it. */
interface Capture {
  depth: number
  text: string
  markup: PubmedMarkup[]
  /** Indexes into markup of the spans still open, innermost last. */
  open: number[]
  done: (text: string, markup: PubmedMarkup[]) => void
}

/** Depth of the deepest element read below PubmedArticle (…/DataBank/AccessionNumberList/AccessionNumber). */
const REL_DEPTH_MAX = 8

function emptyArticle(): PubmedArticle {
  return {
    pmid: "",
    pmid_version: null,
    medline_status: null,
    publication_status: null,
    publication_types: [],
    article_ids: [],
    comments_corrections: [],
    databanks: [],
    history: [],
    copyright: null,
    authors: [],
    pub_date: { year: null, medline_date: null },
    passages: [],
  }
}

/** The bytes as text: within the cap, strict UTF-8, no byte-order mark. */
function decode(bytes: Uint8Array, bytesMax: number): string {
  if (bytes.byteLength > bytesMax) throw new PubmedXmlError("oversized", `${bytes.byteLength} bytes > ${bytesMax}`)
  if (BOM.every((b, i) => bytes[i] === b)) throw new PubmedXmlError("encoding", "a byte-order mark")
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    throw new PubmedXmlError("encoding", "not UTF-8")
  }
}

/**
 * The document's PubmedArticle elements, in order. Throws PubmedXmlError: `oversized` past bytesMax; `encoding` for
 * a byte-order mark, invalid UTF-8 or a declared encoding other than UTF-8; `doctype` unless exactly one DOCTYPE with
 * the NLM PubMedArticle public id and a system id under https://dtd.nlm.nih.gov/ncbi/pubmed/out/, no internal subset,
 * comes before the root; `structure` for a processing instruction, another root, more than articlesMax articles or
 * depth past PUBMED_XML_DEPTH_MAX; `over_cap` for more than passagesMax passages in an article or a passage over
 * passageCharsMax; `malformed` for anything saxes refuses (an undefined entity, truncation), a missing PMID or
 * required attribute, or a History date that is not a calendar date. Other root children (PubmedBookArticle,
 * DeleteCitation) are not articles and are not returned.
 */
export function parsePubmedArticleSet(bytes: Uint8Array, options: PubmedParseOptions): PubmedArticle[] {
  for (const [name, value] of Object.entries(options)) assert(Number.isSafeInteger(value) && value > 0, `parsePubmedArticleSet: ${name} is not a positive integer`)
  const text = decode(bytes, options.bytesMax)
  const reader = new ArticleReader(options)
  // No error handler: saxes throws on its first error, so nothing is parsed past a refusal.
  const parser = new SaxesParser({ xmlns: false })
  parser.on("xmldecl", (decl) => {
    // XML 1.0 only: 1.1 admits control-character references and normalises other line ends, changing passage text.
    if (decl.version !== "1.0") throw new PubmedXmlError("malformed", "xml_version")
    if (decl.encoding !== undefined && !/^utf-8$/i.test(decl.encoding)) throw new PubmedXmlError("encoding", "a declared encoding other than UTF-8")
  })
  parser.on("doctype", (doctype) => reader.doctype(doctype))
  parser.on("processinginstruction", () => {
    throw new PubmedXmlError("structure", "a processing instruction")
  })
  parser.on("opentag", (tag) => reader.open(tag))
  parser.on("closetag", (tag) => reader.close(tag))
  parser.on("text", (t) => reader.text(t))
  parser.on("cdata", (t) => reader.text(t))
  try {
    parser.write(text).close()
  } catch (error) {
    if (error instanceof PubmedXmlError) throw error
    // saxes reports a well-formedness error as a plain Error ("<line>:<column>: <rule>"); anything else is a bug.
    if (error instanceof Error && Object.getPrototypeOf(error) === Error.prototype) throw new PubmedXmlError("malformed", error.message)
    throw error
  }
  if (!reader.sawDoctype) throw new PubmedXmlError("doctype", "no DOCTYPE")
  return reader.articles
}

/** The SAX handlers' state: the element stack, the article being read, and the element whose text is collected. */
class ArticleReader {
  readonly articles: PubmedArticle[] = []
  sawDoctype = false
  private readonly frames: Frame[] = []
  private article: PubmedArticle | null = null
  private capture: Capture | null = null
  private other: PubmedPassage["other"] = null
  private bank: PubmedArticle["databanks"][number] | null = null
  private link: PubmedArticle["comments_corrections"][number] | null = null
  private author: PubmedArticle["authors"][number] | null = null
  private date: { pub_status: string; year: string | null; month: string | null; day: string | null } | null = null

  constructor(private readonly options: PubmedParseOptions) {}

  doctype(doctype: string): void {
    if (this.sawDoctype) throw new PubmedXmlError("doctype", "more than one DOCTYPE")
    if (doctype.includes("[")) throw new PubmedXmlError("doctype", "an internal subset")
    if (!DOCTYPE.test(doctype)) throw new PubmedXmlError("doctype", "not the NLM PubMedArticle public and system id")
    this.sawDoctype = true
  }

  text(t: string): void {
    if (this.capture !== null) this.capture.text += t
  }

  open(tag: SaxesTagPlain): void {
    const parent = this.frames.at(-1)
    const depth = this.frames.length + 1
    if (depth > PUBMED_XML_DEPTH_MAX) throw new PubmedXmlError("structure", `element depth over ${PUBMED_XML_DEPTH_MAX}`)
    const position = (parent?.children.get(tag.name) ?? 0) + 1
    parent?.children.set(tag.name, position)
    let rel: string | null = null
    if (parent === undefined) {
      if (!this.sawDoctype) throw new PubmedXmlError("doctype", "no DOCTYPE before the root")
      if (tag.name !== "PubmedArticleSet") throw new PubmedXmlError("structure", "the root is not PubmedArticleSet")
    } else if (depth === 2 && tag.name === "PubmedArticle") {
      if (this.articles.length >= this.options.articlesMax) throw new PubmedXmlError("structure", `more than ${this.options.articlesMax} PubmedArticle elements`)
      this.article = emptyArticle()
      rel = ""
    } else if (parent.rel !== null && depth <= 2 + REL_DEPTH_MAX) {
      rel = parent.rel === "" ? tag.name : `${parent.rel}/${tag.name}`
    }
    this.frames.push({ name: tag.name, position, children: new Map(), rel })
    const capture = this.capture
    if (capture !== null) {
      capture.open.push(capture.markup.length)
      capture.markup.push({ tag: tag.name, start: capture.text.length, end: capture.text.length })
    } else if (rel !== null && rel !== "" && this.article !== null) {
      this.read(rel, tag, this.article)
    }
  }

  close(tag: SaxesTagPlain): void {
    const depth = this.frames.length
    const frame = this.frames.pop()
    assert(frame?.name === tag.name, "parsePubmedArticleSet: closing tag differs from the open element")
    const capture = this.capture
    if (capture !== null && depth > capture.depth) {
      const span = capture.open.pop()
      assert(span !== undefined, "parsePubmedArticleSet: an inline element closed with no open span")
      capture.markup[span].end = capture.text.length
      return
    }
    if (capture !== null) {
      assert(capture.open.length === 0, "parsePubmedArticleSet: a captured element closed with open spans")
      this.capture = null
      capture.done(capture.text, capture.markup)
    }
    this.closed(frame.rel)
  }

  /** Collect the character data of the element just opened, at the current depth. */
  private collect(done: Capture["done"]): void {
    this.capture = { depth: this.frames.length, text: "", markup: [], open: [], done }
  }

  /** The element's path, 1-based among same-name siblings below the root. */
  private path(): string {
    return this.frames.map((f, i) => (i === 0 ? `/${f.name}` : `/${f.name}[${f.position}]`)).join("")
  }

  private passage(article: PubmedArticle, tag: SaxesTagPlain, kind: PubmedPassage["kind"]): void {
    const { passagesMax, passageCharsMax, markupSpansMax } = this.options
    if (article.passages.length >= passagesMax) throw new PubmedXmlError("over_cap", `more than ${passagesMax} passages in a record`)
    const base = {
      index: article.passages.length,
      kind,
      path: this.path(),
      label: kind === "title" ? null : attribute(tag, "Label"),
      nlm_category: kind === "title" ? null : attribute(tag, "NlmCategory"),
      other: kind === "other_abstract" ? this.other : null,
    }
    this.collect((text, markup) => {
      if (text.length > passageCharsMax) throw new PubmedXmlError("over_cap", `a passage over ${passageCharsMax} characters`)
      const spans = article.passages.reduce((n, p) => n + p.markup.length, markup.length)
      if (spans > markupSpansMax) throw new PubmedXmlError("over_cap", `more than ${markupSpansMax} markup spans in a record`)
      article.passages.push({ ...base, text, markup })
    })
  }

  /** An element of the article opened (outside any collected element): what to collect from it. */
  private read(rel: string, tag: SaxesTagPlain, a: PubmedArticle): void {
    switch (rel) {
      case "MedlineCitation":
        a.medline_status = attribute(tag, "Status")
        return
      case "MedlineCitation/PMID":
        if (a.pmid !== "") throw new PubmedXmlError("malformed", "more than one MedlineCitation/PMID")
        a.pmid_version = attribute(tag, "Version")
        return this.collect((t) => (a.pmid = t))
      case "MedlineCitation/Article/ArticleTitle":
        return this.passage(a, tag, "title")
      case "MedlineCitation/Article/Abstract/AbstractText":
        return this.passage(a, tag, "abstract")
      case "MedlineCitation/OtherAbstract":
        this.other = { type: attribute(tag, "Type"), language: attribute(tag, "Language") }
        return
      case "MedlineCitation/OtherAbstract/AbstractText":
        return this.passage(a, tag, "other_abstract")
      case "MedlineCitation/Article/Abstract/CopyrightInformation":
        return this.collect((t) => (a.copyright = t))
      case "MedlineCitation/Article/PublicationTypeList/PublicationType":
        return this.collect((t) => a.publication_types.push(t))
      case "MedlineCitation/Article/DataBankList/DataBank":
        this.bank = { name: "", accession_numbers: [] }
        return
      case "MedlineCitation/Article/DataBankList/DataBank/DataBankName":
        return this.collect((t) => this.bank !== null && (this.bank.name = t))
      case "MedlineCitation/Article/DataBankList/DataBank/AccessionNumberList/AccessionNumber":
        return this.collect((t) => this.bank?.accession_numbers.push(t))
      case "MedlineCitation/CommentsCorrectionsList/CommentsCorrections":
        this.link = { ref_type: required(tag, "RefType"), pmid: null, ref_source: null }
        return
      case "MedlineCitation/CommentsCorrectionsList/CommentsCorrections/RefSource":
        return this.collect((t) => this.link !== null && (this.link.ref_source = t))
      case "MedlineCitation/CommentsCorrectionsList/CommentsCorrections/PMID":
        return this.collect((t) => this.link !== null && (this.link.pmid = t))
      case "MedlineCitation/Article/AuthorList/Author":
        this.author = { last_name: null, fore_name: null }
        return
      case "MedlineCitation/Article/AuthorList/Author/LastName":
        return this.collect((t) => this.author !== null && (this.author.last_name = t))
      case "MedlineCitation/Article/AuthorList/Author/ForeName":
        return this.collect((t) => this.author !== null && (this.author.fore_name = t))
      case "MedlineCitation/Article/Journal/JournalIssue/PubDate/Year":
        return this.collect((t) => (a.pub_date.year = t))
      case "MedlineCitation/Article/Journal/JournalIssue/PubDate/MedlineDate":
        return this.collect((t) => (a.pub_date.medline_date = t))
      case "PubmedData/History/PubMedPubDate":
        this.date = { pub_status: required(tag, "PubStatus"), year: null, month: null, day: null }
        return
      case "PubmedData/History/PubMedPubDate/Year":
        return this.collect((t) => this.date !== null && (this.date.year = t))
      case "PubmedData/History/PubMedPubDate/Month":
        return this.collect((t) => this.date !== null && (this.date.month = t))
      case "PubmedData/History/PubMedPubDate/Day":
        return this.collect((t) => this.date !== null && (this.date.day = t))
      case "PubmedData/PublicationStatus":
        return this.collect((t) => (a.publication_status = t))
      case "PubmedData/ArticleIdList/ArticleId": {
        const idType = required(tag, "IdType")
        return this.collect((t) => a.article_ids.push({ id_type: idType, value: t }))
      }
    }
  }

  /** An element of the article closed: finish the container it was. */
  private closed(rel: string | null): void {
    const a = this.article
    if (rel === null || a === null) return
    switch (rel) {
      case "":
        if (a.pmid === "") throw new PubmedXmlError("malformed", "a PubmedArticle without MedlineCitation/PMID")
        this.articles.push(a)
        this.article = null
        return
      case "MedlineCitation/OtherAbstract":
        this.other = null
        return
      case "MedlineCitation/Article/DataBankList/DataBank":
        if (this.bank !== null) a.databanks.push(this.bank)
        this.bank = null
        return
      case "MedlineCitation/CommentsCorrectionsList/CommentsCorrections":
        if (this.link !== null) a.comments_corrections.push(this.link)
        this.link = null
        return
      case "MedlineCitation/Article/AuthorList/Author":
        if (this.author !== null) a.authors.push(this.author)
        this.author = null
        return
      case "PubmedData/History/PubMedPubDate": {
        const d = this.date
        this.date = null
        if (d === null) return
        const { pub_status, year, month, day } = d
        if (year === null || month === null || day === null || !isCalendarDate(year, month, day)) {
          throw new PubmedXmlError("malformed", `History PubMedPubDate ${JSON.stringify(pub_status.slice(0, 40))}: not a calendar date`)
        }
        a.history.push({ pub_status, year, month, day })
        return
      }
    }
  }
}

function attribute(tag: SaxesTagPlain, name: string): string | null {
  return Object.hasOwn(tag.attributes, name) ? tag.attributes[name] : null
}

function required(tag: SaxesTagPlain, name: string): string {
  const value = attribute(tag, name)
  if (value === null) throw new PubmedXmlError("malformed", `${tag.name} without ${name}`)
  return value
}
