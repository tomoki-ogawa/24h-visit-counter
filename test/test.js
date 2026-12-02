// 実行: node test/test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const C = require('../core.js');
const read = f => { const b = fs.readFileSync(path.join(__dirname, '..', 'samples', f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };

function run(file, expEnc) {
  const dec = C.decodeBuffer(read(file));
  assert.strictEqual(dec.encoding, expEnc);
  const rows = C.parseCSV(dec.text);
  assert.strictEqual(rows.length, 12);
  const g = C.guessColumns(rows[0]);
  assert.deepStrictEqual(g, { patient: 0, date: 1, time: 2, visitor: 3 });
  const { records, badDates } = C.buildRecords(rows, g);
  assert.strictEqual(badDates, 0);
  assert.deepStrictEqual(C.listMonths(records), [202611, 202612]);
  assert.deepStrictEqual(C.listVisitors(records).sort(), ['佐藤 太郎', '山田 花子', '鈴木 一郎'].sort());
  const all = C.listVisitors(records);
  const r = C.aggregate(records, 202612, all);
  assert.strictEqual(r.rows.length, 31);
  const d = n => r.rows[n - 1];
  // 1日 = 当日09:00〜翌日08:59（Pythonで別計算した期待値）
  const exp = { 1: [1, 1, ['山田 花子']], 2: [1, 2, ['山田 花子', '鈴木 一郎']], 3: [1, 1, ['鈴木 一郎']],
    14: [1, 1, ['佐藤 太郎']], 30: [1, 1, ['山田 花子']], 31: [1, 1, ['山田 花子']] };
  for (let i = 1; i <= 31; i++) {
    const e = exp[i] || [0, 0, []];
    assert.deepStrictEqual([d(i).people, d(i).count, d(i).visitors], e, '12/' + i);
  }
  assert.deepStrictEqual([r.total.people, r.total.count], [5, 7]);
  assert.deepStrictEqual(r.total.visitors, ['佐藤 太郎', '山田 花子', '鈴木 一郎']);
  // 訪問者で絞り込み（チェックした人のみ担当者に表示）
  const r2 = C.aggregate(records, 202612, ['山田 花子']);
  assert.deepStrictEqual([r2.total.people, r2.total.count], [4, 4]);
  assert.deepStrictEqual(r2.rows[1].visitors, ['山田 花子']);
  assert.deepStrictEqual([r2.rows[1].people, r2.rows[1].count], [1, 1]);
  assert.deepStrictEqual(C.aggregate(records, 202612, []).total, { visitors: [], people: 0, count: 0 });
  // 11月（30日まで）: 12/1 02:10 と 03:00 は 11/30 に計上される
  const n = C.aggregate(records, 202611, all);
  assert.strictEqual(n.rows.length, 30);
  assert.deepStrictEqual([n.rows[29].people, n.rows[29].count], [2, 3]);
  assert.deepStrictEqual([n.total.people, n.total.count], [3, 4]);
  assert.strictEqual(d(1).range, '12/01 09:00〜12/02 08:59');
  assert.strictEqual(d(31).range, '12/31 09:00〜01/01 08:59');
  // 出力CSV
  const csv = C.toCSV(r);
  assert.ok(csv.startsWith('﻿日付,集計範囲,担当者,人数,件数\r\n2026/12/01,12/01 09:00〜12/02 08:59,山田 花子,1,1\r\n'));
  assert.ok(csv.endsWith('月合計,,佐藤 太郎、山田 花子、鈴木 一郎,5,7\r\n'));
  console.log('OK', file, dec.encoding);
}
run('dummy_utf8.csv', 'UTF-8 (BOM付き)');
run('dummy_sjis.csv', 'Shift_JIS');

// UTF-8 BOMなし
assert.strictEqual(C.decodeBuffer(new TextEncoder().encode('患者ID,日付\n1,2026/1/1').buffer).encoding, 'UTF-8');
// 日付形式
for (const s of ['2026/12/01', '2026-12-01', '20261201', '2026/12/1 09:30', '2026年12月1日', '２０２６／１２／０１'.replace(/／/g, '/')])
  assert.deepStrictEqual(C.parseDate(s), { y: 2026, m: 12, d: 1 }, s);
for (const s of ['', 'abc', '2026/13/01', '2026/02/30', '12345'])
  assert.strictEqual(C.parseDate(s), null, s);
// 引用符・改行入りセル
assert.deepStrictEqual(C.parseCSV('a,b\r\n"x,1","y""z\nw"\r\n'), [['a', 'b'], ['x,1', 'y"z\nw']]);
// 時刻・日またぎ境界
for (const [s2, h] of [['08:59', 8], ['09:00', 9], ['0:05', 0], ['2026/12/01 23:10', 23], ['０９：００', 9], ['0900', 9], ['9時30分', 9]])
  assert.strictEqual(C.parseHour(s2), h, s2);
for (const s2 of ['', 'abc', '25:00']) assert.strictEqual(C.parseHour(s2), null, s2);
const bd = (t, date) => C.buildRecords([['id', 'd', 't', 'v'], ['1', date || '2026/03/01', t, 'x']], { patient: 0, date: 1, time: 2, visitor: 3 });
assert.strictEqual(bd('08:59').records[0].d, 28);   // 3/1 08:59 → 2/28
assert.strictEqual(bd('09:00').records[0].d, 1);    // 3/1 09:00 → 3/1
assert.strictEqual(bd('08:59', '2026/01/01').records[0].y, 2025); // 年またぎ
assert.strictEqual(bd('', '2026/03/01').badTimes, 1); // 時刻不明は日付のまま
assert.strictEqual(bd('', '2026/03/01').records[0].d, 1);
// 時刻が訪問日の列に含まれる場合
assert.strictEqual(C.buildRecords([['i', 'd'], ['1', '2026/03/01 02:00', 'x']], { patient: 0, date: 1, time: -1, visitor: -1 }).records[0].d, 28);
console.log('ALL PASS');
