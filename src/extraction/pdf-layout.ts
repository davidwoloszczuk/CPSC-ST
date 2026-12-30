import { getDocumentProxy } from "unpdf";
import { type LayoutPage, type PositionedText, buildLayoutPage } from "./layout";

type TextItemLike = { str?: unknown; transform?: unknown };

function toPositioned(item: TextItemLike): PositionedText | null {
  if (typeof item.str !== "string" || !Array.isArray(item.transform)) return null;
  const x = Number(item.transform[4]);
  const y = Number(item.transform[5]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y, text: item.str };
}

export async function loadPdfLayout(bytes: Uint8Array): Promise<LayoutPage[]> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const pages: LayoutPage[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as TextItemLike[])
      .map(toPositioned)
      .filter((i): i is PositionedText => i !== null);
    pages.push(buildLayoutPage(p, items));
  }
  return pages;
}
