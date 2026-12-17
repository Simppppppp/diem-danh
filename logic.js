/* Điểm danh – Học phí: phần tính toán thuần (không đụng giao diện).
   Dùng chung cho app (window.DD) và bộ kiểm thử (require). */
(function (goc) {
  'use strict';
  var L = {};

  // ---------- Ngày tháng (chuỗi 'yyyy-mm-dd', 'yyyy-mm', theo giờ máy) ----------
  function hai(n) { return (n < 10 ? '0' : '') + n; }
  L.ngayCua = function (d) { return d.getFullYear() + '-' + hai(d.getMonth() + 1) + '-' + hai(d.getDate()); };
  L.homNay = function () { return L.ngayCua(new Date()); };
  L.doiNgay = function (s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); };
  L.laNgay = function (s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    return L.ngayCua(L.doiNgay(s)) === s;
  };
  L.congNgay = function (s, n) { var d = L.doiNgay(s); d.setDate(d.getDate() + n); return L.ngayCua(d); };
  L.congThang = function (ym, n) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + hai(m + 1);
  };
  var THU = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  var THU_DAI = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  L.thu = function (s) { return THU[L.doiNgay(s).getDay()]; };
  L.thuDai = function (s) { return THU_DAI[L.doiNgay(s).getDay()]; };
  L.dm = function (s) { return s.slice(8, 10) + '/' + s.slice(5, 7); };
  L.dmy = function (s) { return L.dm(s) + '/' + s.slice(0, 4); };
  L.my = function (ym) { return ym.slice(5, 7) + '/' + ym.slice(0, 4); };
  L.luc = function (d) {
    d = d || new Date();
    return L.ngayCua(d) + ' ' + hai(d.getHours()) + ':' + hai(d.getMinutes());
  };
  // "01/12 đến 14/12/2026" (cùng năm) hoặc "28/12/2026 đến 04/01/2027"
  L.khoangNgay = function (tu, den) {
    if (tu === den) return 'ngày ' + L.dmy(tu);
    if (tu.slice(0, 4) === den.slice(0, 4)) return L.dm(tu) + ' đến ' + L.dmy(den);
    return L.dmy(tu) + ' đến ' + L.dmy(den);
  };

  // ---------- Số ----------
  L.so = function (n) {
    n = Math.round(Number(n) || 0);
    var am = n < 0, s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (am ? '-' : '') + s;
  };
  L.tien = function (n) { return L.so(n) + 'đ'; };
  // "1.350.000", "1350000đ", " 150 000 ", "150.000,00" -> số; rỗng/không có chữ số -> null
  L.docTien = function (s) {
    var t = String(s == null ? '' : s).trim();
    var le = t.match(/^(.*\d)[.,]\d{1,2}\s*(đ|đồng|vnd|vnđ)?$/i);   // bỏ phần lẻ ",00" / ".5"
    if (le) t = le[1];
    var d = t.replace(/[^\d]/g, '');
    if (!d) return null;
    var n = parseInt(d, 10);
    return isFinite(n) ? n : null;
  };
  // Điểm thang 10, nhận "8.5" hoặc "8,5"
  L.docDiem = function (s) {
    var t = String(s == null ? '' : s).trim().replace(',', '.');
    if (t === '') return { ok: true, val: null };
    if (!/^\d{1,2}(\.\d+)?$/.test(t)) return { ok: false };
    var v = parseFloat(t);
    if (!(v >= 0 && v <= 10)) return { ok: false };
    return { ok: true, val: Math.round(v * 100) / 100 };
  };
  L.inDiem = function (x) {
    if (x === null || x === undefined || x === '') return '';
    return String(Math.round(x * 100) / 100).replace('.', ',');
  };

  // ---------- Dữ liệu ----------
  // S = { lop:[], hs:[], dd:[], dt:[], bd:[], cd:[] }
  //  lop {id, ten, hocPhi, thuTu, daXoa}
  //  hs  {id, ten, lopId, sdt, ghiChu, thuTu, nghiHoc}
  //  dd  {key, ngay, lopId, hsId, coMat, diem, hocPhi, capNhat}   (key = ngay|lopId|hsId)
  //  dt  {id, ngay, hsId, soTien, thang, ghiChu}                   (tiền đóng; 'thang' chỉ để ghi chú)
  //  op  {b, k:'ghi'|'xoa', r|id, f?:[trường], u?:mã duy nhất}      (f: chỉ đổi các trường này nếu dòng đã có)
  //  bd  {id, hsId, tuNgay, denNgay, luc}                          (đã gửi báo điểm)
  //  cd  {key, val}                                                (cài đặt)
  L.KHOA = { lop: 'id', hs: 'id', dd: 'key', dt: 'id', bd: 'id', cd: 'key' };
  L.BANG = ['lop', 'hs', 'dd', 'dt', 'bd', 'cd'];
  L.keyDD = function (ngay, lopId, hsId) { return ngay + '|' + lopId + '|' + hsId; };
  L.rong = function () { return { lop: [], hs: [], dd: [], dt: [], bd: [], cd: [] }; };
  L.chuanS = function (s) {
    var o = L.rong();
    if (s && typeof s === 'object') L.BANG.forEach(function (b) { if (Array.isArray(s[b])) o[b] = s[b]; });
    return o;
  };
  L.khoaOp = function (op) {
    if (op.k === 'xoa') return op.id;
    var r = op.r || {};
    return op.b === 'dd' ? L.keyDD(r.ngay, r.lopId, r.hsId) : r[L.KHOA[op.b]];
  };
  // Áp một thay đổi vào S (giống hệt cách máy chủ áp)
  L.apDung = function (S, op) {
    var arr = S[op.b], khoa = L.KHOA[op.b];
    if (!arr || !khoa) return;
    var k = L.khoaOp(op), i;
    for (i = 0; i < arr.length; i++) if (arr[i][khoa] === k) break;
    if (op.k === 'xoa') { if (i < arr.length) arr.splice(i, 1); return; }
    var r;
    if (i < arr.length && Array.isArray(op.f)) {
      // chỉ đổi đúng các trường trong op.f, giữ nguyên phần còn lại của dòng đang có (máy khác có thể vừa sửa)
      r = Object.assign({}, arr[i]);
      op.f.forEach(function (f) { if (L.TRUONG_TRON.hasOwnProperty(f) && op.r[f] !== undefined) r[f] = op.r[f]; });
      if (op.b === 'dd' && op.r.capNhat !== undefined) r.capNhat = op.r.capNhat;
    } else {
      r = Object.assign({}, op.r);
    }
    if (op.b === 'dd') r.key = k;
    if (i < arr.length) arr[i] = r; else arr.push(r);
  };
  // các trường được phép "trộn" (op.f); không bao giờ là trường khóa
  L.TRUONG_TRON = { coMat: 1, diem: 1, hocPhi: 1 };
  // Gộp hai thay đổi cùng bảng, cùng khóa (cu xảy ra trước moi) thành một, cho kết quả y như áp lần lượt.
  L.gopOp = function (cu, moi) {
    if (moi.k === 'xoa') return moi;
    var o = { b: moi.b, k: 'ghi', r: moi.r };
    if (cu.k === 'xoa' || !Array.isArray(moi.f)) return o;           // ghi đủ dòng: đè hết
    var r = Object.assign({}, cu.r);
    moi.f.forEach(function (f) { if (L.TRUONG_TRON.hasOwnProperty(f) && moi.r[f] !== undefined) r[f] = moi.r[f]; });
    if (moi.b === 'dd' && moi.r.capNhat !== undefined) r.capNhat = moi.r.capNhat;
    o.r = r;
    if (Array.isArray(cu.f)) {                                         // cả hai chỉ đổi vài trường: hợp các trường
      var f = cu.f.slice();
      moi.f.forEach(function (x) { if (f.indexOf(x) < 0) f.push(x); });
      o.f = f;
    }
    return o;
  };
  L.caiDat = function (S) {
    var o = { xungHo: '', chuKy: '', chuyenKhoan: '' };
    S.cd.forEach(function (r) { o[r.key] = r.val; });
    return o;
  };
  L.lopDangDay = function (S) {
    return S.lop.filter(function (l) { return !l.daXoa; })
      .sort(function (a, b) { return (a.thuTu || 0) - (b.thuTu || 0) || String(a.ten).localeCompare(String(b.ten), 'vi'); });
  };
  L.timLop = function (S, id) { for (var i = 0; i < S.lop.length; i++) if (S.lop[i].id === id) return S.lop[i]; return null; };
  L.timHs = function (S, id) { for (var i = 0; i < S.hs.length; i++) if (S.hs[i].id === id) return S.hs[i]; return null; };
  // Học sinh xếp theo lớp, rồi thứ tự, rồi tên
  L.xepHs = function (S, ds) {
    var tt = {};
    L.lopDangDay(S).forEach(function (l, i) { tt[l.id] = i; });
    return (ds || S.hs).slice().sort(function (a, b) {
      var la = a.lopId in tt ? tt[a.lopId] : 999, lb = b.lopId in tt ? tt[b.lopId] : 999;
      return la - lb || (a.thuTu || 0) - (b.thuTu || 0) || String(a.ten).localeCompare(String(b.ten), 'vi');
    });
  };
  function theoNgay(a, b) { return a.ngay < b.ngay ? -1 : a.ngay > b.ngay ? 1 : 0; }

  // ---------- Học phí ----------
  // Có mặt mới tính tiền (mỗi buổi tính theo 'hocPhi' ghi lúc điểm danh). Vắng không tính.
  // Tiền đóng không gắn với tháng nào: mọi khoản đóng gộp lại, trừ dần vào buổi cũ nhất trước (FIFO).
  //   phiTruoc = phí các tháng trước ym; P = tổng mọi khoản đã đóng (kể cả đóng sau tháng ym)
  //   conLai   = phiTruoc + phi - P   (> 0 còn thiếu tính tới hết tháng ym, < 0 đang dư)
  // Để phụ huynh đọc thấy cộng trừ khớp, tách theo ngày đầu tháng ym:
  //   noTruoc / duTruoc = nợ / dư lúc đầu tháng (phí các tháng trước - tiền đóng trước ngày 1)
  //   dongTuDauThang    = tiền đóng từ ngày 1 tháng ym tới nay
  //   => noTruoc - duTruoc + phi - dongTuDauThang = conLai
  // Trường 'thang' của khoản đóng chỉ để ghi chú, không dùng để tính.
  // "Chỉ có điểm": dòng có điểm nhưng không ghi có mặt / vắng, không tính tiền, không tính là buổi học
  // (lưu dạng coMat = true, học phí 0đ). Có được khi nhập điểm mà chưa điểm danh, hoặc bấm ✕ ở chi tiết học phí.
  L.khongTinhTien = function (r) { return !!r && !!r.coMat && !(Number(r.hocPhi) > 0); };
  L.hocPhiThang = function (S, hsId, ym) {
    var phiTruoc = 0, phi = 0, coMat = [], vang = [], khongTinh = [];
    S.dd.forEach(function (r) {
      if (r.hsId !== hsId) return;
      var m = String(r.ngay).slice(0, 7);
      if (m < ym) { if (r.coMat) phiTruoc += Number(r.hocPhi) || 0; }
      else if (m === ym) {
        if (L.khongTinhTien(r)) khongTinh.push(r);
        else if (r.coMat) { coMat.push(r); phi += Number(r.hocPhi) || 0; } else vang.push(r);
      }
    });
    khongTinh.sort(theoNgay);
    var dau = ym + '-01', P = 0, Ptruoc = 0, trongThang = [], tatCa = [];
    S.dt.forEach(function (p) {
      if (p.hsId !== hsId) return;
      var x = Number(p.soTien) || 0, n = String(p.ngay || '');
      P += x;
      tatCa.push(p);
      if (n < dau) Ptruoc += x;                       // ngày đóng trống/sai coi như đóng từ trước
      else if (n.slice(0, 7) === ym) trongThang.push(p);
    });
    coMat.sort(theoNgay); vang.sort(theoNgay); trongThang.sort(theoNgay); tatCa.sort(theoNgay);
    var du0 = Ptruoc - phiTruoc;
    return { coMat: coMat, vang: vang, khongTinh: khongTinh, soBuoi: coMat.length, phi: phi,
      noTruoc: Math.max(0, -du0), duTruoc: Math.max(0, du0), dongTuDauThang: P - Ptruoc, tongDong: P,
      cacLan: trongThang, tatCa: tatCa, conLai: phiTruoc + phi - P };
  };
  // Các con số để hiện / gửi phụ huynh. Tháng đã qua: "đã đóng" chỉ tính phần cần tới hết tháng đó
  // (phần đóng thêm đã trừ sang các tháng sau) và không báo "dư".
  L.chiTietPhi = function (h, laThangCu) {
    var can = h.noTruoc - h.duTruoc + h.phi;
    return {
      noTruoc: h.noTruoc, duTruoc: h.duTruoc, phi: h.phi, conLai: h.conLai,
      daDong: laThangCu ? Math.min(h.dongTuDauThang, Math.max(0, can)) : h.dongTuDauThang,
      du: !laThangCu && h.conLai < 0 ? -h.conLai : 0
    };
  };
  // laThangCu: tháng đang xem đã qua (tiền dư khi đó đã/ sẽ trừ vào các tháng sau nên không báo "dư")
  L.trangThaiPhi = function (h, laThangCu) {
    if (h.conLai > 0) return { loai: 'no', chu: 'Còn ' + L.tien(h.conLai) };
    if (h.conLai < 0 && !laThangCu) return { loai: 'du', chu: 'Dư ' + L.tien(-h.conLai) };
    if (h.phi) return { loai: 'xong', chu: 'Đã đóng đủ' };
    if (h.vang.length) return { loai: 'trong', chu: 'Vắng cả tháng' };
    return { loai: 'trong', chu: 'Chưa có buổi' };
  };
  L.laThangCu = function (ym, homNay) { return !!homNay && ym < String(homNay).slice(0, 7); };
  // [{gia, so}] – gộp các buổi có mặt theo mức phí
  L.nhomGia = function (coMat) {
    var m = {}, ds = [];
    coMat.forEach(function (r) {
      var g = Number(r.hocPhi) || 0;
      if (!(g in m)) { m[g] = { gia: g, so: 0 }; ds.push(m[g]); }
      m[g].so++;
    });
    return ds.sort(function (a, b) { return b.so - a.so || b.gia - a.gia; });
  };
  // "8 × 150.000đ = 1.200.000đ" hoặc "4 × 150.000đ + 4 × 120.000đ = 1.080.000đ"
  L.dienGiaiPhi = function (coMat) {
    var tong = 0;
    var phan = L.nhomGia(coMat).map(function (n) { tong += n.gia * n.so; return n.so + ' × ' + L.tien(n.gia); });
    return phan.join(' + ') + ' = ' + L.tien(tong);
  };
  // "4/11" (không thêm số 0)
  function ngan(ngay) { return +ngay.slice(8, 10) + '/' + +ngay.slice(5, 7); }
  function hoa(x) { x = String(x || ''); return x.charAt(0).toUpperCase() + x.slice(1); }
  // Xưng hô trong tin nhắn: riêng từng em (Cài đặt, khóa "xh:<mã HS>" = "Em|bạn") hoặc chung (mặc định Cháu – em)
  L.xungHoHs = function (S, hsId, cd) {
    cd = cd || L.caiDat(S);
    var rieng = String(cd['xh:' + hsId] || '').split('|');
    return {
      toi: String(rieng[0] || '').trim() || String(cd.xungHo || '').trim() || 'Cháu',
      con: String(rieng[1] || '').trim() || String(cd.goiCon || '').trim() || 'em'
    };
  };
  function kyTen(d, cd) {
    var ky = String(cd.chuKy || '').trim();
    if (ky) d.push(ky);
    return d.join('\n');
  }
  // Các buổi tháng trước chưa đóng. Tiền đóng trừ vào buổi cũ nhất trước nên phần nợ là các buổi gần nhất.
  // Trả null nếu số nợ không khớp trọn số buổi (vd đóng lẻ nửa buổi) – khi đó ghi một dòng "Tháng trước còn".
  function buoiNoTruoc(S, hsId, ym, no) {
    if (!(no > 0)) return [];
    var ds = S.dd.filter(function (r) { return r.hsId === hsId && String(r.ngay).slice(0, 7) < ym && r.coMat && Number(r.hocPhi) > 0; }).sort(theoNgay);
    var kq = [], cong = 0;
    for (var i = ds.length - 1; i >= 0 && cong < no; i--) { kq.unshift(ds[i]); cong += Number(ds[i].hocPhi); }
    return cong === no ? kq : null;
  }
  // Mẫu của người dùng (10/12):
  //   số buổi học tháng 10 ( Tên học sinh )
  //   3/10
  //   24/10 ( nghỉ )
  //   Tổng: 8x150.000 = 1.200.000
  // Buổi tháng trước chưa đóng thì ghi luôn vào danh sách và cộng vào tổng.
  // Đã đóng / dư thì thêm dòng cho khớp số còn phải đóng.
  // homNay (tùy chọn): để biết tháng đang báo đã qua chưa
  L.tinHocPhi = function (S, hs, ym, cd, homNay) {
    cd = cd || L.caiDat(S);
    var h = L.hocPhiThang(S, hs.id, ym), c = L.chiTietPhi(h, L.laThangCu(ym, homNay)), d = [];
    var cu = buoiNoTruoc(S, hs.id, ym, c.noTruoc), tinh = (cu || []).concat(h.coMat);
    var tong = h.phi + (cu ? c.noTruoc : 0);
    d.push('số buổi học tháng ' + (+ym.slice(5, 7)) + ' ( ' + hs.ten + ' )');
    tinh.concat(h.vang).sort(theoNgay).forEach(function (r) { d.push(ngan(r.ngay) + (r.coMat ? '' : ' ( nghỉ )')); });
    d.push('Tổng: ' + (tinh.length ? L.nhomGia(tinh).map(function (n) { return n.so + 'x' + L.so(n.gia); }).join(' + ') + ' = ' + L.so(tong) : '0 buổi'));
    var them = (c.noTruoc > 0 && !cu) || c.duTruoc > 0 || c.daDong > 0;
    if (c.noTruoc > 0 && !cu) d.push('Tháng trước còn: ' + L.so(c.noTruoc));
    if (c.duTruoc > 0) d.push('Tháng trước dư: ' + L.so(c.duTruoc));
    if (c.daDong > 0) d.push('Đã đóng: ' + L.so(c.daDong));
    if (h.conLai > 0) { if (them) d.push('Còn cần đóng: ' + L.so(h.conLai)); }
    else if (tong) d.push(c.du ? 'Đã đóng đủ, còn dư ' + L.so(c.du) + ' trừ vào tháng sau ạ' : 'Đã đóng đủ ạ');
    else if (c.du) d.push('Còn dư ' + L.so(c.du) + ' trừ vào tháng sau ạ');
    else if (them) d.push('Đã đóng đủ ạ');
    return kyTen(d, cd);
  };

  // ---------- Báo điểm ----------
  L.diemKhoang = function (S, hsId, tu, den) {
    var rows = S.dd.filter(function (r) { return r.hsId === hsId && r.ngay >= tu && r.ngay <= den; }).sort(theoNgay);
    var coDiem = rows.filter(function (r) { return r.coMat && r.diem !== null && r.diem !== undefined && r.diem !== ''; });
    var tong = 0;
    coDiem.forEach(function (r) { tong += Number(r.diem); });
    return { rows: rows, coDiem: coDiem, tb: coDiem.length ? tong / coDiem.length : null,
      soVang: rows.filter(function (r) { return !r.coMat; }).length };
  };
  // Điểm từ mới (người dùng kiểm tra từ mới hằng ngày): mỗi em mỗi ngày một dòng trong bảng Cài đặt,
  // khóa "tm:<mã HS>:<ngày>", giá trị là chữ người dùng gõ (vd "35/40"). Không cần thêm cột ở máy chủ.
  L.khoaTuMoi = function (hsId, ngay) { return 'tm:' + hsId + ':' + ngay; };
  // Các buổi của một em từ ngày tu đến den: [{ngay, coMat, diem}]. Một ngày học 2 lớp: có mặt một lớp là có mặt;
  // buổi chỉ có điểm kiểm tra cũng là có mặt.
  L.buoiTuMoi = function (S, hsId, tu, den, cd) {
    if (!L.laNgay(tu)) return [];
    cd = cd || L.caiDat(S);
    var coMat = {};
    S.dd.forEach(function (r) {
      if (r.hsId !== hsId || !(r.ngay >= tu) || (den && r.ngay > den)) return;
      coMat[r.ngay] = coMat[r.ngay] || !!r.coMat;
    });
    return Object.keys(coMat).sort().map(function (n) {
      return { ngay: n, coMat: coMat[n], diem: String(cd[L.khoaTuMoi(hsId, n)] || '').trim() };
    });
  };
  // Phần gửi phụ huynh: các buổi có mặt đã có điểm từ mới; ngày nghỉ nằm giữa hai buổi có điểm thì ghi "nghỉ".
  // Trả { ds: [{ngay, diem}] (diem null = nghỉ), soDiem }
  L.tuMoiGui = function (S, hsId, tu, den, cd) {
    var ds = [], nghi = [], so = 0;
    L.buoiTuMoi(S, hsId, tu, den, cd).forEach(function (b) {
      if (!b.coMat) { if (so) nghi.push({ ngay: b.ngay, diem: null }); return; }
      if (!b.diem) return;
      ds = ds.concat(nghi); nghi = [];
      ds.push({ ngay: b.ngay, diem: b.diem }); so++;
    });
    return { ds: ds, soDiem: so };
  };
  // Mẫu người dùng duyệt 17/12: "Cháu gửi từ vựng 3 buổi gần đây của em ạ:" rồi "- Ngày 17/11: 35/40", ngày nghỉ ghi "nghỉ";
  // một điểm: "Cháu gửi điểm kiểm tra từ mới của em ngày 13/12: 35/40 ạ"
  function dongTuMoi(x, tm) {
    var toi = hoa(x.toi);
    if (tm.soDiem === 1) {
      var r = tm.ds.filter(function (v) { return v.diem !== null; })[0];
      return [toi + ' gửi điểm kiểm tra từ mới của ' + x.con + ' ngày ' + ngan(r.ngay) + ': ' + r.diem + ' ạ'];
    }
    return [toi + ' gửi từ vựng ' + tm.soDiem + ' buổi gần đây của ' + x.con + ' ạ:'].concat(tm.ds.map(function (v) {
      return '- Ngày ' + ngan(v.ngay) + ': ' + (v.diem === null ? 'nghỉ' : v.diem);
    }));
  }
  // Mẫu của người dùng: "Cháu gửi điểm kiểm tra ngày 5/12 của em: 9 điểm ạ" (nhiều bài thì liệt kê từng ngày)
  // tmTu (tùy chọn): ngày bắt đầu lấy điểm từ mới (tới ngày den) – ghép thêm sau phần điểm kiểm tra
  L.tinBaoDiem = function (S, hs, tu, den, nhanXet, cd, tmTu) {
    cd = cd || L.caiDat(S);
    var k = L.diemKhoang(S, hs.id, tu, den), x = L.xungHoHs(S, hs.id, cd), d = [], toi = hoa(x.toi);
    var tm = tmTu ? L.tuMoiGui(S, hs.id, tmTu, den, cd) : null;
    if (tm && !tm.soDiem) tm = null;
    if (k.coDiem.length === 1) {
      d.push(toi + ' gửi điểm kiểm tra ngày ' + ngan(k.coDiem[0].ngay) + ' của ' + x.con + ': ' + L.inDiem(k.coDiem[0].diem) + ' điểm ạ');
    } else if (k.coDiem.length) {
      d.push(toi + ' gửi điểm kiểm tra của ' + x.con + ' ạ:');
      k.coDiem.forEach(function (r) { d.push('- Ngày ' + ngan(r.ngay) + ': ' + L.inDiem(r.diem) + ' điểm'); });
    } else if (!tm) {
      d.push(toi + ' báo phụ huynh: ' + (tu === den ? 'ngày ' + ngan(tu) : 'từ ' + ngan(tu) + ' đến ' + ngan(den)) + ' ' + x.con + ' chưa có điểm kiểm tra ạ');
    }
    if (tm) d = d.concat(dongTuMoi(x, tm));
    var nx = String(nhanXet || '').trim();
    if (nx) d.push('Nhận xét: ' + nx);
    return kyTen(d, cd);
  };
  // Lần báo điểm gần nhất của một em (đến ngày muộn nhất; bằng nhau thì lần ghi sau)
  L.lanBaoCuoi = function (S, hsId) {
    var c = null;
    S.bd.forEach(function (b) {
      if (b.hsId !== hsId || !L.laNgay(b.denNgay)) return;
      if (!c || b.denNgay > c.denNgay || (b.denNgay === c.denNgay && String(b.luc || '') > String(c.luc || ''))) c = b;
    });
    return c;
  };
  // Khoảng báo điểm mặc định của từng em:
  //  - lần báo cuối đã tới hôm nay (vừa gửi xong) -> giữ đúng khoảng đó để gửi lại được;
  //  - còn lại -> từ ngày sau lần báo cuối (chưa báo lần nào: đầu tháng) đến hôm nay.
  L.khoangBaoHs = function (S, hsId, homNay) {
    var c = L.lanBaoCuoi(S, hsId);
    if (c && c.denNgay >= homNay && L.laNgay(c.tuNgay) && c.tuNgay <= c.denNgay) return { tu: c.tuNgay, den: c.denNgay, cu: c };
    var tu = c ? L.congNgay(c.denNgay, 1) : homNay.slice(0, 7) + '-01';
    if (tu > homNay) tu = homNay;
    return { tu: tu, den: homNay, cu: c };
  };

  // ---------- Thống kê ----------
  L.thongKeNam = function (S, nam) {
    var thang = [], tongPS = 0, tongThu = 0, tongBuoi = 0, theoLop = {};
    for (var i = 0; i < 12; i++) thang.push({ ym: nam + '-' + hai(i + 1), phien: {}, soBuoi: 0, phatSinh: 0, daThu: 0 });
    S.dd.forEach(function (r) {
      if (String(r.ngay).slice(0, 4) !== nam) return;
      if (L.khongTinhTien(r)) return;     // chỉ có điểm: không tính là buổi học
      var t = thang[+r.ngay.slice(5, 7) - 1];
      if (!t) return;
      var p = r.ngay + '|' + r.lopId;
      var l = theoLop[r.lopId] || (theoLop[r.lopId] = { phien: {}, soBuoi: 0, phatSinh: 0 });
      t.phien[p] = 1; l.phien[p] = 1;
      if (r.coMat) { var g = Number(r.hocPhi) || 0; t.phatSinh += g; l.phatSinh += g; }
    });
    // tiền thu tính vào tháng của NGÀY đóng (tiền thực nhận trong tháng)
    S.dt.forEach(function (p) {
      if (String(p.ngay || '').slice(0, 4) !== nam) return;
      var t = thang[+String(p.ngay).slice(5, 7) - 1];
      if (t) t.daThu += Number(p.soTien) || 0;
    });
    thang.forEach(function (t) {
      t.soBuoi = Object.keys(t.phien).length; delete t.phien;
      tongPS += t.phatSinh; tongThu += t.daThu; tongBuoi += t.soBuoi;
    });
    Object.keys(theoLop).forEach(function (k) { var l = theoLop[k]; l.soBuoi = Object.keys(l.phien).length; delete l.phien; });
    return { thang: thang, phatSinh: tongPS, daThu: tongThu, soBuoi: tongBuoi, theoLop: theoLop };
  };
  // Số tiền từng em còn thiếu tính tới hết tháng ym (mọi buổi có mặt tới hết ym - MỌI khoản đã đóng)
  L.soDu = function (S, hsId, ym) {
    var phi = 0, dong = 0;
    S.dd.forEach(function (r) { if (r.hsId === hsId && r.coMat && String(r.ngay).slice(0, 7) <= ym) phi += Number(r.hocPhi) || 0; });
    S.dt.forEach(function (p) { if (p.hsId === hsId) dong += Number(p.soTien) || 0; });
    return phi - dong;
  };
  L.dangNo = function (S, ym) {
    var ds = [];
    S.hs.forEach(function (h) { var n = L.soDu(S, h.id, ym); if (n > 0) ds.push({ hs: h, no: n }); });
    return ds.sort(function (a, b) { return b.no - a.no; });
  };

  if (typeof module === 'object' && module.exports) module.exports = L;
  else goc.DD = L;
})(this);
