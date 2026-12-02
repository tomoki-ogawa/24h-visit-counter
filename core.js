/* 集計ロジック（ブラウザ・Node 両対応）。外部通信は一切行わない。 */
(function (root) {
  'use strict';

  // ---------- 文字コード判別 ----------
  function decodeBuffer(buf) {
    var u8 = new Uint8Array(buf);
    if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) {
      return { text: new TextDecoder('utf-8').decode(u8.subarray(3)), encoding: 'UTF-8 (BOM付き)' };
    }
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(u8), encoding: 'UTF-8' };
    } catch (e) {
      return { text: new TextDecoder('shift_jis').decode(u8), encoding: 'Shift_JIS' };
    }
  }

  // ---------- CSVパース（引用符・改行含むセル対応） ----------
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var firstLine = text.split(/\r\n|\n|\r/)[0] || '';
    var delim = (firstLine.split('\t').length > firstLine.split(',').length) ? '\t' : ',';
    var rows = [], row = [], cell = '', inQ = false, i = 0, n = text.length, c;
    while (i < n) {
      c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        cell += c; i++; continue;
      }
      if (c === '"') { inQ = true; i++; }
      else if (c === delim) { row.push(cell); cell = ''; i++; }
      else if (c === '\r' || c === '\n') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = ''; rows.push(row); row = []; i++;
      } else { cell += c; i++; }
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return !(r.length === 1 && r[0].trim() === ''); });
  }

  // ---------- 列名の自動推定 ----------
  var CANDIDATES = {
    patient: ['患者id', '患者ｉｄ', '患者番号', '患者コード', '利用者id', '利用者番号', '利用者コード', 'ご利用者id', '利用者', '患者', 'id', 'patientid', 'カルテ番号', '対象者id'],
    date: ['訪問日', '訪問年月日', '日付', 'サービス提供日', '提供日', '実施日', '訪問実施日', '実績日', '年月日', '訪問日付', 'date'],
    time: ['開始時間', '開始時刻', '訪問開始時間', '訪問開始時刻', '開始', '訪問時間', '訪問時刻', '時間', '時刻', 'starttime'],
    visitor: ['訪問者1', '訪問者１', '訪問者', '訪問者名', '訪問者名1', '担当者1', '担当者', '職員1', '職員', '従業者', 'スタッフ', '担当職員', '訪問職員']
  };
  function norm(s) {
    return String(s == null ? '' : s).normalize('NFKC').replace(/[\s　"'_\-]/g, '').toLowerCase();
  }
  function guessColumns(headers) {
    var h = headers.map(norm), used = {}, res = {};
    ['patient', 'date', 'time', 'visitor'].forEach(function (key) {
      var cands = CANDIDATES[key].map(norm), idx = -1, k, j;
      for (k = 0; k < cands.length && idx < 0; k++)           // 完全一致（候補の優先順）
        for (j = 0; j < h.length; j++) if (!used[j] && h[j] === cands[k]) { idx = j; break; }
      for (k = 0; k < cands.length && idx < 0; k++)           // 部分一致
        for (j = 0; j < h.length; j++) if (!used[j] && h[j] && cands[k].length >= 2 && h[j].indexOf(cands[k]) >= 0) { idx = j; break; }
      res[key] = idx;
      if (idx >= 0) used[idx] = true;
    });
    return res;
  }

  // ---------- 日付パース ----------
  function validYMD(y, m, d) {
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return null;
    var dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return d <= dim ? { y: y, m: m, d: d } : null;
  }
  function parseDate(s) {
    s = String(s == null ? '' : s).normalize('NFKC').trim();
    var m = s.match(/^(\d{4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})(?!\d)/);
    if (m) return validYMD(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{4})(\d{2})(\d{2})(?!\d)/);   // 20261201（後ろに時刻が続いても可）
    if (m) return validYMD(+m[1], +m[2], +m[3]);
    return null;
  }

  // ---------- 時刻パース（戻り値: 0〜23 の時 / 読めなければ null） ----------
  function parseHour(s) {
    s = String(s == null ? '' : s).normalize('NFKC').trim();
    var m = s.match(/(?:^|[\sT])(\d{1,2})\s*[:時]\s*(\d{1,2})?/);
    if (!m) { m = s.match(/^(\d{1,2})(\d{2})(\d{2})?$/); }   // 0900 / 090000
    if (!m) return null;
    var h = +m[1];
    return h >= 0 && h <= 23 ? h : null;
  }
  // 1日の区切り: 当日 09:00 〜 翌日 08:59 を1日とする
  var DAY_START_HOUR = 9;
  function shiftBack(dt) {
    var t = new Date(Date.UTC(dt.y, dt.m - 1, dt.d - 1));
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }

  function normId(s) { return String(s == null ? '' : s).normalize('NFKC').trim(); }
  function normName(s) { return String(s == null ? '' : s).normalize('NFKC').replace(/\s+/g, ' ').trim(); }
  var BLANK = '(未入力)';

  // ---------- レコード化 ----------
  function buildRecords(rows, map) {
    var out = [], bad = 0, badTime = 0;
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i], dt = parseDate(r[map.date]);
      if (!dt) { bad++; continue; }
      // 開始時間（列が無い／空の場合は訪問日の列に時刻が含まれていればそれを使う）
      var h = map.time >= 0 ? parseHour(r[map.time]) : null;
      if (h === null) h = parseHour(String(r[map.date]).normalize('NFKC').replace(/^\s*\d{4}[\/\-.年]\d{1,2}[\/\-.月]\d{1,2}日?/, ''));
      if (h === null) badTime++;          // 時刻不明: 日付のまま扱う
      else if (h < DAY_START_HOUR) dt = shiftBack(dt);
      out.push({
        y: dt.y, m: dt.m, d: dt.d,
        pid: normId(r[map.patient]),
        visitor: map.visitor >= 0 ? (normName(r[map.visitor]) || BLANK) : BLANK
      });
    }
    return { records: out, badDates: bad, badTimes: badTime };
  }
  function listMonths(records) {
    var s = {};
    records.forEach(function (r) { s[r.y * 100 + r.m] = 1; });
    return Object.keys(s).map(Number).sort(function (a, b) { return a - b; });
  }
  function sortVisitors(arr) {
    return arr.sort(function (a, b) {
      if (a === BLANK) return 1; if (b === BLANK) return -1;
      return a < b ? -1 : a > b ? 1 : 0;
    });
  }
  function listVisitors(records) {
    var s = {};
    records.forEach(function (r) { s[r.visitor] = 1; });
    return sortVisitors(Object.keys(s));
  }

  // ---------- 集計 ----------
  // ym: 202612 / visitors: 集計対象の訪問者名の配列
  function aggregate(records, ym, visitors) {
    var y = Math.floor(ym / 100), m = ym % 100;
    var days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var allow = {}; visitors.forEach(function (v) { allow[v] = 1; });
    var perDay = [], monthSet = {}, monthVis = {}, monthCount = 0, d;
    for (d = 1; d <= days; d++) perDay.push({ day: d, set: {}, vis: {}, count: 0 });
    records.forEach(function (r) {
      if (r.y !== y || r.m !== m || !allow[r.visitor]) return;
      var o = perDay[r.d - 1];
      o.count++; monthCount++; o.vis[r.visitor] = 1; monthVis[r.visitor] = 1;
      if (r.pid !== '') { o.set[r.pid] = 1; monthSet[r.pid] = 1; }
    });
    var rows = perDay.map(function (o) {
      var nx = new Date(Date.UTC(y, m - 1, o.day + 1));
      var range = pad(m) + '/' + pad(o.day) + ' 09:00〜' + pad(nx.getUTCMonth() + 1) + '/' + pad(nx.getUTCDate()) + ' 08:59';
      return { date: y + '/' + pad(m) + '/' + pad(o.day), range: range, visitors: sortVisitors(Object.keys(o.vis)), people: Object.keys(o.set).length, count: o.count };
    });
    return { rows: rows, total: { visitors: sortVisitors(Object.keys(monthVis)), people: Object.keys(monthSet).length, count: monthCount } };
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  // ---------- CSV出力（BOM付きUTF-8, CRLF） ----------
  function csvCell(v) {
    v = String(v);
    // 数式として解釈されないよう先頭の = + - @ を無害化
    if (/^[=+\-@]/.test(v)) v = "'" + v;
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function toCSV(result) {
    var lines = [['日付', '集計範囲', '担当者', '人数', '件数']];
    result.rows.forEach(function (r) { lines.push([r.date, r.range, r.visitors.join('、'), r.people, r.count]); });
    lines.push(['月合計', '', result.total.visitors.join('、'), result.total.people, result.total.count]);
    return '﻿' + lines.map(function (l) { return l.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  var api = { decodeBuffer: decodeBuffer, parseCSV: parseCSV, guessColumns: guessColumns, parseHour: parseHour, parseDate: parseDate,
    buildRecords: buildRecords, listMonths: listMonths, listVisitors: listVisitors, aggregate: aggregate, toCSV: toCSV, BLANK: BLANK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof self !== 'undefined' ? self : this);
