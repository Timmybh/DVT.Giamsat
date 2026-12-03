const express = require('express');
const db = require('./db');
const queries = require('./queries');
const mock = require('./mock');
const { doiMa } = require('./maHiPro');

const router = express.Router();

// Chạy truy vấn theo tên: dữ liệu mẫu hoặc SQL Server thật. Câu dựng động (hàm) nhận thêm `arg`.
async function run(name, params, arg) {
  if (db.useMock()) return mock[name](params, arg);
  const q = queries[name];
  const t0 = Date.now();
  try {
    const rows = await db.query(typeof q === 'function' ? q(arg) : q, params);
    return rows.length && 'moCtpo' in rows[0] ? await moRongSBD(rows) : rows;
  } finally {
    // câu chạy chậm (> 3 giây) ghi ra log để biết câu nào nặng
    const ms = Date.now() - t0;
    if (ms > 3000) console.log(`[cham] ${name} ${ms} ms ${JSON.stringify(params).slice(0, 200)}`);
  }
}

// Dòng SBD "Lấy tất cả SIZE" để trống size (queries.js SBD_MO): tách theo size breakdown PO chi tiết x TiLe,
// màu so theo chuanMau; PO chi tiết không có màu đó thì giữ nguyên dòng. Sau đó gộp lại các dòng trùng (cộng soLuong).
async function moRongSBD(rows) {
  const can = rows.filter((r) => r.moCtpo != null);
  let theoMau = new Map();
  if (can.length) {
    const ids = [...new Set(can.map((r) => r.moCtpo))];
    const po = [];
    for (let i = 0; i < ids.length; i += 1000) {
      const phan = ids.slice(i, i + 1000);
      po.push(...await db.query(queries.poSBD({ n: phan.length }), Object.fromEntries(phan.map((v, j) => [`c${j}`, v]))));
    }
    theoMau = po.reduce((m, x) => { const k = `${x.ctpo}|${chuanMau(x.mau)}`; (m.get(k) || m.set(k, []).get(k)).push(x); return m; }, new Map());
  }
  const tts = new Map(rows.filter((r) => r.thuTuSize != null).map((r) => [`${r.maHang ?? ''}|${chuanSize(r.size)}`, r.thuTuSize]));
  const gop = new Map();
  const bo = new Set(['soLuong', 'moCtpo', 'moTiLe', 'thuTu', 'thuTuSize']);
  const them = (r) => {
    const k = JSON.stringify(Object.keys(r).filter((c) => !bo.has(c)).map((c) => r[c]));
    const g = gop.get(k);
    if (!g) { gop.set(k, r); return; }
    g.soLuong = Number(g.soLuong || 0) + Number(r.soLuong || 0);
    ['thuTu', 'thuTuSize'].forEach((c) => { if (r[c] != null && (g[c] == null || r[c] < g[c])) g[c] = r[c]; });
  };
  rows.forEach(({ moCtpo, moTiLe, ...r }) => {
    const ps = moCtpo != null ? theoMau.get(`${moCtpo}|${chuanMau(r.mau)}`) : null;
    if (!ps) { them(r); return; }
    ps.forEach((x) => them({
      ...r, size: x.size, soLuong: Math.round(Number(x.sl || 0) * Number(moTiLe ?? 100) / 100),
      ...('thuTu' in r ? { thuTu: x.thuTu } : {}),
      ...('thuTuSize' in r ? { thuTuSize: tts.get(`${r.maHang ?? ''}|${chuanSize(x.size)}`) ?? null } : {}),
    }));
  });
  return [...gop.values()];
}

// PO có lệnh cho XN nhưng chưa phân bổ (src/chuaPhanBo.js); dữ liệu mẫu dùng mock keHoachChuaPhanBo(Size)
const { docChuaPhanBo } = require('./chuaPhanBo');
const { docBtpLenh, docMayMau } = require('./btpLenh');
const chuaPB = (p, theoSize) => (db.useMock() ? mock[theoSize ? 'keHoachChuaPhanBoSize' : 'keHoachChuaPhanBo'](p) : docChuaPhanBo(p, theoSize));

function handle(name, getParams) {
  return async (req, res) => {
    try {
      res.json(await run(name, await getParams(req)));
    } catch (err) {
      console.error(`[${name}]`, err.message);
      res.status(err.status || 500).json({ error: err.message });
    }
  };
}

const iso = (d) => d.toISOString().slice(0, 10);
const today = () => iso(new Date());
const daysAgo = (n) => iso(new Date(Date.now() - n * 86400000));

// Bảng CUTTING lưu xí nghiệp dạng 'XN1'; lấy số trong tên xí nghiệp (như DH-DVT)
let xnCache;
async function xnNum(xn) {
  if (!xnCache) xnCache = await run('xiNghiep', {});
  const row = xnCache.find((x) => x.ma === String(xn));
  const m = /(\d+)/.exec(row ? row.ten : '');
  return m ? String(Number(m[1])) : '';
}
async function xnCode(xn) {
  const n = await xnNum(xn);
  return n ? `XN${n}` : '';
}

// Tên xí nghiệp ghi nhiều kiểu ('XN1', 'XÍ NGHIỆP MAY 1', 1): lấy số như DH-DVT; phòng ban -> null
const XN_RE = /(?:XN|X[ÍI] ?NGHI[ỆE]P(?: MAY)?)\s*0?(\d)/i;
const xnOf = (raw) => {
  if (raw == null) return null;
  if (/^\s*\d+\s*$/.test(String(raw))) return String(Number(raw));
  const m = XN_RE.exec(String(raw));
  return m ? String(Number(m[1])) : null;
};
// Số tổ: '7', 'Chuyền 07', 'TỔ 7' -> '7'
const lineOf = (raw) => {
  const m = /(\d+)/.exec(String(raw ?? ''));
  return m ? String(Number(m[1])) : String(raw ?? '').trim();
};

// Chuyền HiPro -> xí nghiệp / tổ eGMF: ưu tiên khóa nối CumId (DM_Chuyen.IdChuyenOMM) của HiPro,
// không có thì theo config/ma-to-hipro.json, cuối cùng lấy số trong tên. Danh mục tổ nạp lại mỗi 10 phút.
let cumMap = new Map();
let cumLuc = 0;
async function napCum() {
  if (Date.now() - cumLuc < 600000) return;
  cumLuc = Date.now();
  try {
    cumMap = new Map((await run('cumChuyen', {})).map((r) => [String(r.cumId), { xn: xnOf(r.xnTen), to: lineOf(r.maTo) }]));
  } catch (e) { console.error('[cumChuyen]', e.message); }
}
const hp = (r) => (r.cumId != null && cumMap.get(String(r.cumId))) || doiMa(r.xn, r.line, xnOf, lineOf);

// Chạy truy vấn rồi lọc theo xí nghiệp (cột xn dạng tên) và chuẩn hóa số tổ. laHiPro: đổi mã HiPro sang eGMF
function handleXn(name, getParams, laHiPro = false) {
  return async (req, res) => {
    try {
      const n = await xnNum(req.query.xn);
      const rows = await run(name, await getParams(req));
      if (laHiPro) {
        await napCum();
        res.json(rows.map((r) => { const m = hp(r); return { ...r, xn: m.xn, line: m.to }; }).filter((r) => r.xn === n));
        return;
      }
      res.json(rows.filter((r) => r.xn === undefined || xnOf(r.xn) === n)
        .map((r) => (r.line !== undefined ? { ...r, line: lineOf(r.line) } : r)));
    } catch (err) {
      console.error(`[${name}]`, err.message);
      res.status(err.status || 500).json({ error: err.message });
    }
  };
}

