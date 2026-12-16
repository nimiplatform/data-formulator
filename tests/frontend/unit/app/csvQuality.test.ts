// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { inspectCsv, maxTableBytes, qualityResult } from '../../../../src-electron/csv-quality';

const check = (text: string) => inspectCsv(Buffer.from(text));
describe('CSV quality before type inference', () => {
  it('counts logical records and collation-sensitive keys, including escaped quotes and comments as data', () => {
    const table = check(
      '\uFEFFsku,title,n\r\n001,"one, ""blue""",1\r\n1,"a\r\nb",1\r\n 001 ,new,2\r\n\r\n,white,\r\n,red,3\r\n#1,test,4\r\n',
    );
    expect(table).toEqual({ rows: 6, columns: 3, duplicates: 1, missing: 3, ragged: 0, examples: [3, 4, 5] });
  });
  it('counts absent columns, blank fields, trailing delimiters and extra columns separately', () => {
    expect(check('a,b,c\nx\ny,,\nZ,ok,ok,\nX, ,0')).toEqual({
      rows: 4,
      columns: 3,
      missing: 6,
      duplicates: 0,
      ragged: 2,
      examples: [1, 2, 3, 4],
    });
    expect(check('a\r""\r1\r1\r').examples).toEqual([1, 3]);
  });
  it('bounds example rows without bounding counts and never returns cell text', () => {
    const counts = check('key,classified\n' + Array(12).fill('secret, ').join('\n'));
    expect(counts.examples).toEqual([1, 2, 3, 4, 5, 6]);
    expect(counts).toMatchObject({ duplicates: 11, missing: 12, ragged: 0 });
    const report = qualityResult([{ inputRef: 'x', counts }]);
    expect(JSON.stringify(report)).not.toMatch(/classified|secret/);
    expect(report.method).toBe('csv.first-column.v1');
  });
  it('uses the first unquoted line separator for the entire file', () => {
    expect(check('sku,qty\nA,3\n\r\nB,4\n')).toEqual({
      rows: 3,
      columns: 2,
      missing: 2,
      ragged: 1,
      duplicates: 0,
      examples: [2],
    });
    expect(check('"multi\nline"\r\n1\n2\r\n').rows).toBe(1);
    expect(check('id\rb\nc\r').rows).toBe(1);
    expect(() => check('id\n"quoted"\r\n2')).toThrow();
  });
  it.each(['', 'a,b\n', ' a,a\n1,2', 'a, \nx,y', 'a\n"open', 'a,b\nx,"y"z', 'a\nf"oo', '\n\n'])(
    'rejects %j',
    (csv) => {
      expect(() => check(csv)).toThrow();
    },
  );
  it('requires UTF-8, accepts the 4 MiB boundary and rejects one extra byte', () => {
    expect(() => inspectCsv(Uint8Array.of(0xff, 10, 49))).toThrow();
    const bytes = Buffer.alloc(maxTableBytes, 97);
    bytes[1] = 10;
    expect(inspectCsv(bytes).rows).toBe(1);
    expect(() => inspectCsv(Buffer.alloc(maxTableBytes + 1))).toThrow();
  });
});
