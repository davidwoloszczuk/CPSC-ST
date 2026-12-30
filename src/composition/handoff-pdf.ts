import { type BrokerHandoffSheet, isLatinOnly } from "@/domain";
import { PDFDocument, type PDFFont, StandardFonts, rgb } from "pdf-lib";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 48;

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width || line === "") line = candidate;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function handoffJson(sheet: BrokerHandoffSheet): string {
  return `${JSON.stringify(sheet, null, 2)}\n`;
}

export async function renderHandoffPdf(sheet: BrokerHandoffSheet): Promise<Uint8Array> {
  const values = [
    sheet.pg14CertifierId,
    sheet.pg02PriProductId,
    sheet.pg02PrivVersionId,
    sheet.sku,
  ];
  if (!values.every(isLatinOnly)) {
    throw new Error("Handoff values must be Latin-only text before rendering.");
  }
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Broker Handoff Sheet ${sheet.sku}`);
  pdf.setCreationDate(new Date(`${sheet.createdOn}T00:00:00Z`));
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const width = PAGE_WIDTH - MARGIN * 2;
  let y = PAGE_HEIGHT - MARGIN;

  const draw = (text: string, font: PDFFont, size: number, gap = 6) => {
    for (const line of wrap(text, font, size, width)) {
      page.drawText(line, { x: MARGIN, y, size, font, color: rgb(0.1, 0.1, 0.1) });
      y -= size + 3;
    }
    y -= gap;
  };

  draw("Broker Handoff Sheet (read-only reference)", bold, 16, 4);
  draw(
    "CPSC eFiling Reference PGA IDs for the importer's licensed customs broker.",
    regular,
    10,
    14,
  );

  const rows: [string, string][] = [
    ["PG14 Certifier ID", sheet.pg14CertifierId],
    ["PG02 PRI Product ID", sheet.pg02PriProductId],
    ["PG02 PRIV Version ID", sheet.pg02PrivVersionId],
    ["SKU", sheet.sku],
    ["Certificate type", sheet.certificateType],
    ["FTZ flag", sheet.ftzFlag],
    ["Created on", sheet.createdOn],
  ];
  for (const [label, value] of rows) {
    page.drawText(label, { x: MARGIN, y, size: 10, font: bold });
    page.drawText(value, { x: MARGIN + 150, y, size: 10, font: mono });
    y -= 18;
  }
  y -= 10;
  draw("Notices", bold, 12, 2);
  for (const notice of sheet.notices) draw(`- ${notice}`, regular, 9, 4);
  return pdf.save();
}