router.get('/status', (req, res) => res.json({ mock: db.useMock() }));
router.get('/xi-nghiep', handle('xiNghiep', () => ({})));
router.get('/to', handle('to', (req) => ({ xn: req.query.xn })));
// Kế hoạch phân bổ + SL đã sản xuất (HiPro, đạt lũy kế từ ngày vào chuyền sớm nhất đến hôm nay, theo tổ x mã hàng)
// Màn kế hoạch đi từ lệnh: Ngày lệnh (lenhTu..lenhDen, bắt buộc) lấy lệnh gốc Bravo
// + điều chỉnh / thu hồi và PO của chúng (lenhKy, 1 lần gửi, giữ 5 phút); rồi ghép kế hoạch theo PO,
// Ngày SX từ (tuNgay) / đến (denNgay) để trống bên nào thì không lọc bên đó.
const cacheLenh = new Map();
async function lenhTheoNgay(lenhTu, lenhDen) {
  if (db.useMock()) return { ds: '', list: [], theoPO: new Map() };
  const k = `${lenhTu}|${lenhDen}`;
  const c = cacheLenh.get(k);
  if (c && Date.now() - c.t < 5 * 60000) return c;
  const gom = new Map(); // po|lệnh -> 1 dòng lệnh (như cột lệnh của keHoachPhanBo)
  {
    (await run('lenhKy', { lenhTu, lenhDen })).forEach((r) => {
      const po = String(r.po ?? '').trim();
      if (!po) return;
      const key = `${po}|${r.lenhSX}`;
      const x = gom.get(key) || gom.set(key, { po, lenhSX: r.lenhSX, typeCt: 0, lenhGoc: '', ngayLenh: null, slLenh: 0, dept: '' }).get(key);
      x.slLenh += Number(r.slLenh || 0);
      x.typeCt = Math.max(x.typeCt, Number(r.typeCt || 0));
      if (r.lenhGoc > x.lenhGoc) x.lenhGoc = r.lenhGoc;
      if (r.dept > x.dept) x.dept = r.dept;
      if (r.ngayLenh && (!x.ngayLenh || new Date(r.ngayLenh) < new Date(x.ngayLenh))) x.ngayLenh = r.ngayLenh;
    });
  }
  const theoPO = new Map();
  gom.forEach((x) => (theoPO.get(x.po) || theoPO.set(x.po, []).get(x.po)).push(x));
  const kq = { t: Date.now(), ds: `;${[...theoPO.keys()].join(';')};`, list: [...theoPO.keys()], theoPO };
  cacheLenh.set(k, kq);
  return kq;
}
// Tình trạng kế hoạch (OMM_KeHoachThang.TinhTrang) ra chữ; mã lạ giữ nguyên
// Như phần mềm kế hoạch: MoiTao = Kế hoạch. PO có lệnh mà chưa có kế hoạch ở XN: Chưa phân chuyền (đã có trong OMM) / Chưa đăng ký (chưa có)
const TEN_TT = { moitao: 'Kế hoạch', chonhapkho: 'Chờ nhập kho', hoanthanh: 'Hoàn thành', 'hoànthành': 'Hoàn thành', huyconpl: 'Huỷ có NPL', huychuanpl: 'Huỷ chưa NPL' };
const tenTT = (v) => { const s = String(v ?? '').trim(); return s ? TEN_TT[s.replace(/\s+/g, '').toLowerCase()] || s : 'Kế hoạch'; };
const tinhTrangKH = (x) => { const a = tenTT(x.ttMin); const b = tenTT(x.ttMax); return a === b ? a : `${a} / ${b}`; };
const loaiLenhCua = (t) => ({ 2: 'Lệnh thu hồi', 1: 'Lệnh điều chỉnh', 0: 'Lệnh gốc' }[Number(t)]);
// Dòng như keHoachPhanBo: kế hoạch tổ x PO (khTheoLenhKy, 1 lần gửi) x mỗi lệnh của PO; SL kế hoạch ghi ở dòng lệnh đầu
async function docKeHoachTheoLenh(p, lenh) {
  const out = [];
  {
    const kh = await run('khTheoLenhKy', { xn: p.xn, tuNgay: p.tuNgay, denNgay: p.denNgay, lenhTu: p.lenhTu, lenhDen: p.lenhDen });
    kh.forEach((x) => {
      const ls = (lenh.theoPO.get(String(x.po ?? '').trim()) || []).slice()
        .sort((a, b) => a.typeCt - b.typeCt || String(a.lenhSX).localeCompare(String(b.lenhSX)));
      x.tinhTrang = tinhTrangKH(x);
      if (!ls.length) { out.push({ ...x }); return; }
      ls.forEach((l, j) => out.push({
        maTo: x.maTo, tenTo: x.tenTo, maHang: x.maHang, po: x.po, lenhSX: l.lenhSX, ngayLenh: l.ngayLenh, slLenh: l.slLenh,
        lenhGoc: l.lenhGoc, dept: l.dept, typeCt: l.typeCt, loaiLenh: loaiLenhCua(l.typeCt),
        soLuong: j === 0 ? x.soLuong : null, tinhTrang: x.tinhTrang, ngayVaoChuyen: x.ngayVaoChuyen, ngayBatDau: x.ngayBatDau, ngayKetThuc: x.ngayKetThuc,
      }));
    });
  }
  return out;
}
// Tab Theo size: 1 lần gửi, PO lấy từ bảng tạm #lenh (lệnh trong khoảng Ngày lệnh) như khTheoLenhKy,
// không truyền danh sách PO thành hàng nghìn tham số (chậm hơn SSMS nhiều lần)
async function chayTheoPO(name, p) {
  const { dsPOList: _ds, dsPO: _s, ...pp } = p;
  if (db.useMock()) return run(name, p);
  return run(name, pp, { nPO: 'lenh' });
}
async function khoangKH(q) {
  const { tuNgay = '', denNgay = '' } = q;
  const { lenhTu = '', lenhDen = '' } = q;
  if (!lenhTu || !lenhDen) throw Object.assign(new Error('Thiếu Ngày lệnh (từ ngày - đến ngày là bắt buộc)'), { status: 400 });
  const lenh = await lenhTheoNgay(lenhTu, lenhDen);
  return { tuNgay, denNgay, lenhTu, lenhDen, dsPO: lenh.ds, dsPOList: lenh.list, lenh };
}
// Thứ tự như ORDER BY của keHoachPhanBo (chạy theo lô PO thì phải sắp lại)
const sapKH = (rs) => rs.sort((a, b) => String(a.maTo ?? '').length - String(b.maTo ?? '').length || String(a.maTo ?? '').localeCompare(String(b.maTo ?? ''))
  || new Date(a.ngayBatDau) - new Date(b.ngayBatDau) || String(a.po ?? '').localeCompare(String(b.po ?? '')) || String(a.lenhSX ?? '').localeCompare(String(b.lenhSX ?? '')));
