(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var rows = null, records = null, lastResult = null, lastYM = 0;

  function showError(msg) { $('error').textContent = msg || ''; }
  function hideFrom(step) {
    ['s-map', 's-cond', 's-res'].slice(step).forEach(function (id) { $(id).hidden = true; });
  }

  function handleFile(file) {
    showError(''); hideFrom(0);
    if (!file) return;
    var fr = new FileReader();
    fr.onerror = function () { showError('ファイルを読み込めませんでした。'); };
    fr.onload = function () {
      try {
        var dec = Core.decodeBuffer(fr.result);
        rows = Core.parseCSV(dec.text);
        if (rows.length < 2) { showError('データ行がありません。CSVの内容を確認してください。'); return; }
        $('fileinfo').textContent = file.name + '（文字コード: ' + dec.encoding + '、データ ' + (rows.length - 1) + ' 行）';
        setupMapping();
      } catch (e) { showError('CSVの解析に失敗しました: ' + e.message); }
    };
    fr.readAsArrayBuffer(file);
  }

  var FIELDS = { patient: 'm-patient', date: 'm-date', time: 'm-time', visitor: 'm-visitor' };
  function setupMapping() {
    var headers = rows[0], guess = Core.guessColumns(headers);
    Object.keys(FIELDS).forEach(function (k) {
      var sel = $(FIELDS[k]); sel.innerHTML = '';
      var o = document.createElement('option'); o.value = '-1'; o.textContent = '（選択してください）'; sel.appendChild(o);
      headers.forEach(function (h, i) {
        var op = document.createElement('option'); op.value = i; op.textContent = (i + 1) + ': ' + h; sel.appendChild(op);
      });
      sel.value = String(guess[k]);
    });
    $('mapinfo').textContent = ''; $('s-map').hidden = false;
  }

  $('confirm').addEventListener('click', function () {
    showError(''); hideFrom(1);
    var map = {};
    Object.keys(FIELDS).forEach(function (k) { map[k] = parseInt($(FIELDS[k]).value, 10); });
    var missing = [];
    if (map.patient < 0) missing.push('患者ID');
    if (map.date < 0) missing.push('訪問日');
    if (map.time < 0) missing.push('開始時間');
    if (map.visitor < 0) missing.push('訪問者1');
    if (missing.length) { showError('次の項目の列を選んでください: ' + missing.join('、')); return; }
    var b = Core.buildRecords(rows, map);
    records = b.records;
    if (!records.length) { showError('訪問日として読み取れる行がありません。「訪問日」の列を確認してください。'); return; }
    $('mapinfo').textContent = '読み取れた行: ' + records.length + ' 行' +
      (b.badDates ? '（訪問日が読み取れず除外した行: ' + b.badDates + ' 行）' : '') +
      (b.badTimes ? '／開始時間が読み取れず、訪問日のまま集計した行: ' + b.badTimes + ' 行' : '');
    var ms = Core.listMonths(records), msel = $('month'); msel.innerHTML = '';
    ms.forEach(function (ym) {
      var o = document.createElement('option'); o.value = ym;
      o.textContent = Math.floor(ym / 100) + '年' + (ym % 100) + '月'; msel.appendChild(o);
    });
    msel.value = String(ms[ms.length - 1]);
    var box = $('visitors'); box.innerHTML = '';
    Core.listVisitors(records).forEach(function (v) {
      var l = document.createElement('label'), c = document.createElement('input');
      c.type = 'checkbox'; c.value = v; c.checked = true; c.addEventListener('change', render);
      l.appendChild(c); l.appendChild(document.createTextNode(' ' + v)); box.appendChild(l);
    });
    $('s-cond').hidden = false; $('s-res').hidden = false; render();
  });

  function selectedVisitors() {
    return Array.prototype.filter.call($('visitors').querySelectorAll('input'), function (c) { return c.checked; })
      .map(function (c) { return c.value; });
  }
  function setAll(v) {
    Array.prototype.forEach.call($('visitors').querySelectorAll('input'), function (c) { c.checked = v; });
    render();
  }
  $('all').addEventListener('click', function () { setAll(true); });
  $('none').addEventListener('click', function () { setAll(false); });
  $('month').addEventListener('change', render);

  function td(text) { var e = document.createElement('td'); e.textContent = text; return e; }
  function render() {
    lastYM = parseInt($('month').value, 10);
    lastResult = Core.aggregate(records, lastYM, selectedVisitors());
    var tb = $('tbody'); tb.innerHTML = '';
    lastResult.rows.forEach(function (r) {
      var tr = document.createElement('tr');
      if (!r.count) tr.className = 'zero';
      tr.appendChild(td(r.date)); var rg = td(r.range); rg.className = 'who'; tr.appendChild(rg); var v = td(r.visitors.join('、')); v.className = 'who'; tr.appendChild(v); tr.appendChild(td(r.people)); tr.appendChild(td(r.count)); tb.appendChild(tr);
    });
    var tf = $('tfoot'); tf.innerHTML = '';
    var t = document.createElement('tr');
    t.appendChild(td('月合計')); t.appendChild(td('')); var tv = td(lastResult.total.visitors.join('、')); tv.className = 'who'; t.appendChild(tv); t.appendChild(td(lastResult.total.people)); t.appendChild(td(lastResult.total.count));
    tf.appendChild(t);
  }

  $('dl').addEventListener('click', function () {
    if (!lastResult) return;
    var blob = new Blob([Core.toCSV(lastResult)], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '集計結果_' + Math.floor(lastYM / 100) + '年' + (lastYM % 100) + '月.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  $('file').addEventListener('change', function (e) { handleFile(e.target.files[0]); e.target.value = ''; });
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
  });
  drop.addEventListener('drop', function (e) { handleFile(e.dataTransfer.files[0]); });
  // ドロップ位置を外してもブラウザがファイルを開いてしまわないように
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });
})();
