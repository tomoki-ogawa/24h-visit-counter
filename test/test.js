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
  assert.deepStrictEqual([d(1).people, d(1).count], [2, 3]);
  assert.deepStrictEqual([d(2).people, d(2).count], [0, 0]);
  assert.deepStrictEqual([d(3).people, d(3).count], [2, 3]);
  assert.deepStrictEqual([d(15).people, d(15).count], [1, 1]);
  assert.deepStrictEqual([d(31).people, d(31).count], [2, 2]);
  assert.deepStrictEqual([r.total.people, r.total.count], [5, 9]);
  assert.deepStrictEqual(r.total.visitors, ['佐藤 太郎', '山田 花子', '鈴木 一郎']); // P001-P005 / 9件（11月分は除外）
  assert.deepStrictEqual(d(1).visitors, ['佐藤 太郎', '山田 花子']);
  assert.deepStrictEqual(d(2).visitors, []);
  assert.deepStrictEqual(d(3).visitors, ['山田 花子', '鈴木 一郎']);
    // 訪問者で絞り込み
  const r2 = C.aggregate(records, 202612, ['山田 花子']);
  assert.deepStrictEqual([r2.total.people, r2.total.count], [4, 5]); // P001,P003,P005,P002
  assert.deepStrictEqual([r2.rows[0].people, r2.rows[0].count], [1, 2]);
  assert.deepStrictEqual(r2.rows[0].visitors, ['山田 花子']); // チェックした人のみ
  assert.deepStrictEqual(r2.rows[2].visitors, ['山田 花子']); // 12/3は鈴木も担当だが対象外
  assert.deepStrictEqual(C.aggregate(records, 202612, []).total, { visitors: [], people: 0, count: 0 });
  // 11月（30日まで）
  const n = C.aggregate(records, 202611, all);
  assert.strictEqual(n.rows.length, 30); assert.deepStrictEqual([n.total.people, n.total.count], [2, 2]);
  // 出力CSV
  const csv = C.toCSV(r);
  assert.ok(csv.startsWith('﻿日付,担当者,人数,件数\r\n2026/12/01,佐藤 太郎、山田 花子,2,3\r\n'));
  assert.ok(csv.endsWith('月合計,佐藤 太郎、山田 花子、鈴木 一郎,5,9\r\n'));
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
console.log('ALL PASS');