// SL may mẫu (phiếu điều tiết) theo lệnh: ghi vào dòng đầu tiên của mỗi lệnh để tổng không bị nhân khi lệnh chia nhiều tổ / PO /
// phiếu / size. Ô lệnh có thể ghi nhiều lệnh 'A;B' (phiếu cấp): cộng mẫu các lệnh chưa ghi ở dòng trước
// Mùa theo lệnh: Map LỆNH (in hoa) -> mùa, đọc theo lô 1000 tham số
async function docMua(ds) {
  const kq = new Map();
  const ds2 = [...new Set(ds.map((l) => String(l ?? '').replace(/;\s*$/, '').trim().toUpperCase()).filter(Boolean))];
  for (let i = 0; i < ds2.length; i += 1000) {
    const lo = ds2.slice(i, i + 1000);
    (await run('muaTheoLenh', Object.fromEntries(lo.map((l, j) => [`l${j}`, l])), { n: lo.length })).forEach((r) => kq.set(String(r.lenhSX).trim().toUpperCase(), r.mua || ''));
  }
  return kq;
}
async function ganMua(rows) {
  const m = await docMua(rows.map((r) => r.lenhSX));
  return rows.map((r) => ({ ...r, mua: m.get(String(r.lenhSX ?? '').replace(/;\s*$/, '').trim().toUpperCase()) || '' }));
}
// Mùa của các lệnh (?l=A,B): { A: 'SS27', ... }
router.get('/mua-lenh', async (req, res) => {
  try {
    const ds = String(req.query.l || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 500);
    res.json(Object.fromEntries(await docMua(ds)));
  } catch (err) {
    console.error('[muaLenh]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
async function ganMayMau(rows, lenhCua) {
  const tach = (r) => String(lenhCua(r) ?? '').toUpperCase().split(';').map((x) => x.trim()).filter(Boolean);
  const ds = [...new Set(rows.flatMap(tach))];
  const mm = new Map();
  (db.useMock() ? new Map(ds.map((l) => [l, mock.mayMau(l)])) : await docMayMau(ds)).forEach((v, k) => mm.set(String(k).toUpperCase(), v));
  const daGhi = new Set();
  return rows.map((r) => {
    const moi = tach(r).filter((l) => !daGhi.has(l));
    if (!moi.length) return { ...r, slMayMau: null };
    moi.forEach((l) => daGhi.add(l));
    return { ...r, slMayMau: moi.reduce((t, l) => t + (mm.get(l) || 0), 0) };
  });
}
// Lệnh thu hồi chưa hoàn thiện của các PO (đọc theo lô 1000 PO)
async function docThuHoiCho(dsPO) {
  const ds = [...new Set(dsPO.map((x) => String(x ?? '').trim()).filter(Boolean))];
  const kq = [];
  for (let i = 0; i < ds.length; i += 1000) {
    const lo = ds.slice(i, i + 1000);
    kq.push(...await run('thuHoiChoPO', Object.fromEntries(lo.map((v, j) => [`p${j}`, v])), { n: lo.length }));
  }
  return kq;
}
// Cột "Thu hồi?": cộng SL thu hồi chưa hoàn thiện theo lệnh gốc x PO, ghi vào dòng đầu của lệnh gốc đó (không có thì dòng đầu của PO)
async function ganThuHoi(rows) {
  const th = await docThuHoiCho(rows.map((r) => r.po));
  const g = new Map();
  th.forEach((t) => {
    const k = `${t.lenhGoc}|${t.po}`;
    const x = g.get(k) || g.set(k, { lenhGoc: t.lenhGoc, po: t.po, sl: 0, ds: new Map() }).get(k);
    x.sl += Number(t.sl || 0); x.ds.set(t.lenhSX, t.trangThai);
  });
  const out = rows.map((r) => ({ ...r }));
  g.forEach((x) => {
    const r = out.find((o) => String(o.po ?? '').trim() === x.po && o.lenhSX === x.lenhGoc && o.thuHoiCho == null)
      || out.find((o) => String(o.po ?? '').trim() === x.po && o.thuHoiCho == null);
    if (!r) return;
    r.thuHoiCho = x.sl;
    r.thuHoiLenh = [...x.ds].map(([l, tt]) => `${l} (trạng thái ${tt})`).join(', ');
  });
  return out;
}
router.get('/ke-hoach-phan-bo', async (req, res) => {
  try {
    const { dsPOList, lenh, ...pk } = { xn: req.query.xn, ...(await khoangKH(req.query)) };
    const n = await xnNum(req.query.xn);
    // PO đã có lệnh cho xí nghiệp (DeptCode M<n>) nhưng chưa phân bổ cho tổ nào: hiện cuối bảng, tổ trống, SL kế hoạch trống
    const [rows0, chua] = await Promise.all([(db.useMock() ? run('keHoachPhanBo', pk) : docKeHoachTheoLenh(pk, lenh)).then(sapKH), n ? chuaPB({ ...pk, dept: `M${n}` }, false) : []]);
    // Mỗi tổ x PO: ưu tiên lệnh đúng DeptCode của XN (theoXN), rồi ẩn lệnh gốc đã thu hồi về 0 (gốc + điều chỉnh / thu hồi = 0)
    // khi còn lệnh khác > 0; SL kế hoạch chuyển về dòng đầu còn lại.
    const nhomTP = new Map();
    rows0.forEach((r) => { const k = `${r.maTo}|${r.po}`; (nhomTP.get(k) || nhomTP.set(k, []).get(k)).push(r); });
    const rows = [];
    nhomTP.forEach((rs) => {
      const sl = rs.find((r) => r.soLuong != null)?.soLuong ?? null;
      const coLenh = rs.filter((r) => r.lenhSX);
      if (!coLenh.length) { rows.push(...rs); return; }
      const gocCua = (r) => (Number(r.typeCt) > 0 && r.lenhGoc ? r.lenhGoc : r.lenhSX);
      // lọc XN theo lệnh gốc: lệnh điều chỉnh / thu hồi đi theo lệnh gốc
      const gocs = new Map();
      coLenh.forEach((r) => { const g = gocCua(r); const x = gocs.get(g) || { lenhSX: g, dept: '', slLenh: 0, ds: [] }; x.ds.push(r); x.slLenh += Number(r.slLenh || 0); if (gocCua(r) === r.lenhSX) x.dept = r.dept; gocs.set(g, x); });
      const giu = boLenh0(theoXN([...gocs.values()], n));
      const ds = giu.flatMap((g) => g.ds);
      ds.forEach((r, i) => { r.soLuong = i === 0 ? sl : null; });
      rows.push(...ds);
    });
    const dongChua = chua.map((l) => ({
      maTo: '', tenTo: '', maHang: l.maHang, po: l.po, lenhSX: l.lenhSX, slLenh: Number(l.slLenh || 0), loaiLenh: 'Lệnh gốc',
      soLuong: null, ngayLenh: l.ngayLenh, chuaPhanBo: true, tinhTrang: l.daDangKy === false ? 'Chưa đăng ký' : 'Chưa phân chuyền',
    }));
    if (!rows.length) return res.json(await ganMua(await ganThuHoi(await ganMayMau(dongChua, (r) => r.lenhSX))));
    const tu = rows.reduce((m, r) => { const d = new Date(r.ngayVaoChuyen || r.ngayBatDau); return d < m ? d : m; }, new Date());
    // SL SX = may ra HiPro (đạt + sửa + điều chỉnh lũy kế), chỉ đọc các PO của bảng và cả bảng lưu trữ pro_nscl_MM_YYYY
    // (trước đây đọc mọi PO mọi nhà máy, chỉ bảng tháng hiện hành nên PO may từ tháng trước bị thiếu SL)
    const dsPO = [...new Set(rows.map((r) => String(r.po ?? '').trim()).filter(Boolean))];
    const tuNgaySX = ymd(tu);
    const { sx: sx0 } = db.useMock()
      ? { sx: (await run('sanLuongTheoHang', {})).map((r) => ({ ...r, mayRaLK: r.slSX })) }
      : await docMayRa(tuNgaySX, tuNgaySX, today(), dsPO.length <= 2000 ? dsPO : []);
    const sx = sx0.map((r) => ({ ...r, slSX: Number(r.mayRaLK || 0) }));
    // Khớp HiPro theo tổ x PO; nếu tổ x mã hàng chỉ có 1 PO kế hoạch mà không khớp PO thì lấy tổng theo tổ x mã hàng
    const up = (v) => String(v ?? '').trim().toUpperCase();
    const theoPO = new Map();
    const theoHang = new Map();
    const cong = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
    sx.map((r) => ({ ...r, ...hp(r) })).filter((r) => r.xn === n).forEach((r) => {
      cong(theoPO, `${r.to}|${up(r.po)}`, Number(r.slSX || 0));
      cong(theoHang, `${r.to}|${up(r.maHang)}`, Number(r.slSX || 0));
    });
    const soPO = new Map();
    rows.filter((r) => r.soLuong != null).forEach((r) => cong(soPO, `${lineOf(r.maTo)}|${up(r.maHang)}`, 1));
    const ra = rows.map((r) => {
      const kHang = `${lineOf(r.maTo)}|${up(r.maHang)}`;
      const kPO = `${lineOf(r.maTo)}|${up(r.po)}`;
      if (r.soLuong == null) return r; // dòng lệnh thứ 2 trở đi của cùng tổ x PO: SL kế hoạch / SX đã ghi ở dòng đầu
      const slSX = theoPO.has(kPO) ? theoPO.get(kPO) : (soPO.get(kHang) === 1 ? theoHang.get(kHang) || 0 : 0);
      return { ...r, slSX, conLai: Math.max(Number(r.soLuong || 0) - slSX, 0) };
    }).concat(dongChua);
    res.json(await ganMua(await ganThuHoi(await ganMayMau(ra, (r) => (Number(r.typeCt) > 0 && r.lenhGoc ? r.lenhGoc : r.lenhSX)))));
  } catch (err) {
    console.error('[keHoachPhanBo]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
// Kế hoạch theo size: SL phân bổ (SBD, theo tổ) ghép với SL kế hoạch của lệnh (Bravo, theo PO x màu x size).
// Ghép theo PO + màu (bangMau: tên SBD -> mã màu Bravo) + size chuẩn hóa; mỗi lệnh 1 dòng. Dòng lệnh không ghép được SBD vẫn hiện (tổ trống).
// SL đặt / đã xuất / đã nhận BTP (phiếu cấp, lũy kế) ghép vào dòng tab Theo size theo tổ x PO x màu x size.
// Màu so như SL lệnh (bangMau); dòng SBD không chia size thì cộng mọi size của màu đó. Dòng chưa có tổ thì để trống.
async function ganDatSize(out, nXN, kMau) {
  const dsPO = [...new Set(out.filter((r) => r.maTo).map((r) => String(r.po ?? '').trim()).filter(Boolean))];
  const dat = [];
  for (let i = 0; i < dsPO.length; i += 1000) {
    const phan = dsPO.slice(i, i + 1000);
    dat.push(...await run('datTheoSize', { xnCode: nXN ? `XN${nXN}` : '', ...Object.fromEntries(phan.map((v, j) => [`p${j}`, v])) }, { n: phan.length, rows: out }));
  }
  const cong = (m, k, d) => { const g = m.get(k) || m.set(k, { slDat: 0, slXuat: 0, slNhan: 0 }).get(k); g.slDat += Number(d.slDat || 0); g.slXuat += Number(d.slXuat || 0); g.slNhan += Number(d.slNhan || 0); };
  const theoSize = new Map();
  const theoMau = new Map();
  dat.forEach((d) => {
    const k = `${String(d.maTo ?? '').trim()}|${String(d.po ?? '').trim()}|${kMau(d.po, d.mau)}`;
    cong(theoSize, `${k}|${chuanSize(d.size)}`, d);
    cong(theoMau, k, d);
  });
  out.forEach((r) => {
    if (!r.maTo) return;
    const k = `${String(r.maTo).trim()}|${String(r.po ?? '').trim()}|${kMau(r.po, r.mau)}`;
    const g = chuanSize(r.size) ? theoSize.get(`${k}|${chuanSize(r.size)}`) : theoMau.get(k);
    Object.assign(r, g || { slDat: 0, slXuat: 0, slNhan: 0 });
  });
}
router.get('/ke-hoach-phan-bo/theo-size', async (req, res) => {
  try {
    const { dsPOList, lenh: _l, ...p } = { xn: req.query.xn, ...(await khoangKH(req.query)) };
    const nXN = await xnNum(req.query.xn);
    const [sbd, lenh, chua] = await Promise.all([chayTheoPO('keHoachTheoSize', { ...p, dsPOList }), chayTheoPO('lenhTheoSize', { ...p, dsPOList }),
      nXN ? chuaPB({ ...p, dept: `M${nXN}` }, true) : []]);
    const kMau = bangMau(sbd, lenh);
    const poS = (po) => String(po ?? '').trim();
    const theoKhoa = new Map();
    lenh.forEach((l) => { const k = `${poS(l.po)}|${khoaMa(l.mau)}|${chuanSize(l.size)}`; (theoKhoa.get(k) || theoKhoa.set(k, []).get(k)).push(l); });
    // SBD nhập theo màu, không có size (vd PO 4558955102FOA409991): ghép theo PO x màu, SL lệnh = tổng các size của màu đó theo từng lệnh
    const theoMau = new Map();
    lenh.forEach((l) => { const k = `${poS(l.po)}|${khoaMa(l.mau)}`; (theoMau.get(k) || theoMau.set(k, []).get(k)).push(l); });
    const gopSize = (ls) => {
      const m = new Map();
      ls.forEach((l) => {
        const g = m.get(l.lenhSX);
        if (!g) m.set(l.lenhSX, { ...l, size: '', slLenh: Number(l.slLenh || 0) });
        else {
          g.slLenh += Number(l.slLenh || 0);
          if (l.ngayLenh && (!g.ngayLenh || l.ngayLenh < g.ngayLenh)) g.ngayLenh = l.ngayLenh;
        }
      });
      return [...m.values()];
    };
    const daGhep = new Set();
    const out = [];
    sbd.forEach((r) => {
      const tatCa = chuanSize(r.size)
        ? theoKhoa.get(`${poS(r.po)}|${kMau(r.po, r.mau)}|${chuanSize(r.size)}`) || []
        : theoMau.get(`${poS(r.po)}|${kMau(r.po, r.mau)}`) || [];
      tatCa.forEach((l) => daGhep.add(l));
      if (!chuanSize(r.size)) {
        const ls = boLenh0(theoXN(gopSize(tatCa), nXN));
        if (!ls.length) out.push({ ...r, lenhSX: null, slLenh: null, slPhanBo: Number(r.soLuong || 0) });
        ls.forEach((l) => out.push({ ...r, lenhSX: l.lenhSX, ngayLenh: l.ngayLenh, slLenh: l.slLenh, slPhanBo: Number(r.soLuong || 0) }));
        return;
      }
      tatCa.forEach((l) => daGhep.add(l));
      const ls = boLenh0(theoXN(tatCa, nXN));
      if (!ls.length) out.push({ ...r, lenhSX: null, slLenh: null, slPhanBo: Number(r.soLuong || 0) });
      ls.forEach((l) => out.push({ ...r, lenhSX: l.lenhSX, ngayLenh: l.ngayLenh, slLenh: Number(l.slLenh || 0), slPhanBo: Number(r.soLuong || 0) }));
    });
    // thứ tự size cho dòng lệnh lẻ: lấy theo size cùng mã hàng nếu có
    const tts = new Map(sbd.map((r) => [`${r.maHang}|${chuanSize(r.size)}`, r.thuTuSize]));
    lenh.filter((l) => !daGhep.has(l)).forEach((l) => out.push({
      maTo: '', maHang: l.maHang, po: l.po, mau: l.mau, size: l.size, lenhSX: l.lenhSX, ngayLenh: l.ngayLenh, slLenh: Number(l.slLenh || 0), slPhanBo: null,
      thuTuSize: tts.get(`${l.maHang}|${chuanSize(l.size)}`) ?? null,
    }));
    // PO đã có lệnh cho xí nghiệp nhưng chưa phân bổ cho tổ nào (kể cả chưa đưa vào OMM)
    chua.forEach((l) => out.push({
      maTo: '', maHang: l.maHang, po: l.po, mau: l.mau, size: l.size, lenhSX: l.lenhSX, slLenh: Number(l.slLenh || 0), slPhanBo: null,
      thuTuSize: tts.get(`${l.maHang}|${chuanSize(l.size)}`) ?? null, chuaPhanBo: true, ngayLenh: l.ngayLenh,
    }));
    await ganDatSize(out, nXN, kMau);
    res.json(out);
  } catch (err) {
    console.error('[keHoachTheoSize]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
// Chi tiết size theo lệnh Bravo của 1 dòng Theo PO: lệnh đã chọn (gom cả điều chỉnh / thu hồi);
// dòng không có lệnh thì lấy lệnh của PO theo XN, bỏ lệnh đã thu hồi về 0.
router.get('/ke-hoach-phan-bo/lenh-size', async (req, res) => {
  try {
    const po = String(req.query.po || '').trim();
    const lenhSX = String(req.query.lenh || '').trim();
    if (!po) return res.json([]);
    const rows = await run('lenhSizePO', { po });
    let ds;
    if (lenhSX) ds = [lenhSX];
    else {
      const theoLenh = new Map();
      rows.forEach((r) => {
        const g = theoLenh.get(r.lenhSX) || theoLenh.set(r.lenhSX, { lenhSX: r.lenhSX, dept: r.dept, slLenh: 0 }).get(r.lenhSX);
        g.slLenh += Number(r.slLenh || 0);
      });
      ds = boLenh0(theoXN([...theoLenh.values()], await xnNum(req.query.xn))).map((l) => l.lenhSX);
    }
    res.json(rows.filter((r) => ds.includes(r.lenhSX)).map((r) => ({ lenhSX: r.lenhSX, mau: r.mau, size: r.size, slLenh: Number(r.slLenh || 0) })));
  } catch (err) {
    console.error('[lenhSize]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
// Màu x size của lệnh thu hồi chưa hoàn thiện của 1 PO (lọc theo lệnh gốc nếu có)
router.get('/ke-hoach-phan-bo/thu-hoi-size', async (req, res) => {
  try {
    const po = String(req.query.po || '').trim();
    const lenh = String(req.query.lenh || '').trim();
    if (!po) return res.json([]);
    const rows = (await docThuHoiCho([po])).filter((r) => !lenh || r.lenhGoc === lenh);
    res.json(rows.map((r) => ({ lenhSX: r.lenhSX, lenhGoc: r.lenhGoc, trangThai: r.trangThai, mau: r.mau, size: r.size, sl: Number(r.sl || 0) })));
  } catch (err) {
    console.error('[thuHoiSize]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
router.get('/ke-hoach-phan-bo/size', handle('keHoachSize', async (req) => ({
  xn: req.query.xn, ...(({ dsPOList, lenh: _l, ...k }) => k)(await khoangKH(req.query)), to: req.query.to || '', maHang: req.query.maHang || '', po: req.query.po || '',
})));
router.get('/phieu-cap-btp', async (req, res) => {
  try {
    const rows = await run('phieuCapBTP', {
      xnCode: await xnCode(req.query.xn), to: req.query.to,
      tuNgay: req.query.tuNgay || daysAgo(30), denNgay: req.query.denNgay || today(),
    });
    // SL may mẫu theo lệnh, ghi ở phiếu đầu tiên (ngày nhận sớm nhất) của mỗi lệnh
    const thuTu = rows.map((r, i) => [r, i]).sort(([a], [b]) => String(a.ngayNhan).localeCompare(String(b.ngayNhan)));
    const gan = await ganMayMau(thuTu.map(([r]) => r), (r) => r.lenhSX);
    const kq = []; thuTu.forEach(([, i], j) => { kq[i] = gan[j]; });
    res.json(kq);
  } catch (err) {
    console.error('[phieuCapBTP]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
// Chi tiết đặt BTP + SL KH (SBD) theo tổ x PO x màu x size.
// Màu / size giữa phiếu cấp và SBD ghi khác kiểu ('UK6-8/EUS(L31)' vs 'UK 6-8 / EU S'): bỏ khoảng trắng, bỏ '(...)' cuối, so chữ hoa;
// màu không khớp nguyên văn thì ghép qua mã màu Bravo (bangMau).
const chuanSize = (v) => String(v ?? '').toUpperCase().replace(/\([^)]*\)\s*$/, '').replace(/\s+/g, '');
const chuanMau = (v) => String(v ?? '').toUpperCase().replace(/\s+/g, '');
// Ghép màu tên (SBD / phiếu cấp: '8990370-JERSEY …', '8380664 LS TS …', '01-PUMARED', 'MID SKI 900 …')
// với mã màu Bravo (ColorCode: '8990370', '01-PUMARED', '8995516'). Thứ tự:
//  (a) trùng hẳn (bỏ khoảng trắng, không phân biệt hoa thường)
//  (b) tên = mã + khoảng trắng / '-' / '/' + phần tên (mã phải khớp nguyên cụm: '54' không khớp mã '5')
//  (c) trong 1 PO, sau (a)(b) còn đúng 1 tên và 1 mã chưa ghép thì ghép với nhau (trừ tên mở đầu bằng mã số riêng); nhiều hơn thì để trống
// Lệnh bị thu hồi hết (lệnh gốc + lệnh thu hồi TypeCt 2 cộng về 0) mà cùng PO x màu x size đã có lệnh khác > 0 thì bỏ,
// vd LYLT-0141 (539) + LYLT-0169 thu hồi (-539) = 0, thay bằng LYLT-0170 (539). Nếu chỉ có lệnh 0 thì giữ để thấy đã thu hồi.
const boLenh0 = (ls) => (ls.some((l) => Number(l.slLenh || 0) !== 0) ? ls.filter((l) => Number(l.slLenh || 0) !== 0) : ls);
// Lệnh Bravo ghi xí nghiệp may ở DeptCode ('M1' = XN1, 'M2' = XN2…). Cùng PO x màu x size có lệnh của đúng XN thì chỉ lấy lệnh đó,
// không có thì giữ tất cả (lệnh chưa ghi DeptCode / ghi kiểu khác).
const theoXN = (ls, n) => {
  if (!n) return ls;
  const dung = ls.filter((l) => String(l.dept ?? '').trim().toUpperCase() === `M${n}`);
  return dung.length ? dung : ls;
};
const hoaMau = (v) => String(v ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
const khopMau = (ten, ma) => {
  const t = hoaMau(ten); const m = hoaMau(ma);
  if (!m) return 0;
  if (t.replace(/ /g, '') === m.replace(/ /g, '')) return 2;
  return t.startsWith(m) && /^[ \-/]/.test(t.slice(m.length)) ? 1 : 0;
};
const khoaMa = (ma) => `MA:${chuanMau(ma)}`;
// tens: [{ po, mau }] (SBD), mas: [{ po, mau }] (Bravo). Trả hàm (po, ten) -> khóa màu, so được với khoaMa(mã Bravo).
// Tên chưa có trong tens (vd màu trên phiếu cấp) thì: trùng chuỗi với tên SBD -> khóa của tên đó, không thì (a)(b), không thì theo chuỗi.
function bangMau(tens, mas, poKey = (v) => String(v ?? '').trim()) {
  const theoPO = new Map();
  const lay = (po) => theoPO.get(po) || theoPO.set(po, { tens: new Map(), mas: new Set() }).get(po);
  tens.forEach((r) => { if (String(r.mau ?? '').trim()) lay(poKey(r.po)).tens.set(chuanMau(r.mau), r.mau); });
  mas.forEach((r) => { if (String(r.mau ?? '').trim()) lay(poKey(r.po)).mas.add(hoaMau(r.mau)); });
  const timMa = (ten, mas) => {
    let tot = null; let diem = 0;
    mas.forEach((m) => { const d = khopMau(ten, m); if (d > diem || (d && d === diem && m.length > tot.length)) { tot = m; diem = d; } });
    return tot;
  };
  const kq = new Map();
  theoPO.forEach((g, po) => {
    const conTen = []; const daDung = new Set();
    g.tens.forEach((ten, k) => { const m = timMa(ten, g.mas); if (m) { kq.set(`${po}|${k}`, khoaMa(m)); daDung.add(m); } else conTen.push(k); });
    const conMa = [...g.mas].filter((m) => !daDung.has(m));
    // tên có mã số riêng ở đầu ('8976516 BOXER…') mà không khớp mã nào thì là màu khác, không ghép kiểu (c)
    if (conTen.length === 1 && conMa.length === 1 && !/^\d{5,}(?=[ \-/]|$)/.test(hoaMau(g.tens.get(conTen[0])))) kq.set(`${po}|${conTen[0]}`, khoaMa(conMa[0]));
  });
  return (po0, ten) => {
    const po = poKey(po0); const k = chuanMau(ten);
    if (kq.has(`${po}|${k}`)) return kq.get(`${po}|${k}`);
    const g = theoPO.get(po);
    const m = g && timMa(ten, g.mas);
    return m ? khoaMa(m) : `TEN:${k}`;
  };
}
router.get('/chi-tiet-dat-btp', async (req, res) => {
  try {
    const p = {
      xn: req.query.xn, xnCode: await xnCode(req.query.xn), to: req.query.to || '',
      tuNgay: req.query.tuNgay || daysAgo(30), denNgay: req.query.denNgay || today(),
      lenhSX: (req.query.lenhSX || '').trim(), po: (req.query.po || '').trim(),
    };
    const [rows, kh, lenhs, datAll] = await Promise.all([run('chiTietDatBTP', p), run('khSBDTheoPhieuCap', p), run('lenhTheoPhieuCap', p), run('datTatCaToTheoPhieuCap', p)]);
    const cong = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
    // Tổng SL lệnh (Bravo) và tổng SL đặt của tất cả tổ theo lệnh x PO x màu x size; lệnh phiếu ghi 'A;B' thì cộng các lệnh
    const goLenh = (v) => String(v ?? '').toUpperCase().split(';').map((x) => x.replace(/\s+/g, '')).filter(Boolean);
    const khoaLMS = (lenh, po, mau, size, mauFn) => `${lenh}|${String(po ?? '').trim()}|${mauFn(mau)}|${chuanSize(size)}`;
    const kMau = bangMau(kh, lenhs);
    const slLenh = new Map();
    lenhs.forEach((l) => goLenh(l.lenhSX).forEach((x) => {
      cong(slLenh, khoaLMS(x, l.po, l.mau, l.size, khoaMa), Number(l.slLenh || 0));
    }));
    // Tổ đã đặt: tổ cùng xí nghiệp ghi số tổ, xí nghiệp khác ghi kèm mã xí nghiệp (XN2-6)
    const slDatAll = new Map();
    const toDat = new Map();
    datAll.forEach((d) => {
      const k = khoaLMS(goLenh(d.lenhSX).join(';'), d.po, d.mau, d.size, chuanMau);
      cong(slDatAll, k, Number(d.slDat || 0));
      if (!Number(d.slDat)) return;
      const ten = String(d.xnCode).trim() === p.xnCode ? lineOf(d.maTo) : `${String(d.xnCode).trim()}-${lineOf(d.maTo)}`;
      (toDat.get(k) || toDat.set(k, new Set()).get(k)).add(ten);
    });
    const dsTo = (k) => [...(toDat.get(k) || [])].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })).join(', ');
    const tongLenh = (r) => {
      let t = null;
      goLenh(r.lenhSX).forEach((x) => {
        const v = slLenh.get(khoaLMS(x, r.po, r.mau, r.size, (m) => kMau(r.po, m)));
        if (v != null) t = (t || 0) + v;
      });
      return t;
    };
    const day = new Map();
    const theoMa = new Map();
    kh.forEach((k) => {
      const g = `${lineOf(k.maTo)}|${String(k.po).trim()}|${chuanSize(k.size)}`;
      cong(day, `${g}|${chuanMau(k.mau)}`, Number(k.soLuong || 0));
      cong(theoMa, `${g}|${kMau(k.po, k.mau)}`, Number(k.soLuong || 0));
    });
    res.json(await ganMayMau(rows.map((r) => {
      const g = `${lineOf(r.maTo)}|${String(r.po).trim()}|${chuanSize(r.size)}`;
      const slKH = day.has(`${g}|${chuanMau(r.mau)}`) ? day.get(`${g}|${chuanMau(r.mau)}`) : theoMa.get(`${g}|${kMau(r.po, r.mau)}`);
      const tLenh = tongLenh(r);
      const kDat = khoaLMS(goLenh(r.lenhSX).join(';'), r.po, r.mau, r.size, chuanMau);
      const tDat = slDatAll.get(kDat) ?? 0;
      return { ...r, slKH: slKH ?? (r.slKHPhieu != null ? Number(r.slKHPhieu) : null), nguonKH: slKH != null ? 'SBD' : r.slKHPhieu != null ? 'phieu' : null, tongLenh: tLenh, tongDat: tDat, toDaDat: dsTo(kDat), tongConLai: tLenh == null ? null : tLenh - tDat };
    }), (r) => r.lenhSX));
  } catch (err) {
    console.error('[chiTietDatBTP]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
router.get('/sot-ma-hang', handleXn('sotMaHang', (req) => ({ tuNgay: req.query.tuNgay || daysAgo(30), denNgay: req.query.denNgay || today() })));
router.get('/phieu-cap-btp/:soPhieu/chi-tiet', handle('phieuCapChiTiet', (req) => ({ soPhieu: req.params.soPhieu })));
router.get('/phieu-cap-btp/:soPhieu/phieu-xuat', handle('phieuXuatTheoPhieuCap', (req) => ({ soPhieu: req.params.soPhieu })));
router.get('/lenh-sx', handle('lenhSX', (req) => ({ q: (req.query.q || '').trim() })));
// theoXN=1: chỉ tem của XN đang chọn (phòng ban trên tem); nhập lệnh thì không lọc XN
const xnSoCua = async (req) => (req.query.theoXN === '1' ? String((await xnNum(req.query.xn)) || '') : '');
router.get('/btp-cat', handle('btpCatNXT', async (req) => ({
  lenhSX: (req.query.lenhSX || '').trim(), tuNgay: req.query.tuNgay, denNgay: req.query.denNgay, xnSo: await xnSoCua(req),
})));
// Tra tem chụp QR ở trang tổ trưởng may (?ma=): tem BTP cắt / tổng hợp / tem cấp mới / tem gia công (...-IN), kèm lượt xuất may và gia công
// Cảnh báo lượt xuất chưa có kế hoạch: so lượt xuất (XN / tổ trên phiếu cấp, PO, size đặt, màu SP của tem) với kế hoạch phân bổ SBD.
// XN so theo số trong tên; size / màu so sau khi bỏ khoảng trắng, in hoa; màu khớp khi bằng nhau hoặc chứa nhau (09-CORDOVAN ~ CORDOVAN);
// kế hoạch chưa nhập SBD (màu / size trống) khớp mọi màu / size. khCanhBao: null = có kế hoạch, ngược lại là lý do.
async function ganKHXuat(rows) {
  const xuat = rows.filter((r) => r.soPhieuCap || r.thoiGianXuat);
  const dsPO = [...new Set(xuat.map((r) => String(r.po ?? '').trim()).filter(Boolean))].slice(0, 500);
  if (!dsPO.length) return rows;
  const kh = await run('khXuatTem', Object.fromEntries(dsPO.map((p, i) => [`p${i}`, p])), { n: dsPO.length });
  const so = (v) => (/\d+/.exec(String(v ?? '')) || [''])[0].replace(/^0+/, '');
  const ch = (v) => String(v ?? '').toUpperCase().replace(/\s+/g, '');
  const tach = (v) => String(v ?? '').split(';').map((x) => x.trim()).filter(Boolean);
  const mauKhop = (a, b) => { const x = ch(a); const y = ch(b); return !x || !y || x === y || x.includes(y) || y.includes(x); };
  return rows.map((r) => {
    if (!(r.soPhieuCap || r.thoiGianXuat)) return r;
    const po = ch(r.po);
    if (!po) return { ...r, khCanhBao: 'Lượt xuất không ghi PO' };
    const cungPO = kh.filter((k) => ch(k.po) === po);
    if (!cungPO.length) return { ...r, khCanhBao: 'PO chưa có kế hoạch phân bổ' };
    const maHang = ch(r.maHang);
    const cungMH = !maHang ? cungPO : cungPO.filter((k) => ch(k.maHang) === maHang);
    if (!cungMH.length) return { ...r, khCanhBao: `PO ${r.po} chưa có kế hoạch cho mã hàng ${r.maHang}`, khTo: [...new Set(cungPO.map((k) => k.maHang).filter(Boolean))].join(', ') };
    const cungTo = cungMH.filter((k) => so(k.xnTen) === so(r.xn) && ch(k.maTo) === ch(r.maTo));
    if (!cungTo.length) return { ...r, khCanhBao: `Chưa có kế hoạch cho ${[r.xn, r.maTo && `tổ ${r.maTo}`].filter(Boolean).join(' / ')}`, khTo: [...new Set(cungMH.map((k) => `XN${so(k.xnTen)} / tổ ${k.maTo}`))].join(', ') };
    const size = ch(r.sizeDat || r.size);
    const cungSize = cungTo.filter((k) => !ch(k.size) || !size || ch(k.size) === size);
    if (!cungSize.length) return { ...r, khCanhBao: `Chưa có kế hoạch size ${r.sizeDat || r.size}` };
    // màu SP của tem: MauSP + bảng nối màu vải -> màu SP (lọc theo màu vải của tem)
    const vai = new Set((tach(r.dsMau).length ? tach(r.dsMau) : tach(r.mauVai)).map(ch));
    const mauSP = [...tach(r.mau), ...tach(r.mapMau).map((x) => x.split('=')).filter(([v, sp]) => sp && vai.has(ch(v))).map(([, sp]) => sp)];
    const cungMau = !mauSP.length ? cungSize : cungSize.filter((k) => mauSP.some((m) => mauKhop(k.mau, m)));
    if (!cungMau.length) return { ...r, khCanhBao: `Chưa có kế hoạch màu ${mauSP.join(', ')} size ${r.sizeDat || r.size}` };
    return { ...r, khCanhBao: null };
  });
}
router.get('/tem-tra', async (req, res) => {
  try {
    const ma = String(req.query.ma || '').trim().slice(0, 100);
    if (!ma) return res.status(400).json({ error: 'Thiếu mã tem' });
    // Tem LOT (tách cây): mã dạng <tem cha>-<số cây>; tra tem cha để có lượt xuất / gia công
    const mLot = /^((?:BTP|BTH)[A-Z0-9]+)-(\d+)$/i.exec(ma);
    const lot = mLot ? await run('temLot', { goc: mLot[1], ma }) : [];
    const maTra = lot.length ? lot[0].barcode : ma;
    const [rows, giaCong] = await Promise.all([run('temTra', { ma: maTra }), run('temGiaCong', { ma: maTra })]);
    // Kế hoạch phân bổ của lệnh trên tem
    const lenhs = [...new Set([...lot, ...rows].flatMap((r) => String(r.lenhSX || '').split(/[;,]/)).map((x) => x.trim()).filter(Boolean))].slice(0, 20);
    let keHoach = [];
    try {
      if (lenhs.length) keHoach = await run('khTheoLenhTem', Object.fromEntries(lenhs.map((l, i) => [`l${i}`, l])), { n: lenhs.length });
    } catch (e) { console.error('[tem-tra kh]', e.message); }
    let ra = rows;
    try { ra = await ganKHXuat(rows); } catch (e) { console.error('[tem-tra kh xuat]', e.message); }
    res.json({ ma, maTra, lot, rows: ra, giaCong, keHoach });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message });
  }
});
// Bỏ trống lệnh: lệnh sản xuất có ngày lệnh trong khoảng xem (của XN đang chọn) ghép với tem cắt (src/btpLenh.js);
// lưới tem tải riêng khi bấm 1 dòng
router.get('/btp-cat/tong-hop', async (req, res) => {
  try {
    const n = await xnNum(req.query.xn);
    const p = { lenhSX: (req.query.lenhSX || '').trim(), dept: n ? `M${n}` : '', tuNgay: req.query.tuNgay, denNgay: req.query.denNgay };
    const rows = db.useMock() ? mock.btpCatLenh(p) : await docBtpLenh(p);
    res.json({ rows });
  } catch (err) {
    console.error('[btpCatLenh]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
router.get('/btp-cat/xuat', handle('btpCatXuat', (req) => ({
  lenhSX: (req.query.lenhSX || '').trim(), loaiNL: req.query.loaiNL || '', chiTiet: req.query.chiTiet || '',
  mau: req.query.mau || '', size: req.query.size || '', tuNgay: req.query.tuNgay || '', denNgay: req.query.denNgay || '',
})));

// ---- Nhập xuất tồn BTP cắt theo điều tiết ----
// Chia 2 nhóm theo phiếu điều tiết:
//  - Cắt theo chủng loại: mọi loại NL (Vải chính, Keo...) -> nhóm con từng loại NL, dòng theo size (cộng mọi màu).
//  - Cắt theo màu: chỉ loại NL có ghi màu -> nhóm con từng màu, dòng theo size; cắt / xuất đồng bộ = nhỏ nhất giữa các loại NL có màu
//    (loại NL nào chưa cắt size đó tính 0), tác nghiệp = lớn nhất.
// Size ghi khác nhau giữa tác nghiệp và bàn may sẽ thành dòng riêng.
const sizeSort = (a, b) => a.size.localeCompare(b.size, undefined, { numeric: true });
const tinh = (r) => ({ ...r, slTon: r.slCat - r.slXuat, conPhaiCat: Math.max(r.tacNghiep - r.slCat, 0) });
router.get('/btp-cat/dieu-tiet', async (req, res) => {
  try {
    const p = { lenhSX: (req.query.lenhSX || '').trim() };
    const [phieus, tns, bms] = await Promise.all([run('dtPhieu', p), run('dtTacNghiep', p), run('dtBanMay', p)]);
    if (!phieus.length) return res.json({ coDieuTiet: false, loaiNLs: [], nhomLoai: [], nhomMau: [] });
    const loaiOf = new Map(phieus.map((x) => [String(x.id), x.loaiNL || '(trống)']));
    const loaiNLs = [...new Set(phieus.map((x) => x.loaiNL || '(trống)'))];
    // Loại NL cắt theo chủng loại: mọi dòng tác nghiệp đều không có màu
    const coMau = new Set(tns.filter((t) => t.mau).map((t) => loaiOf.get(String(t.idPhieu))));
    const loaiMau = loaiNLs.filter((l) => coMau.has(l));
    const loaiChung = loaiNLs.filter((l) => !coMau.has(l));

    const mapLoai = new Map(); // loaiNL|size
    const mapMau = new Map(); // mau|size
    const oLoai = (loaiNL, size) => {
      const k = `${loaiNL}|${size}`;
      if (!mapLoai.has(k)) mapLoai.set(k, { loaiNL, size, mau: '', tacNghiep: 0, soBo: 0, slCat: 0, slXuat: 0 });
      return mapLoai.get(k);
    };
    const oMau = (mau, size, loaiNL) => {
      const k = `${mau}|${size}`;
      if (!mapMau.has(k)) mapMau.set(k, { mau, size, theoLoai: Object.fromEntries(loaiMau.map((l) => [l, { tacNghiep: 0, soBo: 0, slCat: 0, slXuat: 0 }])) });
      return mapMau.get(k).theoLoai[loaiNL];
    };
    // Mọi loại NL đều vào nhóm chủng loại (cộng mọi màu theo size); loại NL có màu vào thêm nhóm màu
    const o = (x) => {
      const l = loaiOf.get(String(x.idPhieu));
      return coMau.has(l) ? [oLoai(l, x.size), oMau(x.mau, x.size, l)] : [oLoai(l, x.size)];
    };
    tns.forEach((t) => o(t).forEach((x) => (x.tacNghiep += Number(t.soLuong || 0))));
    bms.forEach((b) => o(b).forEach((x) => {
      x.soBo += Number(b.soBo || 0); x.slCat += Number(b.slCat || 0); x.slXuat += Number(b.slXuat || 0);
    }));

    const nhomLoai = loaiNLs.map((loaiNL) => ({
      loaiNL,
      rows: [...mapLoai.values()].filter((r) => r.loaiNL === loaiNL).map((r) => tinh({ ...r, theoLoai: { [loaiNL]: { ...r } } })).sort(sizeSort),
    })).filter((g) => g.rows.length);
    const dongMau = [...mapMau.values()].map((r) => {
      const ls = Object.values(r.theoLoai);
      return tinh({
        ...r,
        tacNghiep: Math.max(...ls.map((x) => x.tacNghiep)),
        slCat: Math.min(...ls.map((x) => x.slCat)),
        slXuat: Math.min(...ls.map((x) => x.slXuat)),
      });
    });
    const nhomMau = [...new Set(dongMau.map((r) => r.mau))].sort().map((mau) => ({ mau, rows: dongMau.filter((r) => r.mau === mau).sort(sizeSort) }));
    res.json({ coDieuTiet: true, loaiNLs, loaiMau, loaiChung, nhomLoai, nhomMau });
  } catch (err) {
    console.error('[dieuTiet]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
const dtParams = (req) => ({
  lenhSX: (req.query.lenhSX || '').trim(), mau: req.query.mau || '', size: req.query.size || '', loaiNL: req.query.loaiNL || '',
});
router.get('/btp-cat/dieu-tiet/chi-tiet', handle('dtChiTiet', dtParams));
router.get('/btp-cat/dieu-tiet/phieu-cap', handle('dtPhieuCap', dtParams));

// ---- Tổ trưởng may / QC / Giám đốc XN ----
const ngay = (req) => req.query.d || today();
router.get('/ke-hoach-ngay', handleXn('keHoachNgay', (req) => ({ xn: req.query.xn, d0: ngay(req) })));
router.get('/san-luong-gio', handleXn('sanLuongGio', (req) => ({ d0: ngay(req) }), true));
// Báo cáo may ra (viết lại store Report_BaoCaoMayRa_GetData_TuNgay_DenNgay, đọc thẳng nguồn):
// eGMF cho SL, vào chuyền, nhập kho; HiPro cho may ra, ghép theo tổ x PO.
// Trong kỳ = tuNgay..denNgay; lũy kế = từ lúc bắt đầu PO trên tổ đến hết denNgay (đọc cả bảng lưu trữ pro_nscl_MM_YYYY).
const ymd = (v) => {
  if (!v) return null;
  if (!(v instanceof Date)) return String(v).slice(0, 10);
  const p = (x) => String(x).padStart(2, '0');
  return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
};
// Mốc bắt đầu lũy kế HiPro: ngày bắt đầu kế hoạch sớm nhất nhưng lùi tối thiểu LUI_LK ngày,
// vì tổ có thể may trước ngày kế hoạch (vd PO may xong 20/10 nhưng KH vào chuyền 24/10)
const LUI_LK = 90;
const mocLK = (ngays, d) => ngays.map(ymd).filter(Boolean)
  .reduce((m, x) => (x < m ? x : m), ymd(new Date(new Date(d) - LUI_LK * 86400000)));
// May ra HiPro (nhà máy x chuyền x PO) từ tuLK, đọc cả bảng lưu trữ pro_nscl_MM_YYYY của các tháng tuLK..denNgay
async function docMayRa(tuLK, tuNgay, denNgay, pos = []) {
  await napCum();
  const bang = (await run('nsclLuuTru', {})).map((x) => x.name).filter((b) => {
    const m = /^pro_nscl_(\d{2})_(\d{4})$/.exec(b);
    return m && `${m[2]}-${m[1]}` >= tuLK.slice(0, 7) && `${m[2]}-${m[1]}` <= denNgay.slice(0, 7);
  });
  const p = { tuLK, tuNgay, denNgay };
  pos.forEach((po, i) => { p[`hp${i}`] = po; });
  return { bang, sx: await run('mayRaHiPro', p, { bang, nPO: pos.length }) };
}
async function tinhMayRa(xn, tuNgay, denNgay) {
  const n = await xnNum(xn);
  const p = { xn, xnCode: n ? `XN${n}` : '', tuNgay, denNgay };
  let rows = await run('mayRa', p);
  const tuLK = mocLK(rows.map((r) => r.ngayBatDau), tuNgay);
  const { bang, sx } = await docMayRa(tuLK, tuNgay, denNgay);

  const key = (line, po) => `${lineOf(line)}|${String(po ?? '').trim()}`;
  // Tổ x PO có may ra HiPro trong kỳ mà kế hoạch không rơi vào kỳ (may sớm / trễ so với KH): đọc lại để có SL, vào chuyền, lệnh
  const coKH = new Set(rows.map((r) => key(r.maTo, r.po)));
  const them = [...new Map(sx.map((r) => ({ ...r, ...hp(r) }))
    .filter((r) => r.xn === n && Number(r.mayRaKy) && !coKH.has(key(r.to, r.po)))
    .map((r) => [key(r.to, r.po), r])).values()];
  if (them.length) {
    them.forEach((r, i) => { p[`tt${i}`] = String(r.to); p[`tp${i}`] = String(r.po ?? '').trim(); });
    rows = await run('mayRa', p, { nThem: them.length });
  }
  const map = new Map();
  rows.forEach((r) => map.set(key(r.maTo, r.po), { ...r, maTo: lineOf(r.maTo), po: String(r.po ?? '').trim(), mayRaKy: 0, mayRaNgay: 0, mayRaLK: 0 }));
  sx.map((r) => ({ ...r, ...hp(r) })).filter((r) => r.xn === n).forEach((r) => {
    const k = key(r.to, r.po);
    let x = map.get(k);
    if (!x) {
      if (!Number(r.mayRaKy)) return; // PO chỉ có may ra trước kỳ: bỏ
      x = { maTo: r.to, po: String(r.po ?? '').trim(), maHang: r.maHang, mayRaKy: 0, mayRaNgay: 0, mayRaLK: 0 };
      map.set(k, x);
    }
    x.mayRaKy += Number(r.mayRaKy || 0);
    x.mayRaNgay += Number(r.mayRaNgay || 0);
    x.mayRaLK += Number(r.mayRaLK || 0);
  });
  const N = (v) => Number(v || 0);
  const lenhCua = (r) => String(r.lenhSX ?? '').replace(/;/g, '').trim();
  const ds = [...map.values()].sort((a, b) => Number(a.maTo) - Number(b.maTo) || a.po.localeCompare(b.po));
  // SL may mẫu tính theo lệnh: ghi vào dòng tổ x PO đầu tiên của lệnh (không nhân lên khi lệnh chạy nhiều tổ / PO)
  const mayMau = db.useMock() ? new Map(ds.map((r) => [lenhCua(r), mock.mayMau(lenhCua(r))])) : await docMayMau(ds.map(lenhCua));
  const daGhi = new Set();
  return {
    tuLK, bangLuuTru: bang,
    rows: ds.map((r) => {
      const l = lenhCua(r);
      const slMayMau = l && !daGhi.has(l) ? (daGhi.add(l), mayMau.get(l) || 0) : 0;
      return {
        ...r,
        soLuong: N(r.soLuong), vaoKy: N(r.vaoKy), vaoLK: N(r.vaoLK), nhapKy: N(r.nhapKy), nhapLK: N(r.nhapLK), slMayMau,
        // Tồn trên chuyền = BTP vào chuyền - may ra - may mẫu (mẫu nhận vào nhưng không bấm HiPro)
        tonMayRa: N(r.vaoLK) - r.mayRaLK - slMayMau, tonDongGoi: r.mayRaLK - N(r.nhapLK), conLai: N(r.soLuong) - r.mayRaLK,
      };
    }),
  };
}
router.get('/may-ra', async (req, res) => {
  try {
    res.json(await tinhMayRa(req.query.xn, req.query.tuNgay || today(), req.query.denNgay || today()));
  } catch (err) {
    console.error('[mayRa]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
// PO đang may của tổ trưởng: tự tính như báo cáo may ra với kỳ = ngày d (không đọc bảng Report_BaoCaoMayRa), bỏ PO đã may xong
router.get('/po-may-ra', async (req, res) => {
  try {
    const { rows } = await tinhMayRa(req.query.xn, ngay(req), ngay(req));
    // Bỏ PO đã may xong (may ra LK >= SL PO) mà hôm nay không may thêm: không còn "đang may"
    res.json(rows.filter((r) => !(r.soLuong > 0 && r.mayRaLK >= r.soLuong && !r.mayRaNgay)).map((r) => ({
      line: r.maTo, po: r.po, lenhSX: r.lenhSX, maHang: r.maHang, khachHang: r.khachHang, soLuong: r.soLuong,
      vaoChuyenLK: r.vaoLK, mayRaNgay: r.mayRaNgay, mayRaLK: r.mayRaLK, ngayXuat: r.ngayXuat,
    })));
  } catch (err) {
    console.error('[poMayRa]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
// Tổ trưởng may: kế hoạch tổ theo PO (thẻ) x màu x size tại ngày d.
//   SL KH: OMM_KeHoachThang (PO) / SBD (size). SL đặt: SoLuongCanCap phiếu cấp BTP của tổ (hôm nay = phiếu tạo ngày d; lũy kế đến hết d).
//   SL SX: HiPro theo chuyền x PO (HiPro không ghi size). Còn lại hôm nay = KH ngày - SX hôm nay; còn lại = SL KH - SX lũy kế.
//   Hoàn thành: tình trạng kế hoạch trong phần mềm kế hoạch là Hoàn thành.
//   Phiếu đặt sai kế hoạch: PO không có kế hoạch ở tổ hoặc màu/size không có trong SBD (phiếu tạo trong 30 ngày), đặt lũy kế vượt SL KH size (mọi phiếu).
router.get('/to-may/ke-hoach', async (req, res) => {
  try {
    const d = req.query.d || today();
    const maTo = String(req.query.to || '').trim();
    const n = await xnNum(req.query.xn);
    const p = { xn: req.query.xn, xnCode: n ? `XN${n}` : '', to: maTo, d };
    // Danh sách PO của tổ tính 1 lần rồi truyền vào các câu sau
    const dsPO = await run('poToMay', p);
    const chay = [...new Set(dsPO.filter((r) => Number(r.chay) === 1).map((r) => r.po))];
    const poDat = [...new Set(dsPO.filter((r) => Number(r.chay) !== 1).map((r) => r.po))];
    chay.forEach((x, i) => { p[`pc${i}`] = x; });
    poDat.forEach((x, i) => { p[`pd${i}`] = x; });
    const so = { nChay: chay.length, nDat: poDat.length };
    const [sbd, pos, dat, lenhs] = await Promise.all([run('khToSize', p, so), run('khToPO', p, so), run('datToSize', p, so), run('lenhToSize', p, so)]);
    const tuLK = mocLK(pos.map((r) => r.ngayVaoChuyen), d);
    // Lũy kế HiPro chỉ đọc các PO của tổ
    const dsPOTo = pos.map((r) => String(r.po ?? '').trim()).filter(Boolean);
    const { sx } = dsPOTo.length ? await docMayRa(tuLK, d, d, dsPOTo) : { sx: [] };
    const N = (v) => Number(v || 0);
    const poKey = (v) => String(v ?? '').trim();
    const sxPO = new Map();
    sx.map((r) => ({ ...r, ...hp(r) })).filter((r) => r.xn === n && r.to === lineOf(maTo)).forEach((r) => {
      const x = sxPO.get(poKey(r.po)) || { ngay: 0, lk: 0, dat: 0, loi: 0 };
      x.ngay += N(r.mayRaNgay); x.lk += N(r.mayRaLK); x.dat += N(r.datNgay); x.loi += N(r.loiNgay);
      sxPO.set(poKey(r.po), x);
    });

    // Dòng size kế hoạch, khóa đầy đủ và khóa theo mã màu
    const sizes = sbd.map((r) => ({ ...r, po: poKey(r.po), kh: N(r.soLuong), datNgay: 0, nhanNgay: 0, datLK: 0, phieu: [], tatCaPhieu: [] }));
    const kMau = bangMau(sbd, lenhs, poKey);
    const day = new Map();
    const theoMa = new Map();
    sizes.forEach((r) => {
      day.set(`${r.po}|${chuanMau(r.mau)}|${chuanSize(r.size)}`, r);
      const km = `${r.po}|${kMau(r.po, r.mau)}|${chuanSize(r.size)}`;
      if (!theoMa.has(km)) theoMa.set(km, r);
    });
    const coPO = new Set(sizes.map((r) => r.po));
    const tu30 = ymd(new Date(new Date(d) - 30 * 86400000));
    const sai = [];
    dat.forEach((x) => {
      const po = poKey(x.po);
      const ngay = ymd(x.ngayTao);
      const dong = { soPhieu: x.soPhieu, ngayTao: x.ngayTao, ngayNhan: x.ngayNhan, lenhSX: x.lenhSX, po, maHang: x.maHang, mau: x.mau, size: x.size, slDat: N(x.slDat), slNhan: N(x.slNhan) };
      const r = day.get(`${po}|${chuanMau(x.mau)}|${chuanSize(x.size)}`) || theoMa.get(`${po}|${kMau(po, x.mau)}|${chuanSize(x.size)}`);
      if (!r) {
        if (ngay >= tu30) sai.push({ ...dong, lyDo: coPO.has(po) ? 'Màu / size không có trong kế hoạch phân bổ của tổ' : 'PO không có kế hoạch phân bổ ở tổ' });
        return;
      }
      r.datLK += dong.slDat;
      if (ngay === d) { r.datNgay += dong.slDat; r.nhanNgay += dong.slNhan; }
      r.phieu.push({ ...dong, ngay });
      r.tatCaPhieu.push({ ...dong, ngay });
    });
    // Đặt lũy kế vượt SL KH của size: đánh dấu các phiếu từ lúc vượt (không giới hạn 30 ngày; trang lọc theo PO trong phạm vi cảnh báo)
    sizes.forEach((r) => {
      let lk = 0;
      r.phieu.sort((a, b) => String(a.ngay).localeCompare(String(b.ngay)) || String(a.soPhieu).localeCompare(String(b.soPhieu)))
        .forEach((x) => {
          lk += x.slDat;
          if (lk > r.kh) sai.push({ ...x, lyDo: `Đặt lũy kế ${lk.toLocaleString('vi-VN')} vượt KH ${r.kh.toLocaleString('vi-VN')}` });
        });
      delete r.phieu;
    });

    // Lệnh của từng tổ hợp PO x màu x size (Bravo, ghép theo mã màu + size chuẩn hóa)
    const lenhTheoKhoa = new Map();
    lenhs.forEach((l) => {
      const k = `${poKey(l.po)}|${khoaMa(l.mau)}|${chuanSize(l.size)}`;
      (lenhTheoKhoa.get(k) || lenhTheoKhoa.set(k, []).get(k)).push(l);
    });
    const goLenh = (v) => String(v ?? '').toUpperCase().replace(/[\s;]+/g, '');
    const cuaLenh = (phieuLenh, lenh) => String(phieuLenh ?? '').toUpperCase().replace(/\s+/g, '').split(';').some((x) => x && x === goLenh(lenh));

    const the = pos.map((x) => {
      const po = poKey(x.po);
      const m = sxPO.get(po) || { ngay: 0, lk: 0, dat: 0, loi: 0 };
      const khNgay = Math.round(N(x.khNgay));
      return {
        po, maHang: x.maHang, lenhSX: x.lenhSX, soLuong: N(x.soLuong), khNgay, ngayVaoChuyen: x.ngayVaoChuyen, ngayKetThuc: x.ngayKetThuc,
        hoanThanh: N(x.hoanThanh) === 1, nangLuc: N(x.nangLuc),
        sxNgay: m.ngay, sxLK: m.lk, kiemNgay: m.dat + m.loi, datLanDau: m.dat, loiNgay: m.loi, conLaiNgay: Math.max(khNgay - m.ngay, 0), conLai: Math.max(N(x.soLuong) - m.lk, 0),
        sizes: sizes.filter((r) => r.po === po).flatMap((r) => {
          const ls = boLenh0(theoXN(lenhTheoKhoa.get(`${po}|${kMau(po, r.mau)}|${chuanSize(r.size)}`) || [], n));
          const goc = { mau: r.mau, size: r.size, kh: r.kh };
          if (ls.length <= 1) return [{ ...goc, lenhSX: ls[0] ? ls[0].lenhSX : null, slLenh: ls[0] ? N(ls[0].slLenh) : null, datNgay: r.datNgay, nhanNgay: r.nhanNgay, datLK: r.datLK }];
          // PO có nhiều lệnh: tách đặt theo lệnh ghi trên phiếu cấp
          return ls.map((l) => {
            const ps = r.tatCaPhieu.filter((q) => cuaLenh(q.lenhSX, l.lenhSX));
            return { ...goc, lenhSX: l.lenhSX, slLenh: N(l.slLenh), datNgay: ps.filter((q) => q.ngay === d).reduce((t, q) => t + q.slDat, 0), nhanNgay: ps.filter((q) => q.ngay === d).reduce((t, q) => t + q.slNhan, 0), datLK: ps.reduce((t, q) => t + q.slDat, 0) };
          });
        }),
      };
    }).sort((a, b) => {
      // Ngày kết thúc may gần ngày đang xem nhất lên trước (trễ hay sắp tới đều tính theo khoảng cách), bằng nhau thì theo ngày vào chuyền
      const kc = (t) => (t.ngayKetThuc ? Math.abs(Date.parse(ymd(t.ngayKetThuc)) - Date.parse(d)) : Infinity);
      return kc(a) - kc(b) || String(a.ngayVaoChuyen).localeCompare(String(b.ngayVaoChuyen));
    });
    sizes.forEach((r) => delete r.tatCaPhieu);
    res.json({ the, sai: sai.sort((a, b) => String(b.ngayTao).localeCompare(String(a.ngayTao))) });
  } catch (err) {
    console.error('[toMayKeHoach]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
router.get('/lao-dong', handleXn('laoDong', (req) => ({ d0: ngay(req) })));
const qcRange = (req) => ({ tuNgay: req.query.tuNgay || daysAgo(13), denNgay: req.query.denNgay || today() });
// Trang QC: đọc cả bảng lưu trữ tháng cũ của HiPro (pro_nscl_MM_YYYY, pro_nscl_chi_tiet_loi_MM_YYYY) trong khoảng tuNgay..denNgay
let luuTruQC = null;
async function bangQC(tuNgay, denNgay) {
  if (db.useMock()) return {};
  if (!luuTruQC || Date.now() - luuTruQC.t > 3600000) {
    const [n, l] = await Promise.all([run('nsclLuuTru', {}), run('loiLuuTru', {})]);
    luuTruQC = { t: Date.now(), n: n.map((x) => x.name), l: l.map((x) => x.name) };
  }
  const trong = (b) => { const m = /_(\d{2})_(\d{4})$/.exec(b); return m && `${m[2]}-${m[1]}` >= tuNgay.slice(0, 7) && `${m[2]}-${m[1]}` <= denNgay.slice(0, 7); };
  return { bangN: luuTruQC.n.filter(trong), bangL: luuTruQC.l.filter(trong) };
}
function handleQC(name, getParams) {
  return async (req, res) => {
    try {
      const n = await xnNum(req.query.xn);
      const p = getParams(req);
      const rows = await run(name, p, await bangQC(p.tuNgay, p.denNgay));
      await napCum();
      res.json(rows.map((r) => { const m = hp(r); return { ...r, xn: m.xn, line: m.to }; }).filter((r) => r.xn === n));
    } catch (err) {
      console.error(`[${name}]`, err.message);
      res.status(err.status || 500).json({ error: err.message });
    }
  };
}
router.get('/qc-nscl', handleQC('qcNscl', qcRange));
router.get('/qc-loi-chi-tiet', handleQC('qcLoiChiTiet', qcRange));
router.get('/qc-log-loi', handleQC('qcLogLoi', qcRange));
// Tab Kế hoạch trang QC: kế hoạch phân bổ đang chạy ngày d (tổ x PO x mã hàng, SL kế hoạch của tổ) ghép NSCL HiPro ngày d theo tổ x PO;
// PO HiPro có bấm mà không có trong kế hoạch ngày d vẫn hiện (SL kế hoạch trống)
router.get('/qc-ke-hoach', async (req, res) => {
  try {
    const d = req.query.d || today();
    const n = await xnNum(req.query.xn);
    const [kh, ns] = await Promise.all([run('khToNgay', { xn: req.query.xn, d }), run('qcNsclPO', { tuNgay: d, denNgay: d })]);
    await napCum();
    const up = (v) => String(v ?? '').trim().toUpperCase();
    const map = new Map();
    kh.forEach((r) => {
      const k = `${lineOf(r.maTo)}|${up(r.po)}`;
      const x = map.get(k) || map.set(k, { line: lineOf(r.maTo), po: String(r.po ?? '').trim(), maHang: String(r.maHang ?? '').trim(), slKH: 0, dat: 0, loi: 0, sua: 0, coKH: true }).get(k);
      x.slKH += Number(r.soLuong || 0);
    });
    ns.map((r) => ({ ...r, ...hp(r) })).filter((r) => r.xn === n).forEach((r) => {
      const k = `${r.to}|${up(r.po)}`;
      // Phiếu NSCL HiPro tạo sẵn nhưng chưa bấm gì: chỉ giữ khi PO có trong kế hoạch phân bổ
      if (!map.has(k) && !(Number(r.dat || 0) + Number(r.loi || 0) + Number(r.sua || 0))) return;
      const x = map.get(k) || map.set(k, { line: String(r.to), po: String(r.po ?? '').trim(), maHang: String(r.maHang ?? '').trim(), slKH: null, dat: 0, loi: 0, sua: 0, coKH: false }).get(k);
      x.dat += Number(r.dat || 0); x.loi += Number(r.loi || 0); x.sua += Number(r.sua || 0);
    });
    res.json([...map.values()].sort((a, b) => Number(a.line) - Number(b.line) || String(a.line).localeCompare(String(b.line)) || a.po.localeCompare(b.po)));
  } catch (err) {
    console.error('[qcKeHoach]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
// Cảnh báo QC: tổ có kế hoạch phân bổ đang chạy trong ngày d (mặc định hôm nay) nhưng HiPro NSCL chưa có đạt / lỗi / sửa nào
router.get('/qc-chua-bam', async (req, res) => {
  try {
    const d = req.query.d || today();
    const n = await xnNum(req.query.xn);
    const [kh, nscl] = await Promise.all([run('khToNgay', { xn: req.query.xn, d }), run('qcNscl', { tuNgay: d, denNgay: d })]);
    await napCum();
    const daBam = new Set(nscl.map((r) => ({ ...r, ...hp(r) })).filter((r) => r.xn === n && Number(r.dat || 0) + Number(r.loi || 0) + Number(r.sua || 0) > 0).map((r) => String(r.to)));
    const theoTo = new Map();
    kh.forEach((r) => {
      const t = lineOf(r.maTo);
      if (daBam.has(String(t))) return;
      const x = theoTo.get(t) || theoTo.set(t, { maTo: t, ds: [] }).get(t);
      x.ds.push({ maHang: String(r.maHang ?? '').trim(), po: r.po, soLuong: Number(r.soLuong || 0), ngayBatDau: r.ngayBatDau, ngayKetThuc: r.ngayKetThuc });
    });
    res.json([...theoTo.values()].sort((a, b) => Number(a.maTo) - Number(b.maTo) || String(a.maTo).localeCompare(String(b.maTo))));
  } catch (err) {
    console.error('[qcChuaBam]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});
router.get('/qc-loi-gio', handleQC('qcLoiGio', (req) => ({ tuNgay: req.query.d || today(), denNgay: req.query.d || today() })));
router.get('/doanh-thu', async (req, res) => {
  try {
    const rows = await run('doanhThuNgay', {
      xnNum: await xnNum(req.query.xn), tuNgay: req.query.tuNgay || daysAgo(30), denNgay: req.query.denNgay || today(),
    });
    // Nhập tay có thể trùng ngày: giữ dòng Id lớn nhất
    const byDay = new Map();
    rows.forEach((r) => {
      const k = new Date(r.ngay).toISOString().slice(0, 10);
      if (!byDay.has(k) || byDay.get(k).id < r.id) byDay.set(k, r);
    });
    res.json([...byDay.values()]);
  } catch (err) {
    console.error('[doanhThuNgay]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});

module.exports = router;
