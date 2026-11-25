import { readFileSync, writeFileSync } from 'node:fs';

/**
 * tc/*.csv 읽기·쓰기.
 * - UTF-8 BOM
 * - 행 구분 줄바꿈은 읽은 파일의 것을 유지한다 (기본 CRLF). 따옴표 안 줄바꿈은 원문 그대로 둔다.
 * 외부 라이브러리 없이 RFC 4180 범위만 처리한다.
 */

export type Row = Record<string, string>;

export interface Table {
  header: string[];
  rows: Row[];
  /** 행 구분 줄바꿈 */
  eol?: '\n' | '\r\n';
}

export function parseCsv(text: string): Table {
  const src = text.replace(/^﻿/, '');
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      record.push(field);
      field = '';
    } else if (c === '\n') {
      record.push(field.replace(/\r$/, ''));
      records.push(record);
      record = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  const [header, ...body] = records.filter((r) => !(r.length === 1 && r[0] === ''));
  const rows = body.map((r, n) => {
    if (r.length !== header.length) {
      throw new Error(`CSV ${n + 2}번째 행 컬럼 수 ${r.length} (헤더 ${header.length})`);
    }
    return Object.fromEntries(header.map((h, i) => [h, r[i]]));
  });
  const eol = /^[^\n]*\r\n/.test(src) ? '\r\n' : '\n';
  return { header, rows, eol };
}

function quote(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function stringifyCsv(table: Table): string {
  const eol = table.eol ?? '\r\n';
  const lines = [table.header, ...table.rows.map((r) => table.header.map((h) => r[h] ?? ''))];
  return '﻿' + lines.map((l) => l.map(quote).join(',')).join(eol) + eol;
}

export function readCsv(path: string): Table {
  return parseCsv(readFileSync(path, 'utf8'));
}

export function writeCsv(path: string, table: Table): void {
  writeFileSync(path, stringifyCsv(table), 'utf8');
}
