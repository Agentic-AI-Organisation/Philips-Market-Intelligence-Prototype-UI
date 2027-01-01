// Minimal RFC4180-ish CSV parser (quoted fields, "" escapes, commas/newlines
// inside quotes) for the custom-accounts CSV upload preview. Hand-rolled
// instead of a library (e.g. papaparse) — this session's npm registry
// access had no valid auth token to install one — but the format it covers
// is exactly what that upload needs: a header row + simple data rows.

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  function endField() {
    row.push(field);
    field = '';
  }
  function endRow() {
    endField();
    rows.push(row);
    row = [];
  }

  while (i < len) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += char;
      i += 1;
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (char === ',') {
      endField();
      i += 1;
      continue;
    }
    if (char === '\r') {
      i += 1;
      continue;
    }
    if (char === '\n') {
      endRow();
      i += 1;
      continue;
    }
    field += char;
    i += 1;
  }
  // The last field/row has no trailing delimiter to trigger on.
  if (field.length > 0 || row.length > 0) endRow();

  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

export interface CsvParseResult {
  headers: string[];
  rows: Record<string, string>[];
}

/**
 * First row is the header (lowercased/trimmed keys); every row after that
 * is mapped to an object by those keys. A row shorter than the header just
 * gets '' for its missing trailing cells.
 */
export function parseCsvWithHeader(text: string): CsvParseResult {
  const [headerRow, ...dataRows] = parseCsv(text);
  const headers = (headerRow ?? []).map((h) => h.trim().toLowerCase());
  const rows = dataRows.map((cells) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cells[idx] ?? '').trim();
    });
    return obj;
  });
  return { headers, rows };
}
