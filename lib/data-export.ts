// Slice 158 — My Data Export: a correct CSV serializer plus a
// browser download helper. Pure and framework-free apart from
// downloadCsv (Blob + object URL + a temporary anchor), which
// only ever runs from a click in the browser.
//
// Serializer rules (the honesty rules, applied to a file the
// wholesaler keeps):
//   * null / undefined -> an EMPTY cell. Never 0, never the
//     text "null" — a money field the wholesaler never typed
//     exports blank, exactly as it reads on screen.
//   * A non-finite number (NaN / Infinity) also exports blank;
//     it is not a value anyone typed.
//   * Booleans export as yes / no.
//   * Arrays export as one cell, items joined with "; ".
//   * Any field containing a comma, a double quote, or a
//     newline is wrapped in double quotes, and internal double
//     quotes are doubled — the RFC 4180 escaping, so a name
//     like Doe, John "JD" survives the round trip into a
//     spreadsheet intact.

export type CsvValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly string[];

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let text: string;
  if (typeof value === 'string') {
    text = value;
  } else if (typeof value === 'boolean') {
    text = value ? 'yes' : 'no';
  } else if (typeof value === 'number') {
    text = Number.isFinite(value) ? String(value) : '';
  } else {
    // The only CsvValue shape left is a string array.
    text = (value as readonly string[]).join('; ');
  }
  if (/[",\n\r]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

// Headers go through the same escaping as data cells. Lines
// are CRLF-terminated (RFC 4180), with a trailing CRLF so the
// file ends cleanly in every spreadsheet.
export function toCsv(headers: string[], rows: CsvValue[][]): string {
  const lines: string[] = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

// wholesalingos-{dataset}-YYYY-MM-DD.csv, from the browser's
// LOCAL date — the wholesaler's own calendar day, not UTC.
export function exportFileName(dataset: string): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `wholesalingos-${dataset}-${d.getFullYear()}-${mm}-${dd}.csv`;
}

export function downloadCsv(dataset: string, headers: string[], rows: CsvValue[][]): void {
  const blob = new Blob([toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName(dataset);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
