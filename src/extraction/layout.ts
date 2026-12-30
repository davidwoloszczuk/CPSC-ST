export type LayoutCell = { readonly x: number; readonly text: string };
export type LayoutLine = {
  readonly page: number;
  readonly y: number;
  readonly cells: readonly LayoutCell[];
  readonly text: string;
};
export type LayoutPage = {
  readonly page: number;
  readonly lines: readonly LayoutLine[];
  readonly text: string;
};
export type PositionedText = { readonly x: number; readonly y: number; readonly text: string };

const LINE_TOLERANCE = 2;

export function normalizeSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function buildLayoutPage(page: number, items: readonly PositionedText[]): LayoutPage {
  const sorted = items
    .filter((i) => i.text.trim() !== "")
    .slice()
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const groups: PositionedText[][] = [];
  for (const item of sorted) {
    const current = groups[groups.length - 1];
    const anchor = current?.[0];
    if (current && anchor && Math.abs(anchor.y - item.y) <= LINE_TOLERANCE) current.push(item);
    else groups.push([item]);
  }
  const lines = groups.map((group): LayoutLine => {
    const cells = group
      .slice()
      .sort((a, b) => a.x - b.x)
      .map((g) => ({ x: Math.round(g.x), text: normalizeSpaces(g.text) }));
    return {
      page,
      y: Math.round(group[0]?.y ?? 0),
      cells,
      text: cells.map((c) => c.text).join(" "),
    };
  });
  return { page, lines, text: lines.map((l) => l.text).join("\n") };
}

export type TableRow = {
  readonly line: LayoutLine;
  readonly values: Readonly<Record<string, string>>;
};
export type Table = {
  readonly header: LayoutLine;
  readonly columns: readonly LayoutCell[];
  readonly rows: readonly TableRow[];
  readonly heading: LayoutLine | null;
};

const COLUMN_SLACK = 4;

function columnFor(columns: readonly LayoutCell[], x: number): LayoutCell | undefined {
  let match: LayoutCell | undefined;
  for (const col of columns) if (col.x <= x + COLUMN_SLACK) match = col;
  return match;
}

export function isSectionHeading(line: LayoutLine): boolean {
  return line.cells.length === 1 && /^\d+\.\s+\S/.test(line.text);
}

export function readTable(page: LayoutPage, headerIndex: number): Table | null {
  const header = page.lines[headerIndex];
  if (!header) return null;
  const firstX = header.cells[0]?.x ?? 0;
  const rows: TableRow[] = [];
  for (let i = headerIndex + 1; i < page.lines.length; i++) {
    const line = page.lines[i];
    if (!line) break;
    const lead = line.cells[0];
    if (!lead || Math.abs(lead.x - firstX) > COLUMN_SLACK || line.cells.length < 2) break;
    const values: Record<string, string> = {};
    for (const cell of line.cells) {
      const col = columnFor(header.cells, cell.x);
      if (!col) continue;
      values[col.text] = values[col.text] ? `${values[col.text]} ${cell.text}` : cell.text;
    }
    rows.push({ line, values });
  }
  let heading: LayoutLine | null = null;
  for (let i = headerIndex - 1; i >= 0; i--) {
    const candidate = page.lines[i];
    if (candidate && isSectionHeading(candidate)) {
      heading = candidate;
      break;
    }
  }
  return { header, columns: header.cells, rows, heading };
}

export function findTables(
  pages: readonly LayoutPage[],
  isHeader: (line: LayoutLine) => boolean,
): Table[] {
  const tables: Table[] = [];
  for (const page of pages) {
    page.lines.forEach((line, index) => {
      if (!isHeader(line)) return;
      const table = readTable(page, index);
      if (table) tables.push(table);
    });
  }
  return tables;
}

export function headerStartsWith(...labels: string[]) {
  return (line: LayoutLine): boolean => labels.every((label, i) => line.cells[i]?.text === label);
}

export function headerIncludes(...labels: string[]) {
  return (line: LayoutLine): boolean =>
    labels.every((label) => line.cells.some((c) => c.text === label));
}
