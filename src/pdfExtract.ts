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

const DETAIL_ROW =
  /^(?:part|parts|note|flat fee|fee|sublet|discount|comment|hazmat|shop supplies?)\b/i;

function clean(text: string): string {
  return text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/[^\S\n]+/g, " ").trim();
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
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

function completedIso(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return isoFromUs(value);
}

function isPageChrome(line: string): boolean {
  return (
    /^(?:repair order\b|service writer:|technician:|created:|updated:|page \d|taxexemp\b|hofer)/i.test(line) ||
    /^ph:/i.test(line) ||
    /^m:\s*\(/i.test(line) ||
    /^www\./i.test(line) ||
    /@/.test(line) ||
    /,\s*[A-Z]{2}\s+\d{5}/.test(line) ||
    /^\d+\s+.+\b(?:ln|st|rd|dr|ave|blvd|lane|street)\b/i.test(line)
  );
}

function isTableEnd(line: string): boolean {
  return (
    /^(?:authorizer\s+date|all work performed|deposits:|save replacement parts|warranty:)/i.test(line) ||
    /^(?:parts|labor|flat fees|shop supplies|hazmat|subtotal|total tax|revised total|balance|total deposits)\s*:/i.test(line)
  );
}

function stripRateLabel(name: string): string {
  return name.replace(/\s+(?:custom labor|gas shop rate|diesel shop rate|shop rate|rate)$/i, "").trim();
}

function laborRow(line: string): { name: string; hours: number; amount: number } | null {
  const match = line.match(
    /^Labor\s+(.+)\s+(\d+(?:\.\d+)?)\s+(-?\d[\d,]*\.\d{2})\s+(-?\d[\d,]*\.\d{2})\s*$/i,
  );
  if (!match) return null;
  return { name: stripRateLabel(match[1]), hours: Number(match[2]), amount: numberFrom(match[4]) };
}

type OpenGroup = { header: string; labors: { name: string; hours: number; amount: number }[] };

/** One section per labor line. A package such as Tune Up and PMI keeps PMI and spark plugs separate. */
function parseShopManagerSections(lines: string[]): ParsedLine[] {
  const sections: ParsedLine[] = [];
  let inTable = false;
  let skippingNote = false;
  let group: OpenGroup | null = null;

  const commit = () => {
    if (!group) return;
    const labors = group.labors.filter((labor) => labor.hours > 0 || labor.amount !== 0);
    if (labors.length === 1 && group.header) {
      sections.push({ name: group.header, billedHours: labors[0].hours, laborAmount: labors[0].amount });
    } else {
      for (const labor of labors) {
        sections.push({
          name: labor.name || group.header,
          billedHours: labor.hours,
          laborAmount: labor.amount,
        });
      }
    }
    group = null;
  };

  for (const line of lines) {
    if (/ITEM\s+DESCRIPTION\s+LABOR\s+QTY\/HRS/i.test(line)) {
      inTable = true;
      skippingNote = false;
      continue;
    }
    if (!inTable) continue;
    if (isTableEnd(line)) {
      commit();
      break;
    }
    if (isPageChrome(line) || /^(?:rate|custom labor|gas shop rate|diesel shop rate)$/i.test(line)) continue;

    const labor = laborRow(line);
    if (labor) {
      skippingNote = false;
      if (!group) group = { header: "", labors: [] };
      group.labors.push({ name: labor.name, hours: round2(labor.hours), amount: round2(labor.amount) });
      continue;
    }
    if (DETAIL_ROW.test(line)) {
      skippingNote = /^note\b/i.test(line);
      continue;
    }

    const header = line.match(/^(.+?)\s+-?\$?\d[\d,]*\.\d{2}\s*$/);
    const headerName = header?.[1].trim() ?? "";
    if (header && headerName && !headerName.endsWith(":") && !/^labor\b/i.test(headerName) && !DETAIL_ROW.test(headerName)) {
      skippingNote = false;
      commit();
      group = { header: headerName, labors: [] };
      continue;
    }
    if (skippingNote || !group?.labors.length) continue;
    const last = group.labors[group.labors.length - 1];
    if (line.length < 120 && !last.name.toLowerCase().includes(line.toLowerCase())) {
      last.name = `${last.name} ${line}`.replace(/\s+/g, " ").trim();
    }
  }
  commit();
  return sections;
}

export function parseRepairOrderText(raw: string): ParsedOrder {
  const text = clean(raw);
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const roMatch =
    text.match(/(?:repair\s*order|R\.?O\.?)\s*#?\s*:?\s*([A-Za-z0-9-]+)/i) ||
    text.match(/\bRO\s*#?\s*:?\s*([A-Za-z0-9-]+)/i);
  const completedMatch =
    text.match(/\b(?:completed|closed|invoice date)\b\s*:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})/i) ||
    text.match(/\bdate\b\s*:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})/i);
  const completedRaw = completedMatch?.[1] ?? "";
  const customerMatch = text.match(/^\s*customer(?:\s*name)?\s*[:\-]\s*([^\n]+)/im);
  const authorizerMatch = text.match(/^\s*(.+?)\s+\(Authorizer\)(?:\s+((?:19|20)\d{2}\b[^\n]*))?/im);
  const vehicleMatch = text.match(/^\s*vehicle\s*[:\-]\s*([^\n]+)/im);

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

  const shopLines = parseShopManagerSections(lines);
  const customerName = (customerMatch?.[1] ?? authorizerMatch?.[1] ?? "").trim();
  const vehicle = (vehicleMatch?.[1] ?? authorizerMatch?.[2] ?? "").trim();
  return {
    roNumber: (roMatch?.[1] ?? "").replace(/^#/, ""),
    completedOn: completedIso(completedRaw),
    customerName,
    vehicle,
    lines: shopLines.length ? shopLines : parsedLines,
  };
}
