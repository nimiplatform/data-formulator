export const maxTableBytes = 4 * 1024 * 1024;

export type Counts = {
  rows: number;
  columns: number;
  missing: number;
  duplicates: number;
  ragged: number;
  examples: number[];
};

// Count source fields before inference or rectangularization. A missing trailing
// column and an explicit empty value both count as missing, but only the former
// changes the width. Quoted line breaks do not create new records.
export function inspectCsv(bytes: Uint8Array): Counts {
  if (!bytes.length || bytes.length > maxTableBytes) throw Error('Invalid CSV size');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const headers = new Set<string>();
  const keys = new Set<string>();
  const counts: Counts = { rows: 0, columns: 0, missing: 0, duplicates: 0, ragged: 0, examples: [] };
  // csv.first-column.v1 detects a single delimiter outside quoted fields.
  // Later nonmatching CR/LF characters are field data, including whitespace.
  let separator = '';
  function lineEnd(i: number) {
    if (text[i] !== '\n' && text[i] !== '\r') return false;
    if (!separator) separator = text.startsWith('\r\n', i) ? '\r\n' : text[i];
    return text.startsWith(separator, i);
  }
  let pos = 0;
  while (pos < text.length) {
    if (lineEnd(pos)) {
      pos += separator.length;
      continue;
    }
    let width = 0;
    let empty = 0;
    let duplicate = false;
    for (;;) {
      let value: string;
      if (text[pos] === '"') {
        const start = ++pos;
        while (true) {
          const end = text.indexOf('"', pos);
          if (end < 0) throw Error('Unclosed quoted field');
          pos = end + 1;
          if (text[pos] !== '"') {
            value = text.slice(start, end).replaceAll('""', '"').trim();
            break;
          }
          pos++;
        }
        if (pos < text.length && !lineEnd(pos) && text[pos] !== ',') throw Error('Invalid quoted field');
      } else {
        const start = pos;
        while (pos < text.length && !lineEnd(pos) && text[pos] !== ',') {
          if (text[pos] === '"') throw Error('Unexpected quote');
          pos++;
        }
        value = text.slice(start, pos).trim();
      }
      if (counts.columns === 0) {
        if (!value || headers.has(value)) throw Error('A nonempty unique header is required');
        headers.add(value);
      } else if (!value) {
        empty++;
      } else if (width === 0) {
        duplicate = keys.has(value);
        keys.add(value);
      }
      width++;
      if (text[pos] !== ',') break;
      pos++;
    }
    if (!counts.columns) {
      counts.columns = width;
      headers.clear();
      continue;
    }
    counts.rows++;
    const wrongWidth = width !== counts.columns;
    if (wrongWidth) counts.ragged++;
    if (duplicate) counts.duplicates++;
    counts.missing += empty + Math.max(0, counts.columns - width);
    if ((empty || wrongWidth || duplicate) && counts.examples.length < 6) counts.examples.push(counts.rows);
  }
  if (!counts.rows) throw Error('Expected a header and at least one record');
  return counts;
}

export function qualityResult(entries: { inputRef: string; counts: Counts }[]) {
  const findings = entries.map(({ inputRef, counts }) => ({ inputRef, ...counts }));
  const summary = findings
    .map(
      (item, i) =>
        `${i ? 'B' : 'A'} · ${item.rows} 行 × ${item.columns} 列 · 空字段 ${item.missing} · 重复主键 ${
          item.duplicates
        } · 列数不符 ${item.ragged}`,
    )
    .join('\n');
  return { method: 'csv.first-column.v1', summary, findings };
}
