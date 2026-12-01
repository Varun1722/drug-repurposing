import { Fragment, type ReactNode } from "react";

/**
 * Minimal markdown renderer for assistant answers — just what the mock replies
 * (and the captured live ones) use: ## / ### headings, `---`, paragraphs,
 * `- ` lists with one nested level, pipe tables, **bold**, *italic*, `code`; `# `
 * is the document title (Open document drawer). Class
 * strings are the source's (docs/chat/authed/CONVERSATION-RECON.md §
 * Reasoning-mode recon → Rich markdown). Safe on partial text, so it can render
 * every tick while a reply streams.
 */

type Item = { text: string; children: Item[] };
type Block =
  | { t: "h1" | "h2" | "h3" | "p"; text: string }
  | { t: "hr" }
  | { t: "ul"; items: Item[] }
  | { t: "table"; head: string[]; rows: string[][] };

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

const isSeparator = (line: string | undefined) => !!line && /^\|?[\s:|-]+\|[\s:|-]*$/.test(line);

function parse(src: string, streaming: boolean): Block[] {
  const lines = src.split("\n");
  // A half-typed structural line would flash as a paragraph; hold it back.
  if (streaming && /^(\||-{1,2}$|#{1,3}$|\s*-$)/.test(lines[lines.length - 1] ?? "")) lines.pop();
  // Likewise a table whose separator row hasn't arrived yet (only its header).
  if (
    streaming &&
    lines.length &&
    lines[lines.length - 1].trim().startsWith("|") &&
    !isSeparator(lines[lines.length - 1])
  ) {
    const prev = lines[lines.length - 2];
    if (!prev || !prev.trim().startsWith("|")) lines.pop();
  }

  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (/^# /.test(line)) {
      blocks.push({ t: "h1", text: line.slice(2) });
      i++;
    } else if (/^### /.test(line)) {
      blocks.push({ t: "h3", text: line.slice(4) });
      i++;
    } else if (/^## /.test(line)) {
      blocks.push({ t: "h2", text: line.slice(3) });
      i++;
    } else if (/^---+\s*$/.test(line)) {
      blocks.push({ t: "hr" });
      i++;
    } else if (line.trim().startsWith("|") && isSeparator(lines[i + 1])) {
      const head = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ t: "table", head, rows });
    } else if (/^\s*- /.test(line)) {
      const items: Item[] = [];
      while (i < lines.length && /^\s*- /.test(lines[i])) {
        const nested = /^\s{2,}- /.test(lines[i]);
        const item: Item = { text: lines[i].replace(/^\s*- /, ""), children: [] };
        if (nested && items.length) items[items.length - 1].children.push(item);
        else items.push(item);
        i++;
      }
      blocks.push({ t: "ul", items });
    } else {
      // The first line is always taken: a `|` line without a separator row yet
      // (a table still streaming in) matches no block above and must not stall.
      const para: string[] = [line];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,3} |---+\s*$|\s*- |\|)/.test(lines[i])
      ) {
        para.push(lines[i]);
        i++;
      }
      blocks.push({ t: "p", text: para.join(" ") });
    }
  }
  return blocks;
}

/** **bold**, *italic* and `code`; an unclosed ** (mid-stream) bolds to the end. */
function inline(text: string): ReactNode {
  return text.split(/(`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 1) {
      return (
        <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return (
      <Fragment key={i}>
        {part.split("**").map((seg, j) => {
          const body = seg.split(/(\*[^*\s][^*]*\*)/g).map((piece, k) =>
            /^\*[^*]+\*$/.test(piece) ? <em key={k}>{piece.slice(1, -1)}</em> : <Fragment key={k}>{piece}</Fragment>,
          );
          return j % 2 === 1 ? <strong key={j}>{body}</strong> : <Fragment key={j}>{body}</Fragment>;
        })}
      </Fragment>
    );
  });
}

function List({ items }: { items: Item[] }) {
  return (
    <ul className="mb-3 list-disc space-y-1 pl-5">
      {items.map((item, i) => (
        <li key={i} className="py-1 [&>p]:inline">
          {inline(item.text)}
          {item.children.length > 0 && <List items={item.children} />}
        </li>
      ))}
    </ul>
  );
}

export function Markdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return (
    <article className="research-content">
      <div className="max-w-none font-serif text-base text-foreground/90 leading-relaxed">
        <div className="max-w-none break-words">
          <div className="space-y-4 whitespace-normal [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
            {parse(text, streaming).map((b, i) => {
              switch (b.t) {
                case "h1":
                  return (
                    <h1 key={i} className="mt-6 mb-3 font-semibold text-xl first:mt-0">
                      {inline(b.text)}
                    </h1>
                  );
                case "h2":
                  return (
                    <h2 key={i} className="mt-5 mb-2 font-semibold text-lg first:mt-0">
                      {inline(b.text)}
                    </h2>
                  );
                case "h3":
                  return (
                    <h3 key={i} className="mt-4 mb-2 font-semibold text-base first:mt-0">
                      {inline(b.text)}
                    </h3>
                  );
                case "hr":
                  return <hr key={i} className="my-6 border-border" />;
                case "ul":
                  return <List key={i} items={b.items} />;
                case "table":
                  return (
                    <div key={i} className="my-4 overflow-x-auto">
                      <table className="w-full border-collapse text-left">
                        <thead className="border-border/60 border-b">
                          <tr>
                            {b.head.map((h, c) => (
                              <th
                                key={c}
                                className="px-3 py-2 text-left align-top font-medium text-muted-foreground text-xs"
                              >
                                {inline(h)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {b.rows.map((row, r) => (
                            <tr key={r} className="border-border/40 border-b last:border-0">
                              {row.map((cell, c) => (
                                <td
                                  key={c}
                                  className="px-3 py-2 align-top text-[13px] text-foreground"
                                >
                                  {inline(cell)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                default:
                  return (
                    <p key={i} className="mb-4">
                      {inline(b.text)}
                    </p>
                  );
              }
            })}
          </div>
        </div>
      </div>
    </article>
  );
}

/** Title of a markdown document: its first `# ` heading, else its first non-empty line (markers stripped). */
export function documentTitle(text: string): string {
  const line = text.split("\n").find((l) => l.trim()) ?? "";
  return line.replace(/^#{1,3}\s+/, "").replace(/\*\*|`/g, "").trim();
}
