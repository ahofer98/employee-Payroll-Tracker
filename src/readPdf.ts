import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { parseRepairOrderText, type ParsedOrder } from "./pdfExtract";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type TextItem = { str: string; transform: number[] };

export async function textFromPdf(file: File): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(linesFromItems(content.items as TextItem[]));
  }
  return pages.join("\n");
}

function linesFromItems(items: TextItem[]): string {
  const placed = items
    .filter((item) => item.str && item.str.trim())
    .map((item) => ({
      str: item.str,
      x: item.transform[4] ?? 0,
      y: item.transform[5] ?? 0,
    }));
  const rows = new Map<number, { x: number; str: string }[]>();
  for (const item of placed) {
    const y = Math.round(item.y / 2) * 2;
    const row = rows.get(y) ?? [];
    row.push({ x: item.x, str: item.str });
    rows.set(y, row);
  }
  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, row]) =>
      row
        .sort((a, b) => a.x - b.x)
        .map((item, index, all) => {
          const gap = index > 0 ? item.x - all[index - 1].x : 0;
          return `${gap > 36 ? "  " : " "}${item.str}`;
        })
        .join("")
        .trim(),
    )
    .join("\n");
}

export async function parsePdfFile(file: File): Promise<{ text: string; parsed: ParsedOrder }> {
  const text = await textFromPdf(file);
  return { text, parsed: parseRepairOrderText(text) };
}
