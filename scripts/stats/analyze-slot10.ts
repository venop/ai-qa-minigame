/**
 * 10연 10번째 칸 분해: node scripts/stats/analyze-slot10.ts <gacha-009-010 또는 gacha-012 .jsonl> [...]
 * 1~9번째(012는 2~9번째)에 A 이상이 있었는지로 나눠 10번째 칸 등급 분포를 본다.
 * 보장 교체가 없어야 하는 쪽(앞 칸에 A 이상 있음)의 10번째 A 이상 비율이 1칸 기본 확률과 같은지 확인용.
 */
import { readFileSync } from 'node:fs';

const isAplus = (c: string) => c === 'S' || c === 'A';
for (const f of process.argv.slice(2)) {
  const tens: string[] = [];
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (r.tens) tens.push(...r.tens);
    else if (r.g) tens.push(r.g);
  }
  const from = f.includes('gacha-012') ? 1 : 0; // 012는 첫 칸이 천장 S
  // S가 보장을 채우는지 가르기 위해 "A 있음 / S만 있음(A 없음) / 둘 다 없음"으로 나눔
  const groups: Record<string, Record<string, number>> = { 'A있음': {}, 'S만있음': {}, 'A이상없음': {} };
  for (const t of tens) {
    const front = [...t.slice(from, 9)];
    const key = front.includes('A') ? 'A있음' : front.some(isAplus) ? 'S만있음' : 'A이상없음';
    groups[key][t[9]] = (groups[key][t[9]] ?? 0) + 1;
  }
  console.log(`## ${f} (10연 ${tens.length}개, 앞 칸 = ${from + 1}~9번째)`);
  for (const [k, g] of Object.entries(groups)) {
    const n = Object.values(g).reduce((a, b) => a + b, 0);
    const ap = (g.S ?? 0) + (g.A ?? 0);
    console.log(`   앞 칸 ${k}: ${n}개, 10번째 S ${g.S ?? 0} A ${g.A ?? 0} B ${g.B ?? 0} C ${g.C ?? 0}, A 이상 ${n ? ((ap / n) * 100).toFixed(2) : '-'}%`);
  }
}
