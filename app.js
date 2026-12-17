/* Điểm danh – Học phí: giao diện và đồng bộ với máy chủ Google Apps Script của người dùng.
   Dữ liệu: bản sao trên máy (localStorage) + hàng đợi thay đổi; có mạng thì gửi lên, nhận lại toàn bộ. */
(function () {
  'use strict';
  var L = window.DD;
  var PHIEN_BAN = '1.5';
  var $ = function (s) { return document.querySelector(s); };
  var view = $('#view');

  var LS = {
    doc: function (k, md) { try { var v = localStorage.getItem(k); return v == null ? md : JSON.parse(v); } catch (e) { return md; } },
    ghi: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    xoa: function (k) { try { localStorage.removeItem(k); } catch (e) { /* bỏ qua */ } }
  };

  var cfg = LS.doc('dd.cfg', null);                 // {url, pin}
  if (!cfg || !cfg.url || !cfg.pin) cfg = null;
  var S = L.chuanS(LS.doc('dd.S', null));
  var Q = LS.doc('dd.q', []);                      // thay đổi chưa gửi lên máy chủ
  if (!Array.isArray(Q)) Q = [];
  Q.forEach(function (op) { if (!op.u) op.u = taoId('o'); });
  var homNayLuc = L.homNay();
  var ui = {
    tab: LS.doc('dd.tab', 'dd'), lop: LS.doc('dd.lop', null), ngay: homNayLuc, thang: homNayLuc.slice(0, 7),
    lopHp: LS.doc('dd.lopHp', ''), lopBd: null, tu: null, den: null, nam: homNayLuc.slice(0, 4), hienNghi: false
  };
  if (!/^(dd|hp|bd|tk|ql)$/.test(ui.tab)) ui.tab = 'dd';
  // Mở lại app trong vòng 60 phút cùng ngày thì về đúng ngày/tháng đang xem (iPhone hay tải lại app khi chuyển qua Zalo)
  var nav = LS.doc('dd.nav', null);
  if (nav && nav.hn === homNayLuc && Date.now() - (nav.luc || 0) < 3600000) {
    if (L.laNgay(nav.ngay)) ui.ngay = nav.ngay;
    if (/^\d{4}-\d{2}$/.test(nav.thang || '')) ui.thang = nav.thang;
    if (/^\d{4}$/.test(nav.nam || '')) ui.nam = nav.nam;
    if (nav.lopBd) ui.lopBd = nav.lopBd;
    if (L.laNgay(nav.tu) && L.laNgay(nav.den)) { ui.tu = nav.tu; ui.den = nav.den; }
  }
  var db = { dang: false, lai: false, loi: '', maLoi: '', chan: false, luc: LS.doc('dd.luc', 0), hen: null, sheetUrl: LS.doc('dd.sheet', ''), guiN: 0, phien: 0 };
  var nhanXet = {}, tuMoi = {}, choVe = false, ngonTay = false, moiCai = null, urlMoi = '', henNhap = null;

  // Mỗi lúc chỉ một cửa sổ/tab được lưu và đồng bộ (các cửa sổ dùng chung bộ nhớ trình duyệt, ghi chồng là mất thay đổi)
  var maTab = taoId('w'), biChiem = false;
  var ghiDuocChu = LS.ghi('dd.chu', maTab);
  function conLaChu() {
    if (biChiem) return false;
    if (ghiDuocChu && LS.doc('dd.chu', maTab) !== maTab) { thoiLamChu(); return false; }
    return true;
  }
  function thoiLamChu() {
    if (biChiem) return;
    biChiem = true;
    clearTimeout(db.hen); clearTimeout(henNhap);
    if (hopDangMo()) dongHop();
    ve();
  }
  window.addEventListener('storage', function (e) {
    if (e.key === 'dd.chu' && e.newValue && e.newValue !== JSON.stringify(maTab)) thoiLamChu();
  });

  // ------------------------------------------------------------ tiện ích
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function taoId(t) { return (t || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function luu() {
    if (!conLaChu()) return;
    if (!LS.ghi('dd.S', S) || !LS.ghi('dd.q', Q)) thongBao('Bộ nhớ trình duyệt đầy, máy này chưa lưu được.');
  }
  function luuNav() {
    if (biChiem) return;
    LS.ghi('dd.nav', { hn: homNayLuc, luc: Date.now(), ngay: ui.ngay, thang: ui.thang, nam: ui.nam, lopBd: ui.lopBd, tu: ui.tu, den: ui.den });
  }
  function lopHienTai() {
    var ds = L.lopDangDay(S);
    if (!ds.some(function (l) { return l.id === ui.lop; })) ui.lop = ds.length ? ds[0].id : null;
    return ui.lop;
  }
  function timDD(ngay, lopId, hsId) {
    var k = L.keyDD(ngay, lopId, hsId);
    for (var i = 0; i < S.dd.length; i++) if (S.dd[i].key === k) return S.dd[i];
    return null;
  }
  function timDDKey(k) {
    for (var i = 0; i < S.dd.length; i++) if (S.dd[i].key === k) return S.dd[i];
    return null;
  }
  function coDiem(r) { return !!r && !!r.coMat && r.diem !== null && r.diem !== undefined && r.diem !== ''; }
  // đang mở chi tiết học phí của em này thì vẽ lại cho khớp (sau Hoàn tác, đồng bộ)
  function veLaiChiTiet(hsId) { if (hopDangMo() && document.querySelector('#hopND [data-chitiet="' + hsId + '"]')) moChiTietHP(hsId); }
  function maxThuTu(arr) { var m = 0; arr.forEach(function (x) { if ((x.thuTu || 0) > m) m = x.thuTu; }); return m; }

  // ------------------------------------------------------------ thay đổi dữ liệu + đồng bộ
  function day(op) {
    var k = op.b + '\u0001' + L.khoaOp(op);
    // Gộp với thay đổi trước đó của cùng một dòng; bản gộp mang mã mới.
    // Thay đổi đã từng gửi (g) thì không gộp: máy chủ có thể đã nhận nó (chỉ mất phản hồi), gộp vào bản mã mới
    // sẽ gửi lại nội dung cũ và đè lên sửa đổi máy khác làm sau đó.
    for (var i = Q.length - 1; i >= db.guiN; i--) {
      if (Q[i]._k !== k) continue;
      if (!Q[i].g) { var g = L.gopOp(Q[i], op); g.u = op.u; op = g; Q.splice(i, 1); }
      break;
    }
    op._k = k;
    Q.push(op);
  }
  // f: chỉ đổi các trường này nếu dòng đã có (để không đè thay đổi máy khác vừa làm ở ô khác)
  function ghi(b, r, f) {
    var op = { b: b, k: 'ghi', r: r, u: taoId('o') };
    if (f) op.f = f;
    L.apDung(S, op); day(op); luu(); henDB(1200); veTT();
  }
  function xoa(b, id) { var op = { b: b, k: 'xoa', id: id, u: taoId('o') }; L.apDung(S, op); day(op); luu(); henDB(1200); veTT(); }

  function henDB(ms) { clearTimeout(db.hen); db.hen = setTimeout(dongBo, ms); }

  function goi(url, body, giuKetNoi) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 45000);
    var noiDung = JSON.stringify(body);
    var tuyChon = { method: 'POST', body: noiDung, cache: 'no-store', credentials: 'omit', redirect: 'follow' };
    if (ctrl) tuyChon.signal = ctrl.signal;
    if (giuKetNoi && noiDung.length < 60000) tuyChon.keepalive = true;
    return fetch(url, tuyChon)
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        try { return JSON.parse(txt); } catch (e) {
          return { ok: false, loi: 'HTML', msg: 'Máy chủ không trả lời đúng. Kiểm tra lại link (phải kết thúc bằng /exec) và lúc Triển khai đã chọn "Bất kỳ ai".' };
        }
      })
      .then(function (x) { clearTimeout(t); return x; }, function (e) { clearTimeout(t); throw e; });
  }

  function dauVet(s) {
    return L.BANG.map(function (b) {
      return s[b].map(function (r) { return JSON.stringify(r, Object.keys(r).sort()); }).sort().join('\n');
    }).join('\u0002');
  }

  function goiOp(op) {
    var o = { b: op.b, k: op.k, u: op.u };
    if (op.k === 'xoa') o.id = op.id; else o.r = op.r;
    if (op.f) o.f = op.f;
    return o;
  }
  function dongBo(giuKetNoi) {
    if (!cfg || db.chan || !conLaChu()) return;
    if (db.dang) { db.lai = true; return; }
    clearTimeout(db.hen);
    db.dang = true; db.lai = false; veTT();
    var n = Q.length, phien = db.phien;
    db.guiN = n;
    var moiGui = false;
    for (var i = 0; i < n; i++) if (!Q[i].g) { Q[i].g = 1; moiGui = true; }
    if (moiGui) luu();
    goi(cfg.url, { pin: cfg.pin, ops: Q.slice(0, n).map(goiOp), v: 2 }, giuKetNoi).then(function (res) {
      if (phien !== db.phien || biChiem) return;        // đã ngắt/đổi kết nối, hoặc cửa sổ khác đã nhận việc
      if (!res || !res.ok) {
        db.loi = (res && res.msg) || 'Máy chủ báo lỗi';
        db.maLoi = (res && res.loi) || '';
        if (db.maLoi === 'PIN') {
          db.chan = true;
          db.loi = 'Mã PIN không đúng (có thể vừa đổi). Nhập lại mã PIN.';
          if (hopDangMo()) dongHop();
          ve();
        }
        return;
      }
      var truoc = dauVet(S);
      Q.splice(0, n);
      db.guiN = 0;
      S = L.chuanS(res.data);
      Q.forEach(function (op) { L.apDung(S, op); });
      db.loi = ''; db.maLoi = ''; db.luc = Date.now();
      if (res.sheetUrl) db.sheetUrl = res.sheetUrl;
      luu(); LS.ghi('dd.luc', db.luc); LS.ghi('dd.sheet', db.sheetUrl);
      if (dauVet(S) !== truoc) veLai();
      else if (ui.tab === 'ql') veLai();
    }, function () {
      if (phien !== db.phien) return;
      db.loi = navigator.onLine === false ? 'Mất mạng' : 'Không kết nối được máy chủ';
      db.maLoi = '';
    }).then(function () {
      if (phien !== db.phien) return;
      db.guiN = 0; db.dang = false; veTT();
      if (db.chan || biChiem) return;
      if (db.lai || (Q.length && !db.loi)) henDB(400);
      else if (db.loi) henDB(db.maLoi === 'KHOA' ? 120000 : Q.length ? 20000 : 60000);
    });
  }
  // Bỏ mọi lần đồng bộ đang dở (ngắt / đổi kết nối)
  function phienMoi() { db.phien++; db.dang = false; db.lai = false; db.guiN = 0; clearTimeout(db.hen); }

  // Vẽ lại sau khi đồng bộ, nhưng đợi người dùng gõ xong / nhấc tay / đóng hộp thoại
  function dangGo() {
    var a = document.activeElement;
    return !!a && view.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  }
  function hopDangMo() { return !$('#hop').classList.contains('an'); }
  function veLai() { choVe = true; thuVe(); }
  function thuVe() {
    if (!choVe) return;
    if (dangGo() || ngonTay || hopDangMo()) { setTimeout(thuVe, 400); return; }
    choVe = false;
    ve();
  }
  document.addEventListener('pointerdown', function () { ngonTay = true; }, true);
  ['pointerup', 'pointercancel'].forEach(function (t) {
    document.addEventListener(t, function () { setTimeout(function () { ngonTay = false; }, 250); }, true);
  });

  function veTT() {
    var el = $('#trangThai');
    if (!el) return;
    var cls = '', chu;
    if (db.dang) { cls = 'dang'; chu = 'Đang lưu…'; }
    else if (db.loi && db.maLoi === 'KHOA') { cls = 'loi'; chu = 'Tạm khóa' + (Q.length ? ' · ' + Q.length : ''); }
    else if (db.loi && Q.length) { cls = 'cho'; chu = 'Chờ mạng · ' + Q.length; }
    else if (db.loi) { cls = 'loi'; chu = 'Chưa kết nối'; }
    else if (Q.length) { cls = 'cho'; chu = 'Chờ lưu · ' + Q.length; }
    else chu = 'Đã lưu';
    el.className = cls;
    el.querySelector('span').textContent = chu;
    el.title = db.loi ? db.loi + '. Bấm để thử lại.' : (db.luc ? 'Đồng bộ lúc ' + L.luc(new Date(db.luc)) : '');
  }

  // ------------------------------------------------------------ hộp thoại, thông báo, copy
  var baoHen = null;
  function thongBao(chu, nut, bam) {
    var el = $('#bao'), b = $('#baoNut');
    $('#baoChu').textContent = chu;
    if (nut) { b.textContent = nut; b.classList.remove('an'); b.onclick = function () { an(); bam(); }; }
    else { b.classList.add('an'); b.onclick = null; }
    el.classList.toggle('tren', hopDangMo());
    el.classList.remove('an');
    clearTimeout(baoHen);
    baoHen = setTimeout(an, nut ? 6500 : 3200);
    function an() { el.classList.add('an'); }
  }
  var hopXuLy = null;
  function moHop(html, xuLy) {
    var bao = $('#bao');
    if (!bao.classList.contains('an') && !bao.classList.contains('tren')) bao.classList.add('an');   // thông báo cũ ở đáy sẽ che nút của hộp thoại
    $('#hopND').innerHTML = html;
    $('#hop').classList.remove('an');
    hopXuLy = xuLy || {};
    var o = $('#hopND [autofocus]');
    if (o) setTimeout(function () { o.focus(); if (o.select) o.select(); }, 60);
  }
  function dongHop() { $('#hop').classList.add('an'); $('#hopND').innerHTML = ''; hopXuLy = null; thuVe(); }
  // huy (tùy chọn): việc làm khi bấm Hủy (vd mở lại hộp thoại trước đó)
  function hoi(tieuDe, chu, nutChu, lam, nguy, huy) {
    moHop('<h3>' + esc(tieuDe) + '</h3><p class="mo">' + esc(chu) + '</p><div class="cuoi">' +
      '<button type="button" class="nut" data-hop="' + (huy ? 'huy' : 'dong') + '">Hủy</button>' +
      '<button type="button" class="nut ' + (nguy ? 'do' : 'chinh') + '" data-hop="ok">' + esc(nutChu) + '</button></div>',
      { ok: function () { dongHop(); lam(); }, huy: function () { dongHop(); if (huy) huy(); } });
  }
  $('#hop').addEventListener('click', function (e) {
    if (e.target.id === 'hop') { dongHop(); return; }
    var el = e.target.closest('[data-hop]');
    if (!el) return;
    var a = el.dataset.hop;
    if (a === 'dong') dongHop();
    else if (hopXuLy && hopXuLy[a]) hopXuLy[a](el, e);
  });
  $('#hop').addEventListener('input', function (e) { if (hopXuLy && hopXuLy.nhap) hopXuLy.nhap(e.target, e); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && hopDangMo()) dongHop(); });

  function chepCu(text) {
    var t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.top = '0'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(t);
    return ok;
  }
  function chep(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return chepCu(text); });
    }
    return Promise.resolve(chepCu(text));
  }
  function coChiaSe() { return typeof navigator.share === 'function'; }
  function chiaSe(text) {
    if (!coChiaSe()) return chep(text);
    return navigator.share({ text: text }).then(function () { return true; }, function (e) {
      return e && e.name === 'AbortError' ? false : chep(text);
    });
  }

  // ------------------------------------------------------------ khung
  var TIEU_DE = { dd: 'Điểm danh', hp: 'Học phí', bd: 'Báo điểm', tk: 'Tổng thu', ql: 'Cài đặt' };
  function ve() {
    if (biChiem) { veBiChiem(); return; }
    if (!cfg || urlMoi || db.chan) { veKetNoi(db.chan && !urlMoi ? db.loi : ''); return; }
    luuNav();
    $('#dau').classList.remove('an');
    $('#nav').classList.remove('an');
    $('#tieuDe').textContent = TIEU_DE[ui.tab];
    [].forEach.call(document.querySelectorAll('#nav button'), function (b) { b.classList.toggle('chon', b.dataset.tab === ui.tab); });
    ({ dd: veDD, hp: veHP, bd: veBD, tk: veTK, ql: veQL })[ui.tab]();
    veTT();
  }
  $('#nav').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tab]');
    if (!b) return;
    ui.tab = b.dataset.tab; LS.ghi('dd.tab', ui.tab);
    choVe = false;
    ve();
    window.scrollTo(0, 0);
  });
  $('#trangThai').addEventListener('click', function () { db.chan = false; dongBo(); });
  function veBiChiem() {
    $('#dau').classList.add('an');
    $('#nav').classList.add('an');
    view.innerHTML = '<div class="ketnoi"><img class="logo" src="icons/icon-192.png" alt="">' +
      '<h2>App đang mở ở cửa sổ khác</h2><p class="mo" style="text-align:center;margin-top:4px">Để không ghi đè dữ liệu của nhau, mỗi lúc chỉ dùng app ở một cửa sổ. ' +
      'Cửa sổ này đã ngừng lưu.</p><button type="button" class="nut chinh rong" style="margin-top:12px" data-act="dungODay">Dùng ở cửa sổ này</button></div>';
  }

  function doanLop(ds, chon, act, coTatCa) {
    var h = '<div class="doan">';
    if (coTatCa) h += '<button type="button" data-act="' + act + '" data-id="" class="' + (!chon ? 'chon' : '') + '">Tất cả</button>';
    ds.forEach(function (l) {
      h += '<button type="button" data-act="' + act + '" data-id="' + esc(l.id) + '" class="' + (l.id === chon ? 'chon' : '') + '">' + esc(l.ten) + '</button>';
    });
    return h + '</div>';
  }

  // ============================================================ ĐIỂM DANH
  function dsBuoi(lopId, ngay) {
    var ids = {}, trong = [], khach = [];
    S.hs.forEach(function (h) { if (h.lopId === lopId && !h.nghiHoc) { ids[h.id] = 1; trong.push(h); } });
    S.dd.forEach(function (r) {
      if (r.ngay !== ngay || r.lopId !== lopId || ids[r.hsId]) return;
      ids[r.hsId] = 1;
      khach.push(L.timHs(S, r.hsId) || { id: r.hsId, ten: '(học sinh đã xóa)', lopId: '' });
    });
    return L.xepHs(S, trong).concat(khach.sort(function (a, b) { return String(a.ten).localeCompare(String(b.ten), 'vi'); }));
  }
  // Giá một buổi: buổi đã có người điểm danh thì theo giá đã ghi của buổi đó, chưa có thì theo giá lớp hiện tại
  function giaBuoi(ngay, lopId) {
    var dem = {}, tot = null;
    S.dd.forEach(function (r) {
      if (r.ngay !== ngay || r.lopId !== lopId) return;
      var g = Number(r.hocPhi) || 0;
      if (g <= 0) return;                 // buổi "không tính tiền" của một em không phải giá của buổi
      dem[g] = (dem[g] || 0) + 1;
      if (tot === null || dem[g] > dem[tot]) tot = g;
    });
    if (tot !== null) return tot;
    var lop = L.timLop(S, lopId);
    return lop ? Number(lop.hocPhi) || 0 : 0;
  }
  // mỗi hàng mang sẵn ngày + lớp của nó: thao tác chậm (gõ điểm, qua nửa đêm) vẫn ghi đúng buổi
  function hangHtml(hs, lopId, ngay) {
    var r = timDD(ngay, lopId, hs.id), chiDiem = L.khongTinhTien(r);
    var co = !!(r && r.coMat) && !chiDiem, vg = !!(r && !r.coMat);
    var phu = [hs.lopId !== lopId ? 'Học ghép / học bù' : '', chiDiem ? 'Chỉ có điểm, chưa điểm danh' : ''].filter(Boolean).join(' · ');
    return '<div class="hs" data-hs="' + esc(hs.id) + '" data-ngay="' + esc(ngay) + '" data-lop="' + esc(lopId) + '"><div class="ten"><b>' + esc(hs.ten) + '</b>' +
      (phu ? '<small>' + phu + '</small>' : '') + '</div>' +
      '<div class="dd2"><button type="button" class="co' + (co ? ' chon' : '') + '" data-act="coMat" aria-label="Có mặt" aria-pressed="' + co + '">✓</button>' +
      '<button type="button" class="vang' + (vg ? ' chon' : '') + '" data-act="vang" aria-label="Vắng" aria-pressed="' + vg + '">✕</button></div>' +
      '<input class="o-diem" data-doi="diem" inputmode="decimal" enterkeyhint="next" autocomplete="off" placeholder="Điểm" aria-label="Điểm của ' + esc(hs.ten) + '" value="' +
      esc(r && r.diem !== null && r.diem !== undefined && r.diem !== '' ? L.inDiem(r.diem) : '') + '"' + (vg ? ' disabled' : '') + '>' +
      '</div>';
  }
  function tomTatHtml(lopId, ngay) {
    var ds = dsBuoi(lopId, ngay), co = 0, vg = 0, chua = 0, diem = 0;
    ds.forEach(function (hs) {
      var r = timDD(ngay, lopId, hs.id);
      if (!r || L.khongTinhTien(r)) chua++; else if (r.coMat) { co++; if (r.diem !== null && r.diem !== undefined && r.diem !== '') diem++; } else vg++;
    });
    var h = '<span class="chip co">Có mặt ' + co + '</span><span class="chip vang">Vắng ' + vg + '</span>';
    if (chua) h += '<span class="chip cam">Chưa điểm danh ' + chua + '</span>';
    if (co) h += '<span class="chip xanh">Có điểm ' + diem + '/' + co + '</span>';
    if (chua) h += '<button type="button" class="nut nho chinh" data-act="caLop" style="margin-left:auto">✓ Cả lớp có mặt</button>';
    return h;
  }
  function thanhNgay(lopId) {
    var hn = L.homNay(), n = ui.ngay;
    var nhan = n === hn ? 'Hôm nay' : n === L.congNgay(hn, -1) ? 'Hôm qua' : n === L.congNgay(hn, 1) ? 'Ngày mai' : '';
    return '<div class="ngay"><button type="button" class="nut-tron" data-act="ngayTruoc" aria-label="Ngày trước">‹</button>' +
      '<div class="giua"><b>' + L.thuDai(n) + ', ' + L.dmy(n) + '</b><span>' + (nhan ? nhan + ' · ' : '') + L.tien(giaBuoi(n, lopId)) + '/buổi</span>' +
      '<input type="date" data-doi="chonNgay" data-act="moLich" value="' + n + '" aria-label="Chọn ngày"></div>' +
      '<button type="button" class="nut-tron" data-act="ngaySau" aria-label="Ngày sau">›</button></div>';
  }
  function veDD() {
    var ds = L.lopDangDay(S);
    if (!ds.length) { view.innerHTML = '<div class="trong-rong">Chưa có lớp nào.<br>Vào <b>Cài đặt</b> để thêm lớp.</div>'; return; }
    var lopId = lopHienTai(), ngay = ui.ngay;
    var hsDs = dsBuoi(lopId, ngay);
    var coBuoi = S.dd.some(function (r) { return r.ngay === ngay && r.lopId === lopId; });
    var h = ds.length > 1 ? doanLop(ds, lopId, 'chonLop') : '';
    h += thanhNgay(lopId);
    if (ngay !== L.homNay()) h += '<div style="text-align:center;margin-bottom:4px"><button type="button" class="nut nho nhat" data-act="veHomNay">Về hôm nay</button></div>';
    h += '<div class="tomtat" id="tomTat">' + tomTatHtml(lopId, ngay) + '</div>';
    if (!hsDs.length) h += '<div class="trong-rong">Lớp này chưa có học sinh.<br>Vào <b>Cài đặt</b> để thêm.</div>';
    else h += '<div class="ds" id="dsDD">' + hsDs.map(function (hs) { return hangHtml(hs, lopId, ngay); }).join('') + '</div>';
    h += '<p class="mo nho" style="margin:8px 2px">Bấm ✓ là có mặt (tính tiền buổi này), ✕ là vắng (không tính tiền). Gõ điểm là tự tính có mặt. Bấm lại nút đang chọn để bỏ.</p>';
    h += '<div class="hang" style="margin-top:6px"><button type="button" class="nut nho nhat" data-act="themKhach">+ Thêm em lớp khác (học bù)</button>' +
      (coBuoi ? '<button type="button" class="nut nho do" data-act="xoaBuoi">Xóa buổi này</button>' : '') + '</div>';
    var ngays = {};
    S.dd.forEach(function (r) { if (r.lopId === lopId) ngays[r.ngay] = 1; });
    var gan = Object.keys(ngays).sort().reverse().slice(0, 10);
    if (gan.length) {
      h += '<div class="the"><h2>Các buổi đã điểm danh</h2><div class="ganDay">' + gan.map(function (n) {
        return '<button type="button" data-act="denNgay" data-ngay="' + n + '" class="' + (n === ui.ngay ? 'chon' : '') + '">' + L.thu(n) + ' ' + L.dm(n) + '</button>';
      }).join('') + '</div></div>';
    }
    view.innerHTML = h;
  }
  function hangCua(el) {
    var h = el.closest('.hs');
    return h ? { el: h, hsId: h.dataset.hs, ngay: h.dataset.ngay, lopId: h.dataset.lop } : null;
  }
  function capNhatHang(ngay, lopId, hsId) {
    var el = null;
    [].some.call(view.querySelectorAll('.hs'), function (x) {
      if (x.dataset.hs === hsId && x.dataset.ngay === ngay && x.dataset.lop === lopId) { el = x; return true; }
      return false;
    });
    if (!el) return;            // màn hình đang hiện buổi khác: lần vẽ lại sau sẽ đúng
    var hs = L.timHs(S, hsId) || { id: hsId, ten: '(học sinh đã xóa)', lopId: '' };
    var o = el.querySelector('.o-diem'), dangSua = o && document.activeElement === o;
    if (dangSua) {   // giữ nguyên ô đang gõ, chỉ đổi nút
      var r = timDD(ngay, lopId, hsId), co = !!(r && r.coMat) && !L.khongTinhTien(r), vg = !!(r && !r.coMat);
      el.querySelector('.dd2 .co').classList.toggle('chon', co);
      el.querySelector('.dd2 .vang').classList.toggle('chon', vg);
    } else {
      el.outerHTML = hangHtml(hs, lopId, ngay);
    }
    var tt = $('#tomTat');
    if (tt) tt.innerHTML = tomTatHtml(lopId, ngay);
  }
  function dongDD(ngay, lopId, hsId, them) {
    var cu = timDD(ngay, lopId, hsId);
    var r = {
      ngay: ngay, lopId: lopId, hsId: hsId, coMat: true, diem: null,
      hocPhi: cu ? cu.hocPhi : giaBuoi(ngay, lopId), capNhat: L.luc()
    };
    if (cu) { r.coMat = cu.coMat; r.diem = cu.diem === undefined ? null : cu.diem; }
    return Object.assign(r, them || {});
  }
  function hoanTacDD(cu, k) {
    return function () {
      if (cu) ghi('dd', Object.assign({}, cu));
      else xoa('dd', k);
      ve();
    };
  }
  function datDiem(input, baoLoi) {
    var h = hangCua(input);
    if (!h) return;
    var p = L.docDiem(input.value);
    if (!p.ok) {
      if (baoLoi) { input.classList.add('sai'); thongBao('Điểm phải là số từ 0 đến 10, ví dụ 8 hoặc 8,5'); }
      return;
    }
    input.classList.remove('sai');
    delete input.dataset.sua;
    var cu = timDD(h.ngay, h.lopId, h.hsId);
    var cuDiem = cu && cu.diem !== undefined && cu.diem !== '' ? cu.diem : null;
    if (p.val === null) {
      if (cu && L.khongTinhTien(cu)) {
        // "chỉ có điểm" mà xóa điểm thì không còn gì: bỏ hẳn dòng
        var cuSao = Object.assign({}, cu), hs = L.timHs(S, h.hsId);
        xoa('dd', cu.key);
        thongBao('Đã xóa điểm ' + (cuDiem !== null ? L.inDiem(cuDiem) + ' ' : '') + 'của ' + (hs ? hs.ten : ''), 'Hoàn tác', hoanTacDD(cuSao, cu.key));
      } else if (cu && cuDiem !== null) ghi('dd', dongDD(h.ngay, h.lopId, h.hsId, { diem: null }), ['diem']);
    } else if (!cu || !cu.coMat || cuDiem !== p.val) {
      ghi('dd', dongDD(h.ngay, h.lopId, h.hsId, { coMat: true, diem: p.val }), ['coMat', 'diem']);
    }
    if (baoLoi) input.value = p.val === null ? '' : L.inDiem(p.val);
    capNhatHang(h.ngay, h.lopId, h.hsId);
  }

  // ============================================================ HỌC PHÍ
  function thanhThang() {
    return '<div class="ngay"><button type="button" class="nut-tron" data-act="thangTruoc" aria-label="Tháng trước">‹</button>' +
      '<div class="giua"><b>Tháng ' + L.my(ui.thang) + '</b><span>' + (ui.thang === L.homNay().slice(0, 7) ? 'Tháng này' : 'Bấm để chọn tháng') + '</span>' +
      '<input type="month" data-doi="chonThang" data-act="moLich" value="' + ui.thang + '" aria-label="Chọn tháng"></div>' +
      '<button type="button" class="nut-tron" data-act="thangSau" aria-label="Tháng sau">›</button></div>';
  }
  function dsHocPhi() {
    var ym = ui.thang, loc = ui.lopHp;
    return L.xepHs(S).map(function (hs) { return { hs: hs, h: L.hocPhiThang(S, hs.id, ym) }; })
      .filter(function (x) {
        if (loc && x.hs.lopId !== loc) return false;
        return !x.hs.nghiHoc || x.h.phi || x.h.cacLan.length || x.h.conLai > 0 || x.h.vang.length;
      });
  }
  function tongTien(ds) { var t = 0; ds.forEach(function (p) { t += Number(p.soTien) || 0; }); return t; }
  function veHP() {
    var ds = L.lopDangDay(S);
    if (ui.lopHp && !ds.some(function (l) { return l.id === ui.lopHp; })) ui.lopHp = '';
    var cu = L.laThangCu(ui.thang, L.homNay());
    var ls = dsHocPhi(), ps = 0, thu = 0, con = 0;
    ls.forEach(function (x) { ps += x.h.phi; thu += tongTien(x.h.cacLan); if (x.h.conLai > 0) con += x.h.conLai; });
    var h = thanhThang();
    if (ds.length > 1) h += doanLop(ds, ui.lopHp, 'locHp', true);
    h += '<div class="the"><div class="luoi3"><div><small>Học phí tháng</small><b>' + L.tien(ps) + '</b></div>' +
      '<div><small>Thu trong tháng</small><b>' + L.tien(thu) + '</b></div><div><small>Còn phải thu</small><b style="color:var(--vang)">' + L.tien(con) + '</b></div></div>' +
      '<p class="mo nho" style="margin:8px 0 0">Tiền phụ huynh đóng được trừ vào buổi học cũ nhất còn nợ trước. "Còn phải thu" gồm cả nợ các tháng trước.</p></div>';
    if (!ls.length) h += '<div class="trong-rong">Chưa có học sinh nào.</div>';
    var lopTen = {};
    S.lop.forEach(function (l) { lopTen[l.id] = l.ten; });
    ls.forEach(function (x) {
      var hs = x.hs, hp = x.h, tt = L.trangThaiPhi(hp, cu);
      var thongTin = [];
      if (lopTen[hs.lopId]) thongTin.push(lopTen[hs.lopId]);
      thongTin.push(hp.soBuoi + ' buổi có mặt');
      if (hp.vang.length) thongTin.push('vắng ' + hp.vang.length);
      h += '<div class="the-hs" data-hs="' + esc(hs.id) + '"><div class="dau" data-act="chiTietHP" style="cursor:pointer"><b>' + esc(hs.ten) + '</b><span class="nhan ' + tt.loai + '">' + esc(tt.chu) + '</span></div>' +
        '<div class="dong mo">' + esc(thongTin.join(' · ')) + '</div>' +
        (hp.soBuoi ? '<div class="dong">Học phí: ' + L.dienGiaiPhi(hp.coMat) + '</div>' : '');
      var ph = [], c = L.chiTietPhi(hp, cu);
      if (c.noTruoc > 0) ph.push('Nợ trước: <b>' + L.tien(c.noTruoc) + '</b>');
      if (c.duTruoc > 0) ph.push('Dư trước: ' + L.tien(c.duTruoc));
      if (c.daDong > 0) ph.push('Đã đóng: ' + L.tien(c.daDong));
      if (ph.length) h += '<div class="dong">' + ph.join(' · ') + '</div>';
      h += '<div class="nuts"><button type="button" class="nut nho" data-act="chepHP">Copy tin nhắn</button>' +
        (coChiaSe() ? '<button type="button" class="nut nho" data-act="guiHP">Gửi…</button>' : '') +
        '<button type="button" class="nut nho ' + (hp.conLai > 0 ? 'chinh' : '') + '" data-act="dongTien">' + (hp.conLai > 0 ? 'Ghi đã đóng' : 'Ghi đóng thêm') + '</button></div></div>';
    });
    view.innerHTML = h;
  }
  function moDongTien(hsId) {
    var hs = L.timHs(S, hsId);
    if (!hs) return;
    var ym = ui.thang, hp = L.hocPhiThang(S, hsId, ym);
    var goiY = hp.conLai > 0 ? hp.conLai : 0;
    moHop('<h3>Ghi đóng tiền · ' + esc(hs.ten) + '</h3>' +
      '<p class="mo nho" style="margin:0">' + (hp.conLai > 0 ? 'Đang còn ' + L.tien(hp.conLai) + ' (tính hết tháng ' + L.my(ym) + '). ' : '') +
      'Tiền đóng tự trừ vào buổi cũ nhất còn nợ trước.</p>' +
      '<label class="nhan-o" for="oTien">Số tiền</label><input class="o" id="oTien" inputmode="numeric" autocomplete="off" value="' + (goiY ? L.so(goiY) : '') + '" autofocus>' +
      '<div class="mo nho" id="xemTien" style="margin-top:4px">' + (goiY ? '= ' + L.tien(goiY) : '') + '</div>' +
      '<label class="nhan-o" for="oNgayDong">Ngày đóng</label><input class="o" type="date" id="oNgayDong" value="' + L.homNay() + '">' +
      '<label class="nhan-o" for="oGhiChu">Ghi chú (không bắt buộc)</label><input class="o" id="oGhiChu" placeholder="vd: chuyển khoản, tiền mặt" autocomplete="off">' +
      '<div class="loi-chu" id="oLoi"></div>' +
      '<div class="cuoi"><button type="button" class="nut" data-hop="dong">Hủy</button><button type="button" class="nut chinh" data-hop="luu">Lưu</button></div>', {
      nhap: function (el) {
        if (el.id === 'oTien') { var n = L.docTien(el.value); $('#xemTien').textContent = n ? '= ' + L.tien(n) : ''; }
      },
      luu: function () {
        var n = L.docTien($('#oTien').value), ngay = $('#oNgayDong').value;
        if (!n) { $('#oLoi').textContent = 'Nhập số tiền.'; return; }
        if (!L.laNgay(ngay)) { $('#oLoi').textContent = 'Chọn ngày đóng.'; return; }
        var r = { id: taoId('T'), ngay: ngay, hsId: hsId, soTien: n, thang: ym, ghiChu: $('#oGhiChu').value.trim() };
        ghi('dt', r);
        dongHop(); ve();
        thongBao('Đã ghi ' + hs.ten + ' đóng ' + L.tien(n), 'Hoàn tác', function () { xoa('dt', r.id); ve(); });
      }
    });
  }
  function moChiTietHP(hsId) {
    var hs = L.timHs(S, hsId);
    if (!hs) return;
    var ym = ui.thang, hp = L.hocPhiThang(S, hsId, ym), cd = L.caiDat(S), hn = L.homNay(), cu = L.laThangCu(ym, hn);
    var buoi = hp.coMat.concat(hp.vang, hp.khongTinh).sort(function (a, b) { return a.ngay < b.ngay ? -1 : a.ngay > b.ngay ? 1 : a.lopId < b.lopId ? -1 : 1; });
    var h = '<h3 data-chitiet="' + esc(hs.id) + '">' + esc(hs.ten) + ' · tháng ' + L.my(ym) + '</h3>';
    var c = L.chiTietPhi(hp, cu), tt = [['Học phí tháng này', L.tien(hp.phi)]];
    if (c.noTruoc > 0) tt.push(['Nợ các tháng trước', L.tien(c.noTruoc)]);
    if (c.duTruoc > 0) tt.push(['Tiền dư từ trước', '−' + L.tien(c.duTruoc)]);
    if (c.daDong > 0) tt.push([cu ? 'Đã đóng' : 'Đã đóng từ đầu tháng', '−' + L.tien(c.daDong)]);
    if (hp.conLai > 0) tt.push(['<b>Còn phải đóng</b>', '<b style="color:var(--vang)">' + L.tien(hp.conLai) + '</b>']);
    else if (c.du) tt.push(['<b>Đang dư</b> (trừ vào các tháng sau)', '<b>' + L.tien(c.du) + '</b>']);
    else tt.push([hp.phi ? '<b>Đã đóng đủ</b>' : 'Không phát sinh học phí', '']);
    h += '<table class="chi-tiet">' + tt.map(function (x) { return '<tr><td>' + x[0] + '</td><td></td><td>' + x[1] + '</td></tr>'; }).join('') + '</table>';
    h += '<h3 style="margin-top:16px;font-size:16px">Các buổi trong tháng</h3>';
    h += '<table class="chi-tiet">' + (buoi.length ? buoi.map(function (r) {
      var lop = L.timLop(S, r.lopId), kt = L.khongTinhTien(r);
      return '<tr><td>' + L.thu(r.ngay) + ' ' + L.dm(r.ngay) + (r.lopId !== hs.lopId && lop ? ' <span class="mo">(' + esc(lop.ten) + ')</span>' : '') + '</td><td>' +
        (kt ? (coDiem(r) ? L.inDiem(r.diem) + ' điểm' : '') + '<br><span class="mo">Chỉ có điểm, không tính buổi</span>'
          : r.coMat ? 'Có mặt' + (coDiem(r) ? ' · ' + L.inDiem(r.diem) + ' điểm' : '') : '<span style="color:var(--vang)">Vắng</span>') +
        '</td><td style="text-align:right;white-space:nowrap">' + (r.coMat && !kt ? L.tien(r.hocPhi) : '0đ') + '</td><td style="width:1%;white-space:nowrap">' +
        (kt ? '<button type="button" class="nut nho" data-hop="tinhLai" data-key="' + esc(r.key) + '">Tính buổi</button>'
          : '<button type="button" class="nut nho do" data-hop="boBuoi" data-key="' + esc(r.key) + '" aria-label="Bỏ buổi ' + L.dm(r.ngay) + '">✕</button>') +
        '</td></tr>';
    }).join('') : '<tr><td class="mo">Chưa có buổi nào trong tháng</td><td></td><td></td></tr>') + '</table>';
    if (buoi.length) h += '<p class="mo nho" style="margin:4px 0 0">Bấm ✕ để bỏ một buổi khỏi học phí. Buổi có điểm thì vẫn giữ điểm để báo điểm. Bấm "Tính buổi" để tính lại là có mặt.</p>';
    h += '<h3 style="margin-top:16px;font-size:16px">Các lần đóng tiền (tất cả)</h3>';
    var cacLan = hp.tatCa.slice().reverse();
    h += '<table class="chi-tiet">' + (cacLan.length ? cacLan.map(function (p) {
      return '<tr><td>' + (L.laNgay(p.ngay) ? L.dmy(p.ngay) : esc(p.ngay)) + (p.ghiChu ? ' <span class="mo">· ' + esc(p.ghiChu) + '</span>' : '') + '</td><td>' + L.tien(p.soTien) +
        '</td><td><button type="button" class="nut nho do" data-hop="xoaTien" data-id="' + esc(p.id) + '">Xóa</button></td></tr>';
    }).join('') : '<tr><td class="mo">Chưa ghi khoản nào</td><td></td><td></td></tr>') + '</table>';
    if (cacLan.length) h += '<p class="mo nho" style="margin:4px 0 0">Tổng đã đóng: ' + L.tien(hp.tongDong) + '. Tiền đóng được trừ vào buổi cũ nhất còn nợ trước.</p>';
    h += '<label class="nhan-o">Tin nhắn sẽ gửi</label><textarea class="o" readonly rows="13" style="font-size:14px">' + esc(L.tinHocPhi(S, hs, ym, cd, hn)) + '</textarea>';
    h += '<div class="cuoi"><button type="button" class="nut" data-hop="dong">Đóng</button><button type="button" class="nut chinh" data-hop="chep">Copy tin nhắn</button></div>';
    function moLai() { moChiTietHP(hsId); }
    moHop(h, {
      boBuoi: function (el) {
        var r = timDDKey(el.dataset.key);
        if (!r) return;
        var cu = Object.assign({}, r), ngay = L.thu(r.ngay) + ' ' + L.dm(r.ngay);
        if (coDiem(r)) {
          // có điểm: giữ dòng điểm danh và điểm, chỉ đổi học phí buổi đó thành 0đ
          hoi('Bỏ buổi ' + ngay + ' khỏi học phí?', 'Buổi này của ' + hs.ten + ' không tính tiền và không tính là có mặt. Điểm ' + L.inDiem(r.diem) + ' vẫn giữ để báo điểm.', 'Bỏ buổi', function () {
            ghi('dd', Object.assign({}, r, { hocPhi: 0, capNhat: L.luc() }), ['hocPhi']); ve(); moLai();
            thongBao('Đã bỏ buổi ' + L.dm(cu.ngay) + ', giữ điểm', 'Hoàn tác', function () {
              var x = timDDKey(cu.key);
              if (x) ghi('dd', Object.assign({}, x, { hocPhi: cu.hocPhi, capNhat: L.luc() }), ['hocPhi']);
              else ghi('dd', cu);
              ve(); veLaiChiTiet(hsId);
            });
          }, true, moLai);
        } else {
          hoi('Xóa buổi ' + ngay + ' của ' + hs.ten + '?', r.coMat ? 'Buổi này sẽ không tính học phí, như chưa điểm danh.' : 'Bỏ ghi vắng ngày này.', 'Xóa buổi', function () {
            xoa('dd', cu.key); ve(); moLai();
            thongBao('Đã xóa buổi ' + L.dm(cu.ngay), 'Hoàn tác', function () { ghi('dd', cu); ve(); veLaiChiTiet(hsId); });
          }, true, moLai);
        }
      },
      tinhLai: function (el) {
        var r = timDDKey(el.dataset.key);
        if (!r) return;
        ghi('dd', Object.assign({}, r, { hocPhi: giaBuoi(r.ngay, r.lopId), capNhat: L.luc() }), ['hocPhi']); ve(); moLai();
        thongBao('Đã tính buổi ' + L.dm(r.ngay) + ' là có mặt');
      },
      xoaTien: function (el) {
        var id = el.dataset.id, p = S.dt.filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        hoi('Xóa khoản đóng tiền?', L.dmy(p.ngay) + ' · ' + L.tien(p.soTien) + ' của ' + hs.ten, 'Xóa', function () {
          var cu = Object.assign({}, p);
          xoa('dt', id); ve();
          thongBao('Đã xóa khoản ' + L.tien(cu.soTien), 'Hoàn tác', function () { ghi('dt', cu); ve(); });
        }, true);
      },
      chep: function () { chep(L.tinHocPhi(S, hs, ym, L.caiDat(S), L.homNay())).then(function (ok) { thongBao(ok ? 'Đã copy tin nhắn của ' + hs.ten : 'Không copy được, hãy giữ ngón tay trên ô để copy'); }); }
    });
  }

  // ============================================================ BÁO ĐIỂM
  // Khoảng báo điểm của một em. Tự động (ui.tu rỗng): mỗi em từ ngày sau lần báo trước của chính em đó đến hôm nay.
  // Chọn tay (7 ngày / 14 ngày / tháng này / sửa ngày): cả lớp dùng chung một khoảng.
  function khoangHs(hsId) {
    if (ui.tu && ui.den) return { tu: ui.tu, den: ui.den };
    return L.khoangBaoHs(S, hsId, L.homNay());
  }
  // Điểm từ mới: mỗi buổi có mặt một ô nhỏ để gõ điểm (lưu lên Sheets, bảng Cài đặt, khóa tm:<HS>:<ngày>).
  // Ngày bắt đầu chỉ nhớ trên máy, mặc định là đầu khoảng báo điểm.
  function tmTuCua(hsId, kh) { return tuMoi[hsId] || kh.tu; }
  function oTuMoi(hsId, tu, den) {
    var b = L.buoiTuMoi(S, hsId, tu, den, L.caiDat(S));
    if (!b.length) return '<span class="mo nho">Từ ' + L.dm(tu) + ' chưa có buổi học nào</span>';
    return b.map(function (x) {
      return x.coMat
        ? '<label class="tm-o"><span>' + L.dm(x.ngay) + '</span><input data-doi="tmO" data-ngay="' + x.ngay + '" value="' + esc(x.diem) + '" placeholder="–" autocomplete="off" aria-label="Điểm từ mới ngày ' + L.dm(x.ngay) + '"></label>'
        : '<span class="tm-o nghi"><span>' + L.dm(x.ngay) + '</span><b>nghỉ</b></span>';
    }).join('');
  }
  function doiNgayTuMoi(el) {
    var c = el.closest('[data-hs]');
    if (!c || !L.laNgay(el.value)) return;
    var id = c.dataset.hs, kh = khoangHs(id);
    tuMoi[id] = el.value;
    var o = c.querySelector('.tm-ds');
    if (o) o.innerHTML = oTuMoi(id, el.value, kh.den);
  }
  function luuTuMoi(el) {
    var c = el.closest('[data-hs]');
    if (!c || !L.laNgay(el.dataset.ngay)) return;
    var key = L.khoaTuMoi(c.dataset.hs, el.dataset.ngay), v = el.value.trim();
    if (v !== String(L.caiDat(S)[key] || '').trim()) ghi('cd', { key: key, val: v });
  }
  function daBao(hsId, kh) {
    return S.bd.filter(function (b) { return b.hsId === hsId && b.tuNgay === kh.tu && b.denNgay === kh.den; })[0] || null;
  }
  function veBD() {
    var ds = L.lopDangDay(S);
    if (!ds.length) { view.innerHTML = '<div class="trong-rong">Chưa có lớp nào.</div>'; return; }
    if (!ds.some(function (l) { return l.id === ui.lopBd; })) ui.lopBd = lopHienTai();
    var lopId = ui.lopBd, tay = !!(ui.tu && ui.den), hn = L.homNay();
    var cd = L.caiDat(S);
    var dangChon = !tay ? 'lanTruoc' : ui.den !== hn ? '' : ui.tu === L.congNgay(hn, -6) ? '7' : ui.tu === L.congNgay(hn, -13) ? '14' : ui.tu === hn.slice(0, 7) + '-01' ? 'thang' : '';
    var chip = function (k, chu) { return '<button type="button" data-act="khoangBD" data-k="' + k + '" class="' + (dangChon === k ? 'chon' : '') + '">' + chu + '</button>'; };
    var h = ds.length > 1 ? doanLop(ds, lopId, 'chonLopBd') : '';
    h += '<div class="the"><div class="ganDay" style="flex-wrap:wrap">' + chip('lanTruoc', 'Từ lần báo trước') + chip('7', '7 ngày') + chip('14', '14 ngày') + chip('thang', 'Tháng này') + '</div>';
    if (tay) {
      h += '<div class="khoang" style="margin-top:8px"><div><label class="nhan-o" for="bdTu" style="margin-top:0">Từ ngày</label><input class="o" type="date" id="bdTu" data-doi="bdTu" value="' + ui.tu + '"></div>' +
        '<div><label class="nhan-o" for="bdDen" style="margin-top:0">Đến ngày</label><input class="o" type="date" id="bdDen" data-doi="bdDen" value="' + ui.den + '"></div></div>';
    } else {
      h += '<p class="mo nho" style="margin:8px 0 0">Mỗi em tính từ ngày sau lần báo trước của em đó đến hôm nay (chưa báo lần nào thì từ đầu tháng). Muốn chọn khoảng khác thì bấm 7 ngày, 14 ngày hoặc Tháng này rồi sửa ngày.</p>';
    }
    h += '</div>';
    if (tay && ui.tu > ui.den) h += '<div class="trong-rong">"Từ ngày" đang sau "Đến ngày". Sửa lại ngày để gửi.</div>';
    var hsDs = L.xepHs(S, S.hs.filter(function (x) { return x.lopId === lopId && !x.nghiHoc; }));
    if (!hsDs.length) h += '<div class="trong-rong">Lớp này chưa có học sinh.</div>';
    hsDs.forEach(function (hs) {
      var kh = khoangHs(hs.id), sai = kh.tu > kh.den;
      var k = sai ? { rows: [], tb: null } : L.diemKhoang(S, hs.id, kh.tu, kh.den);
      var guiRoi = sai ? null : daBao(hs.id, kh), truoc = L.lanBaoCuoi(S, hs.id);
      h += '<div class="the-hs" data-hs="' + esc(hs.id) + '"><div class="dau"><b>' + esc(hs.ten) + '</b>' +
        (k.tb !== null ? '<span class="nhan xong">TB ' + L.inDiem(k.tb) + '</span>' : '<span class="nhan trong">Chưa có điểm</span>') + '</div>';
      if (!tay) h += '<div class="dong mo">' + L.khoangNgay(kh.tu, kh.den) + '</div>';
      h += '<div class="diem-ds">' + (k.rows.length ? k.rows.map(function (r) {
        var kq = !r.coMat ? 'vắng' : (r.diem !== null && r.diem !== undefined && r.diem !== '' ? L.inDiem(r.diem) : '–');
        return '<span' + (!r.coMat ? ' class="v"' : '') + '>' + L.dm(r.ngay) + ': <b>' + kq + '</b></span>';
      }).join('') : '<span class="mo">Không có buổi nào trong khoảng này</span>') + '</div>';
      var tmTu = tmTuCua(hs.id, kh);
      h += '<div class="tm-dau"><span>Từ mới – từ ngày</span><input class="o" type="date" data-doi="tmTu" aria-label="Điểm từ mới tính từ ngày" value="' + esc(tmTu) + '"></div>' +
        '<div class="tm-ds">' + oTuMoi(hs.id, tmTu, kh.den) + '</div>';
      h += '<textarea class="o" data-doi="nhanXet" rows="1" placeholder="Nhận xét (không bắt buộc)" style="margin-top:8px">' + esc(nhanXet[hs.id] || '') + '</textarea>';
      h += '<div class="nuts"><button type="button" class="nut nho ' + (guiRoi ? '' : 'chinh') + '" data-act="chepBD"' + (sai ? ' disabled' : '') + '>Copy tin nhắn</button>' +
        (coChiaSe() ? '<button type="button" class="nut nho" data-act="guiBD"' + (sai ? ' disabled' : '') + '>Gửi…</button>' : '') + '</div>';
      var luc = guiRoi ? String(guiRoi.luc || '') : '';
      h += '<div class="mo nho" style="margin-top:6px">' + (guiRoi ? '✓ Đã gửi đợt này' + (L.laNgay(luc.slice(0, 10)) ? ' lúc ' + esc(luc.slice(11)) + ' ' + L.dm(luc.slice(0, 10)) : '') :
        truoc ? 'Lần báo trước: ' + L.khoangNgay(truoc.tuNgay, truoc.denNgay) : 'Chưa báo điểm lần nào') + '</div>';
      h += '</div>';
    });
    if (hsDs.length) { var xh = L.xungHoHs(S, '', cd); h += '<p class="mo nho">Xưng hô trong tin nhắn đang là "' + esc(xh.toi) + ' – ' + esc(xh.con) + '", sửa ở <b>Cài đặt › Tin nhắn</b>; em nào khác thì sửa ở nút Sửa của em đó.</p>'; }
    view.innerHTML = h;
  }
  // Ghi "đã gửi đợt này"; trả về mã bản ghi mới (null nếu đợt này đã ghi từ trước)
  function ghiDaBao(hsId, kh) {
    if (daBao(hsId, kh)) return null;
    var id = taoId('B');
    ghi('bd', { id: id, hsId: hsId, tuNgay: kh.tu, denNgay: kh.den, luc: L.luc() });
    return id;
  }
  // Copy chưa chắc đã gửi: cho bỏ đánh dấu, để lần sau khoảng mặc định không bỏ sót các ngày này
  function baoDaGhi(hs, id, chu) {
    if (id) thongBao(chu, 'Chưa gửi', function () { xoa('bd', id); ve(); });
    else thongBao(chu);
  }

  // ============================================================ TỔNG THU
  function veTK() {
    var nam = ui.nam, tk = L.thongKeNam(S, nam), hn = L.homNay();
    var h = '<div class="ngay"><button type="button" class="nut-tron" data-act="namTruoc" aria-label="Năm trước">‹</button>' +
      '<div class="giua"><b>Năm ' + nam + '</b><span>' + (nam === hn.slice(0, 4) ? 'Năm nay' : '') + '</span></div>' +
      '<button type="button" class="nut-tron" data-act="namSau" aria-label="Năm sau">›</button></div>';
    h += '<div class="the"><div class="luoi3"><div><small>Số buổi dạy</small><b>' + tk.soBuoi + '</b></div><div><small>Học phí</small><b>' + L.tien(tk.phatSinh) +
      '</b></div><div><small>Đã thu</small><b>' + L.tien(tk.daThu) + '</b></div></div>';
    var lopIds = Object.keys(tk.theoLop);
    if (lopIds.length) {
      h += '<div style="margin-top:10px">' + lopIds.map(function (id) {
        var l = L.timLop(S, id), x = tk.theoLop[id];
        return '<div class="hang gian nho" style="padding:3px 0"><span>' + esc(l ? l.ten : id) + '</span><span>' + x.soBuoi + ' buổi · ' + L.tien(x.phatSinh) + '</span></div>';
      }).join('') + '</div>';
    }
    h += '</div>';
    var hienDen = nam < hn.slice(0, 4) ? 12 : nam === hn.slice(0, 4) ? +hn.slice(5, 7) : 0;
    var dau = -1;
    tk.thang.forEach(function (t, i) { if (dau < 0 && (t.soBuoi || t.daThu)) dau = i; });
    var rows = dau < 0 ? [] : tk.thang.filter(function (t, i) { return i >= dau && (i < hienDen || t.soBuoi || t.daThu); });
    h += '<div class="the"><h2>Theo tháng</h2>';
    if (!rows.length) h += '<p class="mo">Chưa có số liệu.</p>';
    else {
      h += '<table class="bang"><thead><tr><th>Tháng</th><th>Buổi</th><th>Học phí</th><th>Đã thu</th></tr></thead><tbody>' + rows.map(function (t) {
        var rongT = !t.soBuoi && !t.daThu;
        return '<tr class="' + (rongT ? 'mo' : '') + '"><td>' + L.my(t.ym) + '</td><td>' + t.soBuoi + '</td><td>' + L.so(t.phatSinh) + '</td><td>' + L.so(t.daThu) + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><td>Cả năm</td><td>' + tk.soBuoi + '</td><td>' + L.so(tk.phatSinh) + '</td><td>' + L.so(tk.daThu) + '</td></tr></tfoot></table>';
      h += '<p class="mo nho" style="margin:8px 0 0">"Học phí" là tiền các buổi có mặt trong tháng; "Đã thu" là tiền thực nhận trong tháng (theo ngày đóng).</p>';
    }
    h += '</div>';
    var no = L.dangNo(S, hn.slice(0, 7)), tong = 0;
    no.forEach(function (x) { tong += x.no; });
    h += '<div class="the"><h2>Đang còn nợ (tính đến hôm nay)</h2>';
    if (!no.length) h += '<p class="mo" style="margin:0">Không em nào còn nợ.</p>';
    else {
      h += no.map(function (x) {
        return '<div class="hang gian" style="padding:6px 0;border-bottom:1px solid var(--vien)"><span>' + esc(x.hs.ten) + '</span><b style="color:var(--vang)">' + L.tien(x.no) + '</b></div>';
      }).join('') + '<div class="hang gian" style="padding-top:8px"><b>Tổng</b><b>' + L.tien(tong) + '</b></div>';
    }
    h += '</div>';
    view.innerHTML = h;
  }

  // ============================================================ CÀI ĐẶT
  function linkMayKhac() {
    return location.origin + location.pathname + '#may-chu=' + encodeURIComponent(cfg.url);
  }
  function veQL() {
    var cd = L.caiDat(S), ds = L.lopDangDay(S);
    var h = '<div class="the"><h2>Đồng bộ với Google Sheets</h2>';
    h += '<p class="nho" style="margin:0 0 8px">' + (db.loi ? '<span style="color:var(--vang)">' + esc(db.loi) + '</span>' :
      db.luc ? 'Đồng bộ lần cuối: ' + L.luc(new Date(db.luc)) : 'Chưa đồng bộ') +
      (Q.length ? '<br><b>' + Q.length + ' thay đổi đang chờ gửi lên</b> (sẽ tự gửi khi có mạng)' : '') + '</p>';
    h += '<div class="hang"><button type="button" class="nut nho chinh" data-act="dongBoNgay">Đồng bộ ngay</button>' +
      (db.sheetUrl ? '<a class="nut nho" href="' + esc(db.sheetUrl) + '" target="_blank" rel="noopener">Mở Google Sheets</a>' : '') +
      '<button type="button" class="nut nho" data-act="chepLink">Copy link cho máy khác</button>' +
      '<button type="button" class="nut nho" data-act="chepMayChu">Copy link máy chủ</button></div>';
    h += '<p class="mo nho" style="margin:8px 0 0">Mở "link cho máy khác" trên điện thoại hay máy tính khác rồi nhập mã PIN là dùng chung dữ liệu. ' +
      'Nếu máy kia đã mở app thì dán link đó (hoặc link máy chủ) vào ô "Link máy chủ".</p></div>';

    h += '<div class="the"><h2>Cài app lên điện thoại</h2>';
    if (moiCai) h += '<button type="button" class="nut chinh" data-act="caiApp">Cài app lên máy này</button>';
    h += '<p class="nho" style="margin:8px 0 0"><b>Android (Chrome):</b> bấm ⋮ góc trên › <i>Thêm vào màn hình chính</i> hoặc <i>Cài đặt ứng dụng</i>.<br>' +
      '<b>iPhone (Safari):</b> bấm nút Chia sẻ ⬆ › <i>Thêm vào MH chính</i>.</p></div>';

    h += '<div class="the"><h2>Lớp học</h2><div class="mucds">';
    ds.forEach(function (l) {
      var so = S.hs.filter(function (x) { return x.lopId === l.id && !x.nghiHoc; }).length;
      h += '<div class="muc"><div class="ten"><b>' + esc(l.ten) + '</b><small>' + L.tien(l.hocPhi) + '/buổi · ' + so + ' em</small></div>' +
        '<button type="button" class="nut nho" data-act="suaLop" data-id="' + esc(l.id) + '">Sửa</button></div>';
    });
    h += '</div><button type="button" class="nut nho nhat" style="margin-top:10px" data-act="suaLop" data-id="">+ Thêm lớp</button></div>';

    h += '<div class="the"><h2>Học sinh</h2>';
    var nhom = ds.map(function (l) { return { id: l.id, ten: l.ten }; });
    var coLopKhac = S.hs.some(function (x) { return !ds.some(function (l) { return l.id === x.lopId; }); });
    if (coLopKhac) nhom.push({ id: '__', ten: 'Chưa xếp lớp' });
    var soNghi = S.hs.filter(function (x) { return x.nghiHoc; }).length;
    nhom.forEach(function (g) {
      var hsDs = L.xepHs(S, S.hs.filter(function (x) {
        var dungLop = g.id === '__' ? !ds.some(function (l) { return l.id === x.lopId; }) : x.lopId === g.id;
        return dungLop && (ui.hienNghi || !x.nghiHoc);
      }));
      if (!hsDs.length) return;
      h += '<div class="mo nho" style="margin:10px 0 2px;font-weight:700">' + esc(g.ten) + ' (' + hsDs.length + ')</div><div class="mucds">';
      hsDs.forEach(function (x) {
        var phu = [];
        if (x.sdt) phu.push(esc(x.sdt));
        if (x.nghiHoc) phu.push('Đã nghỉ học');
        h += '<div class="muc"><div class="ten"><b>' + esc(x.ten) + '</b>' + (phu.length ? '<small>' + phu.join(' · ') + '</small>' : '') + '</div>' +
          '<button type="button" class="nut nho" data-act="suaHs" data-id="' + esc(x.id) + '">Sửa</button></div>';
      });
      h += '</div>';
    });
    h += '<div class="hang" style="margin-top:10px"><button type="button" class="nut nho nhat" data-act="suaHs" data-id="">+ Thêm học sinh</button>' +
      (soNghi ? '<button type="button" class="nut nho" data-act="hienNghi">' + (ui.hienNghi ? 'Ẩn em đã nghỉ học' : 'Hiện em đã nghỉ học (' + soNghi + ')') + '</button>' : '') + '</div></div>';

    var xhChung = L.xungHoHs(S, '', cd);
    h += '<div class="the"><h2>Tin nhắn gửi phụ huynh</h2>' +
      '<div class="khoang"><div><label class="nhan-o" for="cdXungHo" style="margin-top:0">Bạn xưng là</label><input class="o" id="cdXungHo" data-doi="cd" data-key="xungHo" placeholder="Cháu" value="' + esc(cd.xungHo) + '" autocomplete="off"></div>' +
      '<div><label class="nhan-o" for="cdGoiCon" style="margin-top:0">Gọi học sinh là</label><input class="o" id="cdGoiCon" data-doi="cd" data-key="goiCon" placeholder="em" value="' + esc(cd.goiCon || '') + '" autocomplete="off"></div></div>' +
      '<p class="mo nho" style="margin:6px 0 0">Xưng hô dùng trong tin báo điểm, dạng: "' + esc(xhChung.toi.charAt(0).toUpperCase() + xhChung.toi.slice(1)) + ' gửi điểm kiểm tra ngày 5/12 của ' + esc(xhChung.con) + ': 9 điểm ạ". Em nào xưng hô khác thì sửa ở nút Sửa của em đó.</p>' +
      '<label class="nhan-o" for="cdChuKy">Ký tên cuối tin nhắn (không bắt buộc)</label><input class="o" id="cdChuKy" data-doi="cd" data-key="chuKy" value="' + esc(cd.chuKy) + '" autocomplete="off">' +
      '<p class="mo nho" style="margin:6px 0 0">Tự lưu khi bạn gõ xong.</p></div>';

    h += '<div class="the"><h2>Sao lưu</h2><p class="nho" style="margin:0 0 8px">Dữ liệu đã nằm trong Google Sheets. Muốn có thêm một bản trên máy thì tải file sao lưu.</p>' +
      '<button type="button" class="nut nho" data-act="taiSaoLuu">Tải file sao lưu</button></div>';
    h += '<div class="the"><h2>Máy này</h2><p class="nho" style="margin:0 0 8px">Ngắt kết nối sẽ xóa dữ liệu trên máy này (dữ liệu trong Google Sheets vẫn còn).</p>' +
      '<button type="button" class="nut nho do" data-act="ngatKetNoi">Ngắt kết nối máy này</button></div>';
    h += '<p class="mo nho" style="text-align:center">Điểm danh – Học phí · phiên bản ' + PHIEN_BAN + '</p>';
    view.innerHTML = h;
  }
  function moSuaLop(id) {
    var l = id ? L.timLop(S, id) : null;
    var so = l ? S.hs.filter(function (x) { return x.lopId === l.id && !x.nghiHoc; }).length : 0;
    var dauThang = L.homNay().slice(0, 7) + '-01';
    moHop('<h3>' + (l ? 'Sửa lớp' : 'Thêm lớp') + '</h3>' +
      '<label class="nhan-o" for="lTen">Tên lớp</label><input class="o" id="lTen" value="' + esc(l ? l.ten : '') + '" autocomplete="off"' + (l ? '' : ' autofocus') + '>' +
      '<label class="nhan-o" for="lGia">Học phí mỗi buổi</label><input class="o" id="lGia" inputmode="numeric" autocomplete="off" value="' + (l ? L.so(l.hocPhi) : '150.000') + '">' +
      '<div class="mo nho" id="lXem" style="margin-top:4px"></div>' +
      (l ? '<label class="chon-o"><input type="checkbox" id="lApDung">' +
        '<span>Áp dụng giá mới cho các buổi đã điểm danh từ ngày <input type="date" id="lTuNgay" value="' + dauThang + '" class="o" style="width:auto;padding:4px 8px;margin-top:4px"></span></label>' +
        '<p class="mo nho" style="margin:6px 0 0">Không đánh dấu thì giá mới chỉ dùng cho các buổi điểm danh từ giờ trở đi.</p>' : '') +
      '<div class="loi-chu" id="lLoi"></div>' +
      '<div class="cuoi">' + (l ? '<button type="button" class="nut do" data-hop="xoa">Xóa lớp</button>' : '<button type="button" class="nut" data-hop="dong">Hủy</button>') +
      '<button type="button" class="nut chinh" data-hop="luu">Lưu</button></div>', {
      nhap: function (el) { if (el.id === 'lGia') { var n = L.docTien(el.value); $('#lXem').textContent = n ? '= ' + L.tien(n) + '/buổi' : ''; } },
      xoa: function () {
        if (so) { $('#lLoi').textContent = 'Lớp còn ' + so + ' em. Chuyển các em sang lớp khác hoặc đánh dấu nghỉ học trước.'; return; }
        hoi('Xóa lớp ' + l.ten + '?', 'Điểm danh cũ của lớp vẫn được giữ để tính học phí.', 'Xóa lớp', function () {
          ghi('lop', Object.assign({}, l, { daXoa: true })); ve();
        }, true);
      },
      luu: function () {
        var ten = $('#lTen').value.trim(), gia = L.docTien($('#lGia').value);
        if (!ten) { $('#lLoi').textContent = 'Nhập tên lớp.'; return; }
        if (gia === null) { $('#lLoi').textContent = 'Nhập học phí mỗi buổi.'; return; }
        var apLai = !!(l && $('#lApDung') && $('#lApDung').checked), tu = apLai ? $('#lTuNgay').value : '';
        if (apLai && !L.laNgay(tu)) { $('#lLoi').textContent = 'Chọn ngày áp dụng.'; return; }
        var r = l ? Object.assign({}, l, { ten: ten, hocPhi: gia }) : { id: taoId('L'), ten: ten, hocPhi: gia, thuTu: maxThuTu(S.lop) + 1, daXoa: false };
        ghi('lop', r);
        var soBuoiDoi = 0;
        if (apLai) {
          S.dd.filter(function (x) { return x.lopId === l.id && x.ngay >= tu && Number(x.hocPhi) !== gia && !L.khongTinhTien(x); }).forEach(function (x) {
            ghi('dd', Object.assign({}, x, { hocPhi: gia, capNhat: L.luc() }), ['hocPhi']); soBuoiDoi++;
          });
        }
        if (!l) ui.lop = r.id;
        dongHop(); ve();
        thongBao(l ? 'Đã lưu ' + ten + (soBuoiDoi ? ', đổi giá ' + soBuoiDoi + ' lượt điểm danh' : '') : 'Đã thêm lớp ' + ten);
      }
    });
  }
  function moSuaHs(id) {
    var x = id ? L.timHs(S, id) : null, ds = L.lopDangDay(S);
    var lopMd = x ? x.lopId : (lopHienTai() || '');
    var coDuLieu = x && (S.dd.some(function (r) { return r.hsId === x.id; }) || S.dt.some(function (p) { return p.hsId === x.id; }));
    var cdHt = L.caiDat(S), xhChung = L.xungHoHs(S, '', cdHt), xhCu = x ? String(cdHt['xh:' + x.id] || '') : '', xhRieng = xhCu.split('|');
    moHop('<h3>' + (x ? 'Sửa học sinh' : 'Thêm học sinh') + '</h3>' +
      '<label class="nhan-o" for="hTen">Họ tên</label><input class="o" id="hTen" value="' + esc(x ? x.ten : '') + '" autocomplete="off"' + (x ? '' : ' autofocus') + '>' +
      '<label class="nhan-o" for="hLop">Lớp</label><select class="o" id="hLop">' + ds.map(function (l) {
        return '<option value="' + esc(l.id) + '"' + (l.id === lopMd ? ' selected' : '') + '>' + esc(l.ten) + '</option>';
      }).join('') + (ds.some(function (l) { return l.id === lopMd; }) ? '' : '<option value="" selected>(chưa xếp lớp)</option>') + '</select>' +
      '<label class="nhan-o" for="hSdt">SĐT phụ huynh (không bắt buộc)</label><input class="o" id="hSdt" type="tel" value="' + esc(x ? x.sdt : '') + '" autocomplete="off">' +
      '<label class="nhan-o" for="hGhi">Ghi chú (không bắt buộc)</label><input class="o" id="hGhi" value="' + esc(x ? x.ghiChu : '') + '" autocomplete="off">' +
      '<div class="khoang" style="margin-top:4px"><div><label class="nhan-o" for="hToi">Bạn xưng là</label><input class="o" id="hToi" placeholder="' + esc(xhChung.toi) + '" value="' + esc(xhRieng[0] || '') + '" autocomplete="off"></div>' +
      '<div><label class="nhan-o" for="hCon">Gọi em này là</label><input class="o" id="hCon" placeholder="' + esc(xhChung.con) + '" value="' + esc(xhRieng[1] || '') + '" autocomplete="off"></div></div>' +
      '<p class="mo nho" style="margin:4px 0 0">Xưng hô trong tin nhắn gửi phụ huynh em này. Để trống thì theo Cài đặt chung (' + esc(xhChung.toi) + ' – ' + esc(xhChung.con) + ').</p>' +
      (x ? '<label class="chon-o"><input type="checkbox" id="hNghi"' + (x.nghiHoc ? ' checked' : '') + '> Đã nghỉ học (ẩn khỏi điểm danh, vẫn giữ học phí cũ)</label>' : '') +
      '<div class="loi-chu" id="hLoi"></div>' +
      '<div class="cuoi">' + (x && !coDuLieu ? '<button type="button" class="nut do" data-hop="xoa">Xóa</button>' : '<button type="button" class="nut" data-hop="dong">Hủy</button>') +
      '<button type="button" class="nut chinh" data-hop="luu">Lưu</button></div>', {
      xoa: function () {
        hoi('Xóa ' + x.ten + '?', 'Em này chưa có điểm danh hay khoản đóng tiền nào.', 'Xóa', function () { xoa('hs', x.id); ve(); }, true);
      },
      luu: function () {
        var ten = $('#hTen').value.trim();
        if (!ten) { $('#hLoi').textContent = 'Nhập họ tên.'; return; }
        var r = x ? Object.assign({}, x) : { id: taoId('H'), ten: '', lopId: '', sdt: '', ghiChu: '', thuTu: maxThuTu(S.hs) + 1, nghiHoc: false };
        r.ten = ten; r.lopId = $('#hLop').value; r.sdt = $('#hSdt').value.trim(); r.ghiChu = $('#hGhi').value.trim();
        if (x) r.nghiHoc = !!$('#hNghi').checked;
        ghi('hs', r);
        var toi = $('#hToi').value.trim().replace(/\|/g, ''), con = $('#hCon').value.trim().replace(/\|/g, '');
        var xhMoi = toi || con ? toi + '|' + con : '';
        if (xhMoi !== xhCu) ghi('cd', { key: 'xh:' + r.id, val: xhMoi });
        dongHop(); ve();
        thongBao(x ? 'Đã lưu ' + ten : 'Đã thêm ' + ten);
      }
    });
  }

  // ============================================================ KẾT NỐI
  var MAU_URL = /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec\/?$/;
  function veKetNoi(loi) {
    $('#dau').classList.add('an');
    $('#nav').classList.add('an');
    var url = urlMoi || (cfg ? cfg.url : '');
    view.innerHTML = '<div class="ketnoi"><img class="logo" src="icons/icon-192.png" alt="">' +
      '<h2>Điểm danh – Học phí</h2><p class="mo" style="text-align:center;margin-top:4px">Kết nối với Google Sheets của bạn (mỗi máy làm một lần).</p>' +
      '<div class="the"><label class="nhan-o" for="kUrl" style="margin-top:0">Link máy chủ</label>' +
      '<div class="hang" style="flex-wrap:nowrap"><input class="o" id="kUrl" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(url) + '" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1;min-width:0">' +
      (navigator.clipboard && navigator.clipboard.readText ? '<button type="button" class="nut nho" data-act="danUrl">Dán</button>' : '') + '</div>' +
      '<label class="nhan-o" for="kPin">Mã PIN</label><input class="o" id="kPin" inputmode="numeric" autocomplete="off" enterkeyhint="go">' +
      '<div class="loi-chu" id="kLoi">' + esc(loi || '') + '</div>' +
      '<button type="button" class="nut chinh rong" style="margin-top:12px" data-act="ketNoi">Kết nối</button></div>' +
      '<p class="mo nho" style="text-align:center">Link máy chủ và mã PIN có trong hướng dẫn cài đặt.</p></div>';
    var o = $(url ? '#kPin' : '#kUrl');
    if (o) setTimeout(function () { o.focus(); }, 50);
  }
  // Nhận link máy chủ, hoặc cả "link cho máy khác" (…/diem-danh/#may-chu=…)
  function tachUrl(s) {
    s = String(s || '').trim();
    var m = s.match(/#may-chu=([^#\s]+)/);
    if (m) { try { s = decodeURIComponent(m[1]); } catch (e) { s = ''; } }
    return s.trim();
  }
  function ketNoi() {
    var url = tachUrl($('#kUrl').value), pin = $('#kPin').value.trim(), loi = $('#kLoi'), nut = view.querySelector('[data-act="ketNoi"]');
    if (/\/dev\/?$/.test(url)) { loi.textContent = 'Đây là link thử (đuôi /dev). Cần link đuôi /exec trong mục Triển khai.'; return; }
    if (!MAU_URL.test(url)) { loi.textContent = 'Link chưa đúng. Link đúng có dạng https://script.google.com/macros/s/…/exec'; return; }
    if (!pin) { loi.textContent = 'Nhập mã PIN.'; return; }
    $('#kUrl').value = url;
    loi.textContent = '';
    nut.disabled = true; nut.textContent = 'Đang kết nối… (lần đầu có thể mất 10–20 giây)';
    goi(url, { pin: pin, ops: [], v: 2 }).then(function (res) {
      if (biChiem) return;
      if (!res || !res.ok) { loi.textContent = (res && res.msg) || 'Không kết nối được.'; return; }
      // Cùng link, hoặc link mới nhưng vẫn là bảng tính cũ (triển khai lại): giữ các thay đổi chưa gửi.
      var cungBang = (cfg && cfg.url === url) || (!!res.sheetUrl && res.sheetUrl === db.sheetUrl);
      if (!Q.length || cungBang) { nhanKetNoi(url, pin, res, true); return; }
      hoi('Đổi sang bảng tính khác?', 'Link này dẫn tới một Google Sheets khác. Còn ' + Q.length +
        ' thay đổi trên máy này chưa gửi lên bảng cũ sẽ bị bỏ. Muốn giữ thì bấm Hủy, mở lại link cũ cho đồng bộ xong rồi mới đổi.',
        'Vẫn đổi', function () { nhanKetNoi(url, pin, res, false); }, true);
    }, function () {
      loi.textContent = 'Không kết nối được. Kiểm tra mạng và link máy chủ.';
    }).then(function () {
      if (nut.isConnected) { nut.disabled = false; nut.textContent = 'Kết nối'; }
    });
  }
  function nhanKetNoi(url, pin, res, giuQ) {
    if (!conLaChu()) return;      // cửa sổ khác đã nhận việc: không đổi cấu hình dùng chung
    phienMoi();
    if (!giuQ) Q = [];
    cfg = { url: url, pin: pin };
    LS.ghi('dd.cfg', cfg);
    urlMoi = '';
    S = L.chuanS(res.data);
    Q.forEach(function (op) { L.apDung(S, op); });
    db.chan = false; db.loi = ''; db.maLoi = ''; db.luc = Date.now(); db.sheetUrl = res.sheetUrl || '';
    luu(); LS.ghi('dd.luc', db.luc); LS.ghi('dd.sheet', db.sheetUrl);
    ve();
    thongBao('Đã kết nối');
    if (Q.length) henDB(300);
  }

  // ============================================================ SỰ KIỆN
  var HANH = {
    // điểm danh
    chonLop: function (el) { ui.lop = el.dataset.id; LS.ghi('dd.lop', ui.lop); ve(); },
    ngayTruoc: function () { ui.ngay = L.congNgay(ui.ngay, -1); ve(); },
    ngaySau: function () { ui.ngay = L.congNgay(ui.ngay, 1); ve(); },
    veHomNay: function () { ui.ngay = L.homNay(); ve(); },
    denNgay: function (el) { ui.ngay = el.dataset.ngay; ve(); window.scrollTo(0, 0); },
    moLich: function (el) { if (el.showPicker) { try { el.showPicker(); } catch (e) { /* bỏ qua */ } } },
    coMat: function (el) {
      var h = hangCua(el);
      if (!h) return;
      var cu = timDD(h.ngay, h.lopId, h.hsId), hs = L.timHs(S, h.hsId);
      if (cu && cu.coMat && !L.khongTinhTien(cu)) {
        var cuSao = Object.assign({}, cu);
        xoa('dd', cu.key); capNhatHang(h.ngay, h.lopId, h.hsId);
        thongBao('Đã bỏ điểm danh ' + (hs ? hs.ten : ''), 'Hoàn tác', hoanTacDD(cuSao, cu.key));
      } else if (cu && !(Number(cu.hocPhi) > 0)) {
        // đang "chỉ có điểm" (hoặc dòng học phí 0đ): điểm danh có mặt thì tính tiền buổi này, giữ điểm
        ghi('dd', dongDD(h.ngay, h.lopId, h.hsId, { coMat: true, hocPhi: giaBuoi(h.ngay, h.lopId) }), ['coMat', 'hocPhi']); capNhatHang(h.ngay, h.lopId, h.hsId);
      } else {
        ghi('dd', dongDD(h.ngay, h.lopId, h.hsId, { coMat: true }), ['coMat']); capNhatHang(h.ngay, h.lopId, h.hsId);
      }
    },
    vang: function (el) {
      var h = hangCua(el);
      if (!h) return;
      var cu = timDD(h.ngay, h.lopId, h.hsId), hs = L.timHs(S, h.hsId), k = L.keyDD(h.ngay, h.lopId, h.hsId);
      var cuSao = cu ? Object.assign({}, cu) : null;
      if (cu && !cu.coMat) {
        xoa('dd', cu.key); capNhatHang(h.ngay, h.lopId, h.hsId);
        thongBao('Đã bỏ điểm danh ' + (hs ? hs.ten : ''), 'Hoàn tác', hoanTacDD(cuSao, k));
      } else {
        var them = { coMat: false, diem: null }, f = ['coMat', 'diem'];
        if (cu && !(Number(cu.hocPhi) > 0)) { them.hocPhi = giaBuoi(h.ngay, h.lopId); f.push('hocPhi'); }   // bỏ trạng thái "chỉ có điểm"
        ghi('dd', dongDD(h.ngay, h.lopId, h.hsId, them), f); capNhatHang(h.ngay, h.lopId, h.hsId);
        if (cuSao && cuSao.diem !== null && cuSao.diem !== undefined && cuSao.diem !== '') {
          thongBao('Đã ghi vắng và xóa điểm ' + L.inDiem(cuSao.diem), 'Hoàn tác', hoanTacDD(cuSao, k));
        }
      }
    },
    caLop: function () {
      var lopId = lopHienTai(), ngay = ui.ngay, so = 0;
      dsBuoi(lopId, ngay).forEach(function (hs) {
        var r = timDD(ngay, lopId, hs.id);
        if (!r) { ghi('dd', dongDD(ngay, lopId, hs.id, { coMat: true }), ['coMat']); so++; }
        else if (L.khongTinhTien(r)) { ghi('dd', dongDD(ngay, lopId, hs.id, { coMat: true, hocPhi: giaBuoi(ngay, lopId) }), ['coMat', 'hocPhi']); so++; }
      });
      ve();
      if (so) thongBao('Đã điểm danh có mặt ' + so + ' em');
    },
    themKhach: function () {
      var lopId = lopHienTai(), ngay = ui.ngay, dang = {};
      dsBuoi(lopId, ngay).forEach(function (h) { dang[h.id] = 1; });
      var ds = L.xepHs(S, S.hs.filter(function (h) { return !dang[h.id] && !h.nghiHoc; }));
      var lopTen = {};
      S.lop.forEach(function (l) { lopTen[l.id] = l.ten; });
      moHop('<h3>Thêm em lớp khác vào buổi này</h3><p class="mo nho" style="margin:0">Em được thêm sẽ tính có mặt, học phí theo giá lớp này.</p><div class="mucds" style="margin-top:8px">' +
        (ds.length ? ds.map(function (h) {
          return '<div class="muc"><div class="ten"><b>' + esc(h.ten) + '</b><small>' + esc(lopTen[h.lopId] || 'Chưa xếp lớp') + '</small></div>' +
            '<button type="button" class="nut nho chinh" data-hop="chon" data-id="' + esc(h.id) + '">Thêm</button></div>';
        }).join('') : '<p class="mo">Không còn em nào khác.</p>') +
        '</div><div class="cuoi"><button type="button" class="nut" data-hop="dong">Đóng</button></div>', {
        chon: function (el) { ghi('dd', dongDD(ngay, lopId, el.dataset.id, { coMat: true }), ['coMat']); dongHop(); ve(); }
      });
    },
    xoaBuoi: function () {
      var lopId = lopHienTai(), lop = L.timLop(S, lopId);
      var rows = S.dd.filter(function (r) { return r.ngay === ui.ngay && r.lopId === lopId; });
      hoi('Xóa buổi ' + L.dmy(ui.ngay) + '?', 'Xóa điểm danh và điểm của ' + rows.length + ' em trong buổi này của ' + (lop ? lop.ten : 'lớp') + '.', 'Xóa buổi', function () {
        var sao = rows.map(function (r) { return Object.assign({}, r); });
        sao.forEach(function (r) { xoa('dd', r.key); });
        ve();
        thongBao('Đã xóa buổi ' + L.dmy(ui.ngay), 'Hoàn tác', function () { sao.forEach(function (r) { ghi('dd', r); }); ve(); });
      }, true);
    },
    // học phí
    thangTruoc: function () { ui.thang = L.congThang(ui.thang, -1); ve(); },
    thangSau: function () { ui.thang = L.congThang(ui.thang, 1); ve(); },
    locHp: function (el) { ui.lopHp = el.dataset.id; LS.ghi('dd.lopHp', ui.lopHp); ve(); },
    chiTietHP: function (el) { moChiTietHP(el.closest('[data-hs]').dataset.hs); },
    dongTien: function (el) { moDongTien(el.closest('[data-hs]').dataset.hs); },
    chepHP: function (el) {
      var hs = L.timHs(S, el.closest('[data-hs]').dataset.hs);
      chep(L.tinHocPhi(S, hs, ui.thang, L.caiDat(S), L.homNay())).then(function (ok) { thongBao(ok ? 'Đã copy tin nhắn học phí của ' + hs.ten : 'Không copy được. Bấm vào tên em để mở chi tiết rồi copy tay.'); });
    },
    guiHP: function (el) {
      var hs = L.timHs(S, el.closest('[data-hs]').dataset.hs);
      chiaSe(L.tinHocPhi(S, hs, ui.thang, L.caiDat(S), L.homNay()));
    },
    // báo điểm
    chonLopBd: function (el) { ui.lopBd = el.dataset.id; ui.tu = ui.den = null; ve(); },
    khoangBD: function (el) {
      var k = el.dataset.k, hn = L.homNay();
      if (k === 'lanTruoc') { ui.tu = ui.den = null; ve(); return; }
      ui.den = hn;
      if (k === 'thang') ui.tu = hn.slice(0, 7) + '-01';
      else ui.tu = L.congNgay(hn, -(+k - 1));
      ve();
    },
    chepBD: function (el) {
      var hs = L.timHs(S, el.closest('[data-hs]').dataset.hs), kh = khoangHs(hs.id);
      if (kh.tu > kh.den) { thongBao('"Từ ngày" đang sau "Đến ngày".'); return; }
      chep(L.tinBaoDiem(S, hs, kh.tu, kh.den, nhanXet[hs.id], L.caiDat(S), tmTuCua(hs.id, kh))).then(function (ok) {
        if (ok) { var id = ghiDaBao(hs.id, kh); ve(); baoDaGhi(hs, id, 'Đã copy tin báo điểm của ' + hs.ten); }
        else thongBao('Không copy được trên máy này.');
      });
    },
    guiBD: function (el) {
      var hs = L.timHs(S, el.closest('[data-hs]').dataset.hs), kh = khoangHs(hs.id);
      if (kh.tu > kh.den) { thongBao('"Từ ngày" đang sau "Đến ngày".'); return; }
      chiaSe(L.tinBaoDiem(S, hs, kh.tu, kh.den, nhanXet[hs.id], L.caiDat(S), tmTuCua(hs.id, kh))).then(function (ok) {
        if (ok) { var id = ghiDaBao(hs.id, kh); ve(); baoDaGhi(hs, id, 'Đã đánh dấu gửi báo điểm cho ' + hs.ten); }
      });
    },
    // tổng thu
    namTruoc: function () { ui.nam = String(+ui.nam - 1); ve(); },
    namSau: function () { ui.nam = String(+ui.nam + 1); ve(); },
    // cài đặt
    dongBoNgay: function () { db.chan = false; dongBo(); thongBao('Đang đồng bộ…'); },
    chepLink: function () {
      chep(linkMayKhac()).then(function (ok) { thongBao(ok ? 'Đã copy link. Gửi cho chính bạn (Zalo "Cloud của tôi") rồi mở trên máy kia.' : 'Không copy được'); });
    },
    chepMayChu: function () {
      chep(cfg.url).then(function (ok) { thongBao(ok ? 'Đã copy link máy chủ' : 'Không copy được'); });
    },
    danUrl: function () {
      navigator.clipboard.readText().then(function (t) {
        var o = $('#kUrl');
        if (o && t) { o.value = tachUrl(t); var p = $('#kPin'); if (p) p.focus(); }
      }, function () { thongBao('Không đọc được bộ nhớ tạm. Giữ ngón tay trên ô để dán.'); });
    },
    dungODay: function () { location.reload(); },
    caiApp: function () { if (moiCai) { moiCai.prompt(); moiCai = null; ve(); } },
    suaLop: function (el) { moSuaLop(el.dataset.id); },
    suaHs: function (el) { moSuaHs(el.dataset.id); },
    hienNghi: function () { ui.hienNghi = !ui.hienNghi; ve(); },
    taiSaoLuu: function () {
      var blob = new Blob([JSON.stringify({ app: 'diem-danh', luc: L.luc(), du_lieu: S, cho_gui: Q }, null, 1)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'diem-danh-sao-luu-' + L.homNay() + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    },
    ngatKetNoi: function () {
      hoi('Ngắt kết nối máy này?', Q.length ? 'Còn ' + Q.length + ' thay đổi CHƯA gửi lên Google Sheets sẽ bị mất. Nên bấm "Đồng bộ ngay" trước.' : 'Dữ liệu trên máy này sẽ bị xóa; dữ liệu trong Google Sheets vẫn còn.', 'Ngắt kết nối', function () {
        phienMoi();
        ['dd.cfg', 'dd.S', 'dd.q', 'dd.luc', 'dd.sheet', 'dd.nav'].forEach(LS.xoa);
        cfg = null; S = L.rong(); Q = []; db.loi = ''; db.maLoi = ''; db.chan = false; db.luc = 0; db.sheetUrl = '';
        ve();
      }, true);
    },
    ketNoi: ketNoi
  };
  view.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el || !view.contains(el) || el.disabled) return;
    var f = HANH[el.dataset.act];
    if (f) f(el, e);
  });
  view.addEventListener('change', function (e) {
    var el = e.target, a = el.dataset.doi;
    if (!a) return;
    // chỉ ghi khi có gõ mới (đã tự lưu rồi thì thôi, kẻo ghi lại số cũ đè điểm máy khác vừa sửa)
    if (a === 'diem') { clearTimeout(henNhap); if (el.dataset.sua) datDiem(el, true); }
    else if (a === 'chonNgay') { if (L.laNgay(el.value)) { ui.ngay = el.value; ve(); } }
    else if (a === 'chonThang') { if (/^\d{4}-\d{2}$/.test(el.value)) { ui.thang = el.value; ve(); } }
    else if (a === 'bdTu') { if (L.laNgay(el.value)) { ui.tu = el.value; ve(); } }
    else if (a === 'bdDen') { if (L.laNgay(el.value)) { ui.den = el.value; ve(); } }
    else if (a === 'tmTu') doiNgayTuMoi(el);
    else if (a === 'tmO') luuTuMoi(el);
    else if (a === 'cd') {
      var v = el.value.trim(), cu = L.caiDat(S)[el.dataset.key] || '';
      if (v !== cu) { ghi('cd', { key: el.dataset.key, val: v }); thongBao('Đã lưu'); }
    }
  });
  view.addEventListener('input', function (e) {
    var el = e.target, a = el.dataset.doi;
    if (a === 'nhanXet') { var c = el.closest('[data-hs]'); if (c) nhanXet[c.dataset.hs] = el.value; }
    else if (a === 'tmTu') doiNgayTuMoi(el);
    else if (a === 'diem') {
      el.classList.remove('sai');
      el.dataset.sua = '1';          // ô này người dùng đã gõ: chỉ ô đã gõ mới được ghi khi rời app
      clearTimeout(henNhap);
      henNhap = setTimeout(function () { if (el.isConnected && el.dataset.sua) datDiem(el, false); }, 1500);
    }
  });
  view.addEventListener('keydown', function (e) {
    var el = e.target;
    if (e.key === 'Enter' && el.id === 'kPin') { ketNoi(); return; }
    if (e.key !== 'Enter' || !el.classList.contains('o-diem')) return;
    e.preventDefault();
    var tat = [].slice.call(view.querySelectorAll('.o-diem:not([disabled])'));
    var i = tat.indexOf(el);
    el.blur();
    var tiep = tat[i + 1];
    if (tiep && tiep.isConnected) tiep.focus();
    else { var moi = [].slice.call(view.querySelectorAll('.o-diem:not([disabled])')); if (moi[i + 1]) moi[i + 1].focus(); }
  });

  // ------------------------------------------------------------ vòng đời
  // Rời app khi đang gõ điểm: ghi ô đó nếu đã gõ, rồi bỏ chọn ô để lúc quay lại vẽ được số liệu mới
  function luuOdangGo() {
    var a = document.activeElement;
    if (a && a.dataset && a.dataset.doi === 'tmO') { luuTuMoi(a); return; }   // ô điểm từ mới đang gõ dở
    if (!a || !a.dataset || a.dataset.doi !== 'diem') return;
    clearTimeout(henNhap);
    if (a.dataset.sua) datDiem(a, false);
    if (!a.classList.contains('sai')) a.blur();
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      luuOdangGo();
      if (Q.length && cfg && !db.dang) dongBo(true);
    } else {
      var hn = L.homNay();
      if (hn !== homNayLuc) {   // qua ngày mới khi app vẫn mở
        if (ui.ngay === homNayLuc) ui.ngay = hn;
        if (ui.thang === homNayLuc.slice(0, 7)) ui.thang = hn.slice(0, 7);
        homNayLuc = hn; ui.tu = ui.den = null;
        veLai();
      }
      if (cfg) henDB(300);
    }
  });
  window.addEventListener('pagehide', luuOdangGo);
  window.addEventListener('online', function () { if (cfg) henDB(300); });
  setInterval(function () { if (cfg && document.visibilityState === 'visible' && !db.dang) dongBo(); }, 120000);
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); moiCai = e; if (ui.tab === 'ql' && cfg) veLai(); });
  window.addEventListener('appinstalled', function () { moiCai = null; thongBao('Đã cài app'); });

  var m = location.hash.match(/^#may-chu=(.+)$/);
  if (m) {
    var u = '';
    try { u = decodeURIComponent(m[1]); } catch (e) { u = ''; }
    history.replaceState(null, '', location.pathname + location.search);
    if (MAU_URL.test(u) && (!cfg || cfg.url !== u)) urlMoi = u;
  }
  ve();
  if (cfg) henDB(50);     // kể cả khi đang mở link máy chủ mới: gửi nốt thay đổi còn chờ lên máy chủ cũ

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var coSwTruoc = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(function () { /* không có cũng chạy được */ });
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (coSwTruoc) thongBao('Đã có bản mới của app', 'Tải lại', function () { location.reload(); });
    });
  }
  window.__dd = { trangThai: function () { return { cfg: cfg, Q: Q, S: S, db: db, ui: ui }; } };   // cho kiểm thử
})();
