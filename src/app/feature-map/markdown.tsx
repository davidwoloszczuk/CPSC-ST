import type { ReactNode } from "react";

type Block =
  | { id: string; kind: "heading"; level: 1 | 2 | 3; text: string }
  | { id: string; kind: "paragraph"; text: string }
  | { id: string; kind: "list"; ordered: boolean; items: string[] }
  | { id: string; kind: "table"; header: string[]; rows: string[][] };

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.split(/\r?\n/);
  const blocks: Block[] = [];
  let i = 0;
  const nextId = () => `b${blocks.length}`;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({
        id: nextId(),
        kind: "heading",
        level: (heading[1]?.length ?? 1) as 1 | 2 | 3,
        text: heading[2] ?? "",
      });
      i++;
    } else if (line.trim().startsWith("|")) {
      const table: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|"))
        table.push(lines[i++] ?? "");
      const body = table.slice(1).filter((l) => !/^\|?\s*:?-{3,}/.test(l.trim()));
      blocks.push({
        id: nextId(),
        kind: "table",
        header: cells(table[0] ?? ""),
        rows: body.map(cells),
      });
    } else if (/^(\d+\.|-)\s+/.test(line)) {
      const ordered = /^\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && /^(\d+\.|-)\s+/.test(lines[i] ?? "")) {
        items.push((lines[i++] ?? "").replace(/^(\d+\.|-)\s+/, ""));
      }
      blocks.push({ id: nextId(), kind: "list", ordered, items });
    } else if (line.trim() === "") {
      i++;
    } else {
      const para: string[] = [];
      while (
        i < lines.length &&
        (lines[i] ?? "").trim() !== "" &&
        !/^(#|\||\d+\.\s|-\s)/.test(lines[i] ?? "")
      ) {
        para.push(lines[i++] ?? "");
      }
      blocks.push({ id: nextId(), kind: "paragraph", text: para.join(" ") });
    }
  }
  return blocks;
}

function inline(text: string): ReactNode[] {
  return text
    .split(/(`[^`]+`|\*\*[^*]+\*\*)/)
    .filter((part) => part !== "")
    .map((part, n) => {
      const key = `${n}:${part}`;
      if (part.startsWith("`")) return <code key={key}>{part.slice(1, -1)}</code>;
      if (part.startsWith("**")) return <strong key={key}>{part.slice(2, -2)}</strong>;
      return <span key={key}>{part}</span>;
    });
}

export function Markdown({ source }: { source: string }) {
  return (
    <>
      {parseMarkdown(source).map((block) => {
        if (block.kind === "heading") {
          const Tag = (["h1", "h2", "h3"] as const)[block.level - 1] ?? "h3";
          return <Tag key={block.id}>{inline(block.text)}</Tag>;
        }
        if (block.kind === "paragraph") return <p key={block.id}>{inline(block.text)}</p>;
        if (block.kind === "list") {
          const items = block.items.map((item) => (
            <li key={`${block.id}:${item}`}>{inline(item)}</li>
          ));
          return block.ordered ? <ol key={block.id}>{items}</ol> : <ul key={block.id}>{items}</ul>;
        }
        return (
          <div key={block.id} className="overflow-x-auto min-w-0">
            <table>
              <thead>
                <tr>
                  {block.header.map((h) => (
                    <th key={`${block.id}:h:${h}`}>{inline(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row) => (
                  <tr key={`${block.id}:${row.join("|")}`}>
                    {row.map((cell, c) => (
                      <td key={`${block.id}:${row[0]}:${c}:${cell}`}>{inline(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}
