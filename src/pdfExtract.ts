export type ParsedLine = {
  name: string;
  billedHours: number;
  laborAmount: number;
};

export type ParsedOrder = {
  roNumber: string;
  completedOn: string;
  customerName: string;
  vehicle: string;
  lines: ParsedLine[];
};

const META =
  /^(repair order|ro\b|customer|vehicle|phone|email|date|completed|closed|page|subtotal|total|parts|tax|shop|invoice|advisor|writer|vin\b|mileage|odometer|license|address)/i;

function clean(text: string): string {
  return text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/[^\S\n]+/g, " ").trim();
}

function isoFromUs(value: string): string {
  const match = value.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (!match) return "";
  const month = match[1].padStart(2, "0");
  const day = match[2].padStart(2, "0");
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${year}-${month}-${day}`;
}

function numberFrom(value: string): number {
  const match = value.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

export function parseRepairOrderText(raw: string): ParsedOrder {
  const text = clean(raw);
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const roMatch =
    text.match(/(?:repair\s*order|R\.?O\.?)\s*#?\s*:?\s*([A-Za-z0-9-]+)/i) ||
    text.match(/\bRO\s*#?\s*:?\s*([A-Za-z0-9-]+)/i);
  const completedMatch =
    text.match(/(?:completed|closed|date|invoice date)\s*:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})/i) ||
    text.match(/(\d{4}-\d{2}-\d{2})/) ||
    text.match(/(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/);
  const completedRaw = completedMatch?.[1] ?? "";
  const customerMatch = text.match(/customer(?:\s*name)?\s*[:\-]\s*([^\n]+)/i);
  const vehicleMatch =
    text.match(/vehicle\s*[:\-]\s*([^\n]+)/i) ||
    text.match(/\b((?:19|20)\d{2}\s+[A-Za-z0-9][^\n]{2,60})/);

  const parsedLines: ParsedLine[] = [];
  const seen = new Set<string>();
  const push = (name: string, hours: number, labor: number) => {
    const cleanName = name.replace(/\s+/g, " ").replace(/[:\-]\s*$/, "").trim();
    if (!cleanName || META.test(cleanName) || hours <= 0) return;
    const key = `${cleanName}|${hours}|${labor}`;
    if (seen.has(key)) return;
    seen.add(key);
    parsedLines.push({ name: cleanName, billedHours: hours, laborAmount: labor });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const labeled = line.match(
      /^(?:job(?:\s*group)?|concern|service|operation)\s*[:\-]\s*(.+)$/i,
    );
    if (labeled) {
      const window = lines.slice(i, i + 4).join(" ");
      const hours =
        window.match(/(?:hrs?|hours?)\s*[:\-]?\s*(\d+\.\d+)/i) ||
        window.match(/(\d+\.\d+)\s*(?:hrs?|hours?)\b/i);
      const labor = window.match(/(?:labor(?:\s*(?:amount|price|total))?|amount)\s*[:\-]?\s*\$?\s*(\d[\d,]*\.\d{2})/i);
      push(labeled[1], hours ? Number(hours[1]) : 0, labor ? numberFrom(labor[1]) : 0);
    }

    const columns = line.match(/^(.+?)\s{2,}(\d+\.\d{1,2})\s{2,}\$?(\d[\d,]*\.\d{2})\s*$/);
    if (columns) push(columns[1], Number(columns[2]), numberFrom(columns[3]));

    const inline = line.match(/^(.+?)\s+(\d+\.\d+)\s*(?:hrs?|hours?)\s+\$?\s*(\d[\d,]*\.\d{2})\s*$/i);
    if (inline) push(inline[1], Number(inline[2]), numberFrom(inline[3]));

    if (/^(labor|hours|billed|total|subtotal)\b/i.test(line)) continue;
    const hoursOnly = line.match(/(\d+\.\d+)\s*(?:hrs?|hours?)\b(?:\s*\$?\s*(\d[\d,]*\.\d{2}))?/i);
    if (hoursOnly && i > 0) {
      const previous = lines[i - 1];
      const previousIsData = /(\d+\.\d+)\s*(?:hrs?|hours?)/i.test(previous);
      if (!previousIsData && !META.test(previous) && previous.length < 80) {
        push(previous, Number(hoursOnly[1]), hoursOnly[2] ? numberFrom(hoursOnly[2]) : 0);
      }
    }
  }

  return {
    roNumber: (roMatch?.[1] ?? "").replace(/^#/, ""),
    completedOn: completedRaw.includes("-") && completedRaw.length === 10 ? completedRaw : isoFromUs(completedRaw),
    customerName: (customerMatch?.[1] ?? "").trim(),
    vehicle: (vehicleMatch?.[1] ?? "").trim(),
    lines: parsedLines,
  };
}
