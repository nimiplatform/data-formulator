import type { Counts } from './csv-quality.js';

// All labels are fixed. Only aggregate counts and logical row numbers enter
// the graphic, never column names, values, file paths or caller references.
export async function renderQuality(tables: Counts[]) {
  const { default: sharp } = await import('sharp');
  const height = 222 + tables.length * 234;
  const ink = '#192d40',
    muted = '#50657a',
    teal = '#006e64',
    amber = '#ac471e';
  const label = (x: number, y: number, value: string | number, size: number, color = ink, weight = 400) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}">${value}</text>`;
  const body = tables
    .map((t, i) => {
      const metrics = [t.missing, t.duplicates, t.ragged];
      const issues = metrics.some((n) => n > 0);
      const cells = metrics
        .map((n, j) => {
          const left = 330 + j * 286;
          const diff = i === 1 ? n - [tables[0].missing, tables[0].duplicates, tables[0].ragged][j] : 0;
          return (
            label(left, 56, ['Empty fields', 'Duplicate keys', 'Uneven rows'][j], 23, muted) +
            label(left, 119, n, 48, n ? amber : teal, 700) +
            (diff
              ? label(left, 176, `${diff > 0 ? '+' : ''}${diff} vs A`, 20, diff > 0 ? amber : teal, 600)
              : '')
          );
        })
        .join('');
      return `<g transform="translate(36 ${146 + i * 234})">
      <rect width="1168" height="214" rx="16" fill="#fff" stroke="#d6e1e9"/>
      <rect x="28" y="26" width="48" height="48" rx="12" fill="${issues ? '#ffecdd' : '#daf5eb'}"/>
      ${label(43, 60, i ? 'B' : 'A', 27, issues ? amber : teal, 700)}
      ${label(90, 58, issues ? 'Check rows' : 'Clear', 23, ink, 700)}
      ${label(28, 108, `${t.rows} rows · ${t.columns} cols`, 20, muted)}
      ${label(28, 148, t.examples.length ? 'Example rows' : 'All three checks passed', 18, muted)}
      ${label(28, 175, t.examples.slice(0, 3).join(', '), 17, ink, 600)}
      ${label(28, 198, t.examples.slice(3).join(', '), 17, ink, 600)}
      <path d="M294 28 V186" stroke="#d6e1e9"/>
      ${cells}</g>`;
    })
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="${height}" font-family="Arial, sans-serif">
    <rect width="100%" height="100%" fill="#f2f6f9"/>
    <g fill="#00796c"><rect x="38" y="31" width="10" height="24"/><rect x="54" y="22" width="10" height="33"/><rect x="70" y="37" width="10" height="18"/></g>
    ${label(96, 52, 'DATA FORMULATOR', 22, teal, 700)}
    ${label(36, 111, tables.length === 2 ? 'CSV quality comparison' : 'CSV quality review', 42, ink, 700)}
    ${body}
    ${label(
      38,
      height - 32,
      'Key = first column. Record numbers start at 1 after the header. Counts describe structure only.',
      21,
      muted,
    )}
  </svg>`;
  const output = await sharp(Buffer.from(svg)).png().toBuffer();
  return new Uint8Array(output);
}
