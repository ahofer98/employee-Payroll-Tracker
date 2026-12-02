import type { StubModel } from "./calc";
import { money } from "./money";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const LEFT = 54;
const RIGHT = 558;
const TOP = 748;
const BOTTOM = 54;

function pdfText(value: string): string {
  return value
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replace(/[^\x20-\x7E]/g, " ")
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function wrap(value: string, width: number): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > width && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class Pages {
  private pages: string[][] = [[]];
  private y = TOP;

  private ensure(height: number) {
    if (this.y - height >= BOTTOM) return;
    this.pages.push([]);
    this.y = TOP;
  }

  text(value: string, size = 11, font = "F1", gap = 5) {
    for (const line of wrap(value, size > 13 ? 52 : 92)) {
      this.ensure(size + gap);
      this.y -= size;
      this.pages.at(-1)?.push(`BT /${font} ${size} Tf 1 0 0 1 ${LEFT} ${this.y} Tm (${pdfText(line)}) Tj ET`);
      this.y -= gap;
    }
  }

  columns(cells: { x: number; text: string; font?: string }[], size = 10, gap = 6) {
    this.ensure(size + gap);
    this.y -= size;
    const ops = cells.map(
      (cell) => `BT /${cell.font ?? "F1"} ${size} Tf 1 0 0 1 ${cell.x} ${this.y} Tm (${pdfText(cell.text)}) Tj ET`,
    );
    this.pages.at(-1)?.push(ops.join("\n"));
    this.y -= gap;
  }

  rule() {
    this.ensure(10);
    this.pages.at(-1)?.push(`${LEFT} ${this.y} m ${RIGHT} ${this.y} l S`);
    this.y -= 10;
  }

  space(amount = 8) {
    this.y -= amount;
  }

  finish(): string[][] {
    return this.pages;
  }
}

function amount(known: boolean, value: string): string {
  return known ? value : "-";
}

export function stubPdfBytes(stub: StubModel): Uint8Array {
  const page = new Pages();
  page.text(stub.shopName, 16, "F2", 4);
  page.text("Weekly pay stub", 11, "F1", 8);
  page.text(stub.techName, 13, "F2", 4);
  if (stub.address) page.text(stub.address, 11, "F1", 3);
  page.text(`Payment method: ${stub.payMethodLabel}`, 11, "F1", 3);
  page.text(`Week: ${stub.weekStart} to ${stub.weekEnd}`, 11, "F1", 6);
  page.rule();

  if (!stub.rows.length) page.text("No repair orders this week.");

  for (const row of stub.rows) {
    page.space(6);
    page.text(`#${row.roNumber} ${row.completedOn} ${row.statusLine}`.replace(/\s+/g, " ").trim(), 11, "F2", 3);
    if (row.customerName) page.text(row.customerName, 11, "F1", 2);
    if (row.vehicle) page.text(row.vehicle, 11, "F1", 2);
    page.text(`Job groups: ${row.jobGroups || "-"}`, 10, "F1", 2);
    if (row.reimbursementLine) page.text(row.reimbursementLine, 10, "F1", 2);
    for (const line of row.advanceLines) page.text(line, 10, "F1", 2);
    page.space(4);
    page.columns(
      [
        { x: LEFT, text: "Hours", font: "F2" },
        { x: 120, text: "Flat rate", font: "F2" },
        { x: 200, text: "Commission", font: "F2" },
        { x: 310, text: "Trip", font: "F2" },
        { x: 380, text: "Misc", font: "F2" },
        { x: 470, text: "Total", font: "F2" },
      ],
      9,
      3,
    );
    page.columns(
      [
        { x: LEFT, text: amount(row.componentsKnown, row.hours.toFixed(2)) },
        { x: 120, text: amount(row.componentsKnown, `$${money(row.flat)}`) },
        { x: 200, text: amount(row.componentsKnown, row.commissionLabel) },
        { x: 310, text: amount(row.componentsKnown, `$${money(row.trip)}`) },
        { x: 380, text: amount(row.componentsKnown, `$${money(row.misc)}`) },
        { x: 470, text: `$${money(row.total)}` },
      ],
      10,
      4,
    );
  }

  page.space(8);
  if (stub.settlementNote) page.text(stub.settlementNote, 11, "F1", 8);
  page.rule();
  const totals: [string, string][] = [
    ["Hours", stub.hoursKnown ? stub.hours.toFixed(2) : "-"],
    ["Flat rate", stub.hoursKnown ? `$${money(stub.flat)}` : "-"],
    ["Commission", stub.hoursKnown ? `$${money(stub.commission)}` : "-"],
    ["Trip", stub.hoursKnown ? `$${money(stub.trip)}` : "-"],
    ["Misc", stub.hoursKnown ? `$${money(stub.misc)}` : "-"],
    ["Week total", `$${money(stub.total)}`],
    ["Already paid", `$${money(stub.paid)}`],
    ["Remaining", `$${money(stub.remaining)}`],
  ];
  if (stub.overpaid > 0) totals.push(["Overpaid", `$${money(stub.overpaid)}`]);
  for (const [label, value] of totals) {
    page.columns(
      [
        { x: LEFT, text: label, font: label === "Week total" ? "F2" : "F1" },
        { x: 200, text: value, font: label === "Week total" ? "F2" : "F1" },
      ],
      11,
      3,
    );
  }

  return encodePdf(page.finish());
}

function encodePdf(pages: string[][]): Uint8Array {
  const pageCount = pages.length;
  const objects = new Map<number, string>();
  objects.set(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objects.set(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.set(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const kids: string[] = [];
  pages.forEach((commands, index) => {
    const contentId = 5 + index * 2;
    const pageId = contentId + 1;
    const stream = commands.join("\n");
    objects.set(contentId, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objects.set(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`,
    );
    kids.push(`${pageId} 0 R`);
  });
  objects.set(2, `<< /Type /Pages /Count ${pageCount} /Kids [${kids.join(" ")}] >>`);

  const ids = [...objects.keys()].sort((a, b) => a - b);
  let output = "%PDF-1.4\n";
  const offsets = new Map<number, number>();
  for (const id of ids) {
    offsets.set(id, output.length);
    output += `${id} 0 obj\n${objects.get(id)}\nendobj\n`;
  }
  const xref = output.length;
  const size = Math.max(...ids) + 1;
  output += `xref\n0 ${size}\n`;
  output += "0000000000 65535 f \n";
  for (let id = 1; id < size; id += 1) {
    output += `${String(offsets.get(id) ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer << /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(output);
}

type SavePicker = (options: {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}) => Promise<{
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
}>;

export async function downloadStubPdf(stub: StubModel, filename: string) {
  const name = filename.toLowerCase().endsWith(".pdf") ? filename : `${filename}.pdf`;
  const bytes = stubPdfBytes(stub);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const blob = new Blob([buffer], { type: "application/pdf" });
  const picker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (picker) {
    try {
      const handle = await picker({
        suggestedName: name,
        types: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
