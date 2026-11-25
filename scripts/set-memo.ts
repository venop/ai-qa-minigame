/**
 * tc/test-run.csv의 "조사 메모" 열을 TC 하나씩 쓴다 (사람이 남기는 기록. npm run test-run은 이 열을 건드리지 않음).
 *
 * 사용:
 *   node scripts/set-memo.ts <TC_ID> <메모>            메모를 바꿔 쓴다
 *   node scripts/set-memo.ts <TC_ID> <메모> --append   기존 메모 뒤에 " / <메모>"로 덧붙인다
 *
 * scripts/csv.ts로 읽고 쓰므로 BOM, 행 구분 줄바꿈, 따옴표 안 줄바꿈은 그대로 유지된다.
 */
import { readCsv, writeCsv } from './csv.ts';

const [id, text, flag] = process.argv.slice(2);
if (!id || text === undefined) {
  console.error('사용: node scripts/set-memo.ts <TC_ID> <메모> [--append]');
  process.exit(1);
}

const path = 'tc/test-run.csv';
const table = readCsv(path);
if (!table.header.includes('조사 메모')) throw new Error(`${path}에 "조사 메모" 열이 없음`);
const row = table.rows.find((r) => r['TC_ID'] === id);
if (!row) throw new Error(`${path}에 ${id} 행이 없음`);

const prev = row['조사 메모'] ?? '';
row['조사 메모'] = flag === '--append' && prev ? `${prev} / ${text}` : text;
writeCsv(path, table);
console.log(`${id} 조사 메모 ${flag === '--append' ? '추가' : '갱신'}: ${row['조사 메모']}`);
