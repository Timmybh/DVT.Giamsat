// Dữ liệu mẫu dùng khi USE_MOCK=true (chưa kết nối SQL Server). Cấu trúc giống bảng thật trong eGMF.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const day = (offset, hour = 0) => {
  const d = new Date();
  d.setHours(hour, int(0, 59), 0, 0);
  d.setDate(d.getDate() + offset);
  return d.toISOString();
};
const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);

const xiNghiep = [1, 2, 3].map((n) => ({ ma: String(n), ten: `XÍ NGHIỆP MAY ${n}` }));
const to = {};
xiNghiep.forEach((xn) => {
  to[xn.ma] = Array.from({ length: 12 }, (_, k) => ({ ma: String(k + 1), ten: `Tổ ${k + 1}` }));
});

const khach = ['AF07802', 'AF01234', 'AF05555'];
const nguoi = ['VÕ THỊ NGA', 'NGÔ THỊ KIỀU OANH', 'LÊ VŨ PHONG', 'ĐẶNG QUỐC HIỆP'];
const mauList = ['8941360 NOIR', '8996818 BLANC', '9013014 GREEN'];
const sizeList = ['S', 'M', 'L', 'XL'];
const chiTietList = [['Vải chính', 'THÂN TRƯỚC'], ['Vải chính', 'THÂN SAU'], ['Vải chính', 'TAY'], ['Vải lót', 'LÓT THÂN'], ['Keo', 'KEO NẸP']];
const khongMau = new Set(['Keo']); // loại NL cắt theo chủng loại: tác nghiệp không ghi màu
const loaiNLList = [...new Set(chiTietList.map((c) => c[0]))];

const lenhSX = [];
const keHoach = [];
const tem = [];
const phieuCap = [];
const phieuCapCT = [];
const quetXuat = [];
const dieuTiet = []; // phiếu điều tiết: 1 phiếu / (lệnh, loại NL)
const tacNghiep = []; // SL sản phẩm theo màu x size của phiếu điều tiết
const banMay = []; // bó cắt (bàn may): mỗi bó in 1 tem cho mỗi chi tiết của loại NL
let soTem = 1;
let idDT = 25000;
let idBM = 1150000;
let soPC = 2610001000;

xiNghiep.forEach((xn) => {
  for (let n = 0; n < 16; n++) {
    const lenh = `TUNTT-${String(600 + Number(xn.ma) * 20 + n).padStart(4, '0')}-2026`;
    const maHang = String(int(330000, 380000));
    const maus = mauList.slice(0, int(1, 2));
    const toObj = pick(to[xn.ma]);
    const bd = int(-20, 5);
    const po = String(int(4524000000, 4525999999));
    const kh = pick(khach);
    let tong = 0;

    // Điều tiết -> bó cắt -> tem: mỗi bó in 1 tem cho mỗi chi tiết của loại NL
    const phieuDT = Object.fromEntries(loaiNLList.map((loaiNL) => {
      const p = { id: idDT++, lenhSX: lenh, loaiNL, maHang, khachHang: kh };
      dieuTiet.push(p);
      return [loaiNL, p];
    }));
    maus.forEach((mau) => sizeList.forEach((size) => {
      const slSize = int(100, 400);
      tong += slSize;
      loaiNLList.forEach((loaiNL) => {
        const p = phieuDT[loaiNL];
        const m = khongMau.has(loaiNL) ? '' : mau;
        tacNghiep.push({ idPhieu: p.id, mau: m, size, soLuong: slSize });
        let left = Math.floor(slSize * (rnd() < 0.3 ? 0.7 + rnd() * 0.25 : 1)); // có size cắt chưa đủ
        while (left > 0) {
          const sl = Math.min(left, int(20, 60));
          left -= sl;
          const bm = { idBanMay: idBM++, idPhieu: p.id, mau: m, size, soLuong: sl };
          banMay.push(bm);
          chiTietList.filter((c) => c[0] === loaiNL).forEach(([, chiTiet]) => {
            tem.push({ barcode: `BTP26100${String(soTem++).padStart(5, '0')}`, lenhSX: lenh, maHang, loaiNL, chiTiet, mau: m, size, soLuong: sl, slXuat: 0, idBanMay: bm.idBanMay, ngayTao: day(bd - int(1, 4), 10) });
          });
        }
      });
    }));
    lenhSX.push({ lenhSX: lenh, maHang, mua: 'SS27', khachHang: kh, ngay: day(bd - 15), soLuong: tong });
    keHoach.push({
      xn: xn.ma, maTo: toObj.ma, tenTo: toObj.ma, maHang, lenhSX: lenh, slLenh: tong, po: String(4524000000 + (soPC * 7919) % 1999999), soLuong: tong,
      ngayVaoChuyen: day(bd - 1), ngayBatDau: day(bd), ngayKetThuc: day(bd + int(5, 15)),
    });

    // Tổ đặt BTP theo từng màu; khâu cắt quét tem xuất (đủ hoặc thiếu)
    maus.forEach((mau, i) => {
      const soPhieu = String(soPC++);
      const ngayNhan = day(bd + i);
      const daXuat = rnd() > 0.25;
      phieuCap.push({
        xnCode: `XN${xn.ma}`, to: toObj.ma, soPhieu, ngayNhan, ngayTao: day(bd + i - 1, 9), lenhSX: lenh, maHang, mua: 'SS27',
        trangThai: daXuat ? 'ĐÃ DUYỆT' : 'MỚI TẠO', nguoiTao: pick(nguoi),
      });
      sizeList.forEach((size) => {
        const tems = tem.filter((t) => t.lenhSX === lenh && (t.mau === mau || (t.mau === '' && i === 0)) && t.size === size);
        const slDat = sum(tems.filter((t) => t.chiTiet === chiTietList[0][1]), 'soLuong');
        let slXuat = 0;
        if (daXuat) {
          tems.forEach((t) => {
            if (rnd() < 0.85) {
              t.slXuat = t.soLuong;
              if (t.chiTiet === chiTietList[0][1]) slXuat += t.soLuong;
              quetXuat.push({
                soPhieu, barcode: t.barcode, thoiGianXuat: day(bd + i, int(7, 16)), nguoiXuat: pick(nguoi), po, mau, size,
                chungLoai: t.loaiNL, soLuong: t.soLuong, thoiGianNhan: rnd() > 0.3 ? day(bd + i, 17) : null, nguoiNhan: null, traBTP: false,
              });
            }
          });
        }
        phieuCapCT.push({ soPhieu, po, mau, size, slDat, slXuat, slNhan: Math.floor(slXuat * 0.9) });
      });
    });
  }
});

// Số ngẫu nhiên cố định theo khóa (để cùng ngày/tổ luôn ra cùng số)
const hash = (str) => { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
const hInt = (key, a, b) => a + Math.floor(hash(key) * (b - a + 1));
const datesBetween = (tu, den) => {
  const out = [];
  for (let d = new Date(tu); d <= new Date(den); d.setDate(d.getDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
};
// Mã hàng đang may của từng tổ trong ngày (lấy theo kế hoạch mẫu, không có thì gán cố định)
const hangCuaTo = (xn, line, d0) => {
  const k = keHoach.find((x) => x.xn === xn && x.maTo === line && x.ngayBatDau.slice(0, 10) <= d0 && x.ngayKetThuc.slice(0, 10) >= d0);
  return k ? k.maHang : String(hInt(`${xn}${line}`, 330000, 380000));
};

// PO mẫu của tổ cho báo cáo may ra: bắt đầu rải từ 90 ngày trước, may trong 20-50 ngày
const poMau = (xn, line) => Array.from({ length: hInt(`mpo${xn}${line}`, 1, 3) }, (_, i) => ({
  po: String(hInt(`mp${xn}${line}${i}`, 4524000000, 4525999999)), maHang: String(hInt(`mh${xn}${line}${i}`, 330000, 380000)),
  lenhSX: `TUNTT-${hInt(`ml${xn}${line}${i}`, 600, 700)}-2026;`, soLuong: hInt(`ms${xn}${line}${i}`, 2000, 9000), khachHang: khach[hInt(`mk${line}${i}`, 0, 2)],
  batDau: new Date(Date.now() - hInt(`mb${xn}${line}${i}`, 5, 90) * 86400000).toISOString().slice(0, 10),
  soNgay: hInt(`mn${xn}${line}${i}`, 20, 50), ngayXuat: day(hInt(`mx${line}${i}`, 3, 40)),
}));
// PO đang chạy của tổ tại ngày d (theo kế hoạch mẫu) và size breakdown cố định theo PO
const poToMau = (xn, maTo, d) => keHoach.filter((k) => k.xn === xn && k.maTo === maTo && k.ngayVaoChuyen.slice(0, 10) <= d && k.ngayKetThuc.slice(0, 10) >= d);
const sizeToMau = (k) => mauList.slice(0, 1 + (Number(k.maHang) % 2)).flatMap((mau) => sizeList.map((size) => ({ mau, size, kh: hInt(`sz${k.po}${mau}${size}`, 80, 400) })));
const inRange = (d, tu, den) => d.slice(0, 10) >= tu && d.slice(0, 10) <= den;

module.exports = {
  xiNghiep: () => xiNghiep,
  to: ({ xn }) => to[xn] || [],
  keHoachChuaPhanBoSize: (p) => module.exports.keHoachChuaPhanBo(p).flatMap((l) => [['BK', 'S', 500], ['BK', 'M', 700]].map(([mau, size, sl]) => ({ ...l, mau, size, slLenh: sl }))),
  temTra: ({ ma }) => (!/^(BTP|BTH)/i.test(ma) ? [] : [0, 1].map((i) => ({
    loaiTem: /^BTH/i.test(ma) ? 'Tem tổng hợp (phối bộ)' : 'Tem BTP cắt', barcode: ma.toUpperCase().replace(/-IN$/, ''), temBTPXuat: `${ma.toUpperCase().replace(/-IN$/, '')}${i ? '-IN' : ''}`, ngayTao: new Date(Date.now() - 3 * 86400000),
    lenhSX: 'TUNTT-0622-2026', maHang: '345214', mua: 'SS27', loaiNL: 'Vải chính', chiTiet: '', mau: /^BTH/i.test(ma) ? null : '8941360 NOIR', mauVai: 'NOIR', mapMau: /^BTP2611006977/i.test(ma) ? '23B/ GRAY DUST=23B; 77B/ NIGHT FOREST=77B; 88C/ RED=88C' : null, dsMau: /^BTP2611006977/i.test(ma) ? '23B/ GRAY DUST;77B/ NIGHT FOREST' : /^BTH/i.test(ma) ? '4178617 - DKT-N07A BLACK; 4178618 - DKT-N07A NAVY; 4178619 - DKT-N07A RED' : '', size: 'M',
    banCat: 'BC-12', banMay: 'Bàn may 3', phieuHoachToan: 'HT-2610-0042', viTri: 'Kệ A2', phongBan: 'Xí nghiệp may 1', slTem: 40, slThucXuat: 30,
    soPhieuCap: `PC-2611-00${i + 7}`, temXuat: `CAP2611000${i + 5}`, lenhXuat: 'TUNTT-0622-2026', po: '4524284980', sizeDat: i ? 'XL' : 'M', xn: 'XN1', maTo: '3',
    slXuat: 15, thoiGianXuat: new Date(Date.now() - (2 - i) * 86400000), nguoiXuat: 'Nguyễn Văn A', slNhan: i ? null : 15, thoiGianNhan: i ? null : new Date(Date.now() - 86400000),
  }))),
  khXuatTem: (p) => Object.values(p).flatMap((po) => [
    { xnTen: 'XÍ NGHIỆP MAY 1', maTo: '3', po, maHang: '345214', mau: '8941360 NOIR', size: 'M', soLuong: 100 },
    { xnTen: 'XÍ NGHIỆP MAY 1', maTo: '3', po, maHang: '345214', mau: 'NOIR', size: 'L', soLuong: 100 },
  ]),
  muaTheoLenh: (p) => Object.values(p).map((lenhSX, i) => ({ lenhSX, mua: ['SS27', 'FW26', 'SS26'][i % 3] })),
  temLot: ({ goc, ma }) => (!/^BTP/i.test(goc) ? [] : [{
    code: ma.toUpperCase(), barcode: goc.toUpperCase(), lenhSX: 'OANHTTK-0442-2026', maHang: '380327', mua: 'SS27', banMay: '5', size: 'M', cay: Number(ma.split('-').pop()),
    maCay: 'NA260922495', soLop: 15, lot: '001', loaiNL: 'Vải chính', chiTiet: '', part: '', po: '', soLuong: 15, nguoiCat: 'Huỳnh Trọn Đoàn', nguoiTrai: 'Vũ Quốc Bảo',
    ngayTao: new Date(Date.now() - 2 * 86400000), phongBan: 'XÍ NGHIỆP MAY 2',
  }]),
  khTheoLenhTem: (p) => Object.values(p).flatMap((lenhSX) => [
    { lenhSX, po: '4558954786FOA409786ADD', slLenh: 600, maTo: '6', xn: 'XÍ NGHIỆP MAY 2', maHang: '380327', slKH: 600, ngayBatDau: new Date(Date.now() - 86400000), ngayKetThuc: new Date(Date.now() + 5 * 86400000), tinhTrang: '' },
    { lenhSX, po: '4558954792FOA409786', slLenh: 1200, maTo: '6', xn: 'XÍ NGHIỆP MAY 2', maHang: '380327', slKH: 700, ngayBatDau: new Date(Date.now() - 86400000), ngayKetThuc: new Date(Date.now() + 8 * 86400000), tinhTrang: '' },
    { lenhSX, po: '4558954792FOA409786', slLenh: 1200, maTo: '7', xn: 'XÍ NGHIỆP MAY 2', maHang: '380327', slKH: 500, ngayBatDau: new Date(Date.now() + 2 * 86400000), ngayKetThuc: new Date(Date.now() + 9 * 86400000), tinhTrang: '' },
    { lenhSX, po: '4558954799FOA409786', slLenh: 300, maTo: null, xn: null, maHang: null, slKH: null, ngayBatDau: null, ngayKetThuc: null, tinhTrang: null },
  ]),
  temGiaCong: ({ ma }) => (!/^BTP/i.test(ma) ? [] : [{
    temBTP: ma.toUpperCase().replace(/-IN$/, ''), temGC: `${ma.toUpperCase().replace(/-IN$/, '')}-IN`, loaiGC: 'IN', maGC: 'IN-V', slXuat: 40, thoiGianXuat: new Date(Date.now() - 2.5 * 86400000),
    nguoiXuat: 'Phạm Thị Loan', slNhan: 40, thoiGianNhan: new Date(Date.now() - 2.2 * 86400000), nguoiNhan: 'Trần Văn B', lanQuet: 1, ghiChu: '',
    maPhieu: 'GC-2611-0101', donVi: 'CÔNG TY IN ABC', phanHe: 'In', trangThai: 'Đã nhận',
  }]),
  keHoachChuaPhanBo: ({ dept }) => [
    { lenhSX: 'TRIHD-0901-2026', ngayLenh: new Date(Date.now() - 5 * 86400000), po: `MAU-${dept}-CHUA-PB`, maHang: 'WJ71Y2NC', slLenh: 1200, daDangKy: true },
    { lenhSX: 'TRIHD-0902-2026', ngayLenh: new Date(Date.now() - 4 * 86400000), po: `MAU-${dept}-CHUA-DK`, maHang: 'WJ71Y2NC', slLenh: 800, daDangKy: false },
  ],
  keHoachPhanBo: ({ xn, tuNgay, denNgay }) =>
    keHoach.filter((k) => k.xn === xn && (!tuNgay || k.ngayKetThuc.slice(0, 10) >= tuNgay) && (!denNgay || k.ngayBatDau.slice(0, 10) <= denNgay))
      .sort((a, b) => Number(a.maTo) - Number(b.maTo) || a.ngayBatDau.localeCompare(b.ngayBatDau))
      .map((k, i) => ({ ...k, tinhTrang: ['Kế hoạch', 'Hoàn thành', 'Chờ nhập kho', 'Kế hoạch / Hoàn thành'][i % 4] }))
      .flatMap((k, i) => (i % 5 ? [{ ...k, loaiLenh: 'Lệnh gốc' }] : [
        // lệnh ra cho XN khác rồi thu hồi hết, ra lệnh mới cho XN này (bán PO)
        { ...k, loaiLenh: 'Lệnh gốc', typeCt: 0, dept: 'M9' },
        { ...k, lenhSX: `${k.lenhSX}-TH`, slLenh: -k.slLenh, soLuong: null, loaiLenh: 'Lệnh thu hồi', typeCt: 2, lenhGoc: k.lenhSX, dept: 'M9' },
        { ...k, lenhSX: `${k.lenhSX}-MOI`, soLuong: null, loaiLenh: 'Lệnh gốc', typeCt: 0, dept: 'M1' },
        { ...k, lenhSX: `${k.lenhSX}-DC`, slLenh: 5, soLuong: null, loaiLenh: 'Lệnh điều chỉnh', typeCt: 1, lenhGoc: `${k.lenhSX}-MOI`, dept: 'M1' },
      ])),
  // PO đầu tiên của mỗi XN: SBD nhập theo màu, không có size (như PO 4558955102FOA409991)
  datTheoSize: (p, { rows = [] } = {}) => rows.filter((r) => r.maTo && r.slPhanBo).map((r, i) => {
    const d = Math.round(r.slPhanBo * [1, 0.8, 0.5, 0][i % 4]);
    return { maTo: r.maTo, po: r.po, mau: r.mau, size: r.size, slDat: d, slXuat: Math.round(d * 0.9), slNhan: Math.round(d * 0.7) };
  }),
  keHoachTheoSize: (p) => {
    const rs = module.exports.sbdDuSize(p);
    const po0 = rs[0]?.po;
    const m = new Map();
    return rs.flatMap((r) => {
      if (r.po !== po0) return [r];
      const k = `${r.maTo}|${r.mau}`;
      if (m.has(k)) { m.get(k).soLuong += r.soLuong; return []; }
      const g = { ...r, size: '' }; m.set(k, g); return [g];
    });
  },
  sbdDuSize: ({ xn, tuNgay, denNgay }) => keHoach
    .filter((k) => k.xn === xn && (!tuNgay || k.ngayKetThuc.slice(0, 10) >= tuNgay) && (!denNgay || k.ngayBatDau.slice(0, 10) <= denNgay))
    .flatMap((k) => {
      const maus = mauList.slice(0, 1 + (Number(k.maHang) % 2));
      return maus.flatMap((mau) => ['M', 'S', 'L', 'XL', 'XS'].map((size) => ({
        maTo: k.maTo, maHang: k.maHang, po: k.po, mau, size, soLuong: Math.round(k.soLuong / maus.length / 5), thuTuSize: null,
      })));
    }),
  lenhTheoSize: (p) => module.exports.sbdDuSize(p).filter((r) => r.size !== 'XS').map((r) => ({
    lenhSX: keHoach.find((k) => k.po === r.po).lenhSX, po: r.po, maHang: r.maHang, mau: r.mau.split(' ')[0], size: r.size,
    slLenh: r.soLuong + (r.size === 'M' ? 10 : 0), ngayLenh: '2026-10-16T00:00:00.000Z',
  })),
  // Mỗi PO thứ 3 có 1 lệnh thu hồi chưa hoàn thiện (trạng thái 2) trừ size M, L
  thuHoiChoPO: (p) => Object.keys(p).filter((k) => /^p\d+$/.test(k)).map((k) => p[k]).flatMap((po) => {
    const k = keHoach.find((x) => x.po === po);
    if (!k || hInt(`th${po}`, 0, 2)) return [];
    const mau = mauList[0].split(' ')[0];
    return ['M', 'L'].map((size) => ({ lenhGoc: k.lenhSX, po, lenhSX: `${k.lenhSX}-TH2`, trangThai: 2, mau, size, sl: -hInt(`ths${po}${size}`, 20, 120) }));
  }),
  lenhSizePO: ({ po }) => {
    const k = keHoach.find((x) => x.po === po) || (/-CHUA-PB$/.test(po) && { lenhSX: 'TRIHD-0901-2026', maHang: '1', soLuong: 1200 });
    if (!k) return [];
    const maus = mauList.slice(0, 1 + (Number(k.maHang) % 2)).map((m) => m.split(' ')[0]);
    // lệnh gốc M9 đã thu hồi về 0, lệnh mới M1 (bán PO) như mock keHoachPhanBo
    return [[k.lenhSX, 'M1', 1], [`${k.lenhSX}-MOI`, 'M1', 1], [`${k.lenhSX}-CU`, 'M9', 0]].flatMap(([lenhSX, dept, h]) => maus.flatMap((mau) =>
      ['XS', 'S', 'M', 'L', 'XL'].map((size) => ({ lenhSX, mau, size, slLenh: h * (Math.round(k.soLuong / maus.length / 5) + (size === 'M' ? 10 : 0)), dept }))));
  },
  keHoachSize: ({ xn, to: maTo, maHang, po }) => {
    const k = keHoach.find((x) => x.xn === xn && x.maTo === maTo && x.maHang === maHang && (!po || x.po === po));
    if (!k) return [];
    const maus = mauList.slice(0, 1 + (Number(maHang) % 2));
    let n = 0;
    return maus.flatMap((mau) => ['M', 'S', 'L', 'XL', 'XS'].map((size) => ({ mau, size, soLuong: Math.round(k.soLuong / maus.length / sizeList.length), thuTu: n++, thuTuSize: null })));
  },
  sanLuongTheoHang: () => keHoach.map((k) => ({
    xn: `Xí Nghiệp 0${k.xn}`, line: k.maTo, maHang: k.maHang, po: k.po,
    slSX: Math.floor(k.soLuong * Math.min(1, Math.max(0, (Date.now() - new Date(k.ngayBatDau)) / (new Date(k.ngayKetThuc) - new Date(k.ngayBatDau))))),
  })),
  phieuCapBTP: ({ xnCode, to: maTo, tuNgay, denNgay }) =>
    phieuCap.filter((p) => p.xnCode === xnCode && p.to === maTo && inRange(p.ngayNhan, tuNgay, denNgay))
      .map((p) => {
        const ct = phieuCapCT.filter((c) => c.soPhieu === p.soPhieu);
        return { ...p, slDat: sum(ct, 'slDat'), slXuat: sum(ct, 'slXuat'), slNhan: sum(ct, 'slNhan') };
      })
      .sort((a, b) => b.ngayNhan.localeCompare(a.ngayNhan)),
  chiTietDatBTP: ({ xnCode, to: maTo, tuNgay, denNgay, lenhSX: lenh, po }) =>
    phieuCap.filter((p) => p.xnCode === xnCode && (!maTo || p.to === maTo) && inRange(p.ngayNhan, tuNgay, denNgay) && (!lenh || p.lenhSX.includes(lenh)))
      .sort((a, b) => Number(a.to) - Number(b.to) || b.ngayNhan.localeCompare(a.ngayNhan))
      .flatMap((p) => phieuCapCT.filter((c) => c.soPhieu === p.soPhieu && (!po || c.po.includes(po))).map((c) => ({
        maTo: p.to, soPhieu: p.soPhieu, ngayNhan: p.ngayNhan, lenhSX: p.lenhSX, maHang: p.maHang,
        po: c.po, mau: c.mau, size: c.size, slDat: c.slDat, slCap: c.slXuat, slNhan: c.slNhan,
      }))),
  khSBDTheoPhieuCap: ({ xnCode, to: maTo }) => {
    const m = new Map();
    phieuCap.filter((p) => p.xnCode === xnCode && (!maTo || p.to === maTo)).forEach((p) => phieuCapCT.filter((c) => c.soPhieu === p.soPhieu).forEach((c) => {
      const k = `${p.to}|${c.po}|${c.mau}|${c.size}`;
      m.set(k, { maTo: p.to, po: c.po, mau: c.mau, size: c.size, soLuong: Math.max((m.get(k) || {}).soLuong || 0, Math.round(c.slDat * 1.1)) });
    }));
    return [...m.values()];
  },
  datTatCaToTheoPhieuCap: () => {
    const m = new Map();
    phieuCap.forEach((p) => phieuCapCT.filter((c) => c.soPhieu === p.soPhieu).forEach((c) => {
      const k = `${p.xnCode}|${p.to}|${p.lenhSX}|${c.po}|${c.mau}|${c.size}`;
      const x = m.get(k) || m.set(k, { xnCode: p.xnCode, maTo: p.to, lenhSX: p.lenhSX, po: c.po, mau: c.mau, size: c.size, slDat: 0 }).get(k);
      x.slDat += c.slDat;
    }));
    return [...m.values()];
  },
  lenhTheoPhieuCap: (q) => module.exports.datTatCaToTheoPhieuCap(q)
    .map((d) => ({ lenhSX: String(d.lenhSX).replace(/;\s*$/, ''), po: d.po, mau: d.mau, size: d.size, slLenh: Math.round(d.slDat * (1 + hash(`ln${d.po}${d.size}`) * 0.3)) })),
  sotMaHang: ({ tuNgay, denNgay }) => {
    const rows = [];
    for (let d = new Date(denNgay); d >= new Date(tuNgay) && rows.length < 400; d = new Date(d - 86400000)) {
      const ngay = d.toISOString().slice(0, 10);
      xiNghiep.forEach((xn) => to[xn.ma].slice(0, 6).forEach((t) => {
        const maHang = hangCuaTo(xn.ma, t.ma, ngay);
        const tong = hInt(`ld${xn.ma}${t.ma}`, 26, 38);
        const coQT = hash(`qt${maHang}`) > 0.2;
        const sot = Math.round(1500 + hash(`sot${maHang}`) * 4000);
        rows.push({
          ngay, xn: `XN${xn.ma}`, line: t.ma, maHang, tongLD: tong, hienDien: tong - hInt(`vm${xn.ma}${t.ma}${ngay}`, 0, 4), ldTheoMa: tong - hInt(`lm${t.ma}`, 0, 3),
          idQTCN: coQT ? 600 : null, loaiHS: coQT ? (hash(`hs${maHang}`) > 0.7 ? 'SAM' : 'SOT') : null, sot: coQT ? sot : null, ldQTCN: coQT ? 30 : null, mucTieu: coQT ? Math.round((28800 * 30) / sot) : null,
          nhipDo: coQT ? Math.round((sot / 30) * 100) / 100 : null, thoiGianLamViec: coQT ? 28800 : null, khachHang: coQT ? pick(khach) : null,
          chungLoai: coQT ? 'ÁO KHOÁC 1 LỚP' : null, phienBan: coQT ? 1 : null, trangThai: coQT ? 'Đã ban hành' : null,
        });
      }));
    }
    return rows;
  },
  phieuCapChiTiet: ({ soPhieu }) => phieuCapCT.filter((c) => c.soPhieu === soPhieu),
  phieuXuatTheoPhieuCap: ({ soPhieu }) => quetXuat.filter((x) => x.soPhieu === soPhieu)
    .sort((a, b) => a.thoiGianXuat.localeCompare(b.thoiGianXuat))
    .map((x, i) => ({ ...x, mauSP: `89413${60 + (i % 3)}`, mapMau: i % 5 === 4 ? 'PEPPERGREEN=05-PEPPERGREEN; E-BLUELEMONADE=02-E.LECTRICBLUE; CORDOVAN=09-CORDOVAN; SILVER=14-SILVER' : null, mauVai: i % 5 === 4 ? 'PEPPERGREEN;E-BLUELEMONADE;CORDOVAN' : x.mau })),
  lenhSX: ({ q }) => lenhSX.filter((l) => !q || l.lenhSX.includes(q) || l.maHang.includes(q))
    .sort((a, b) => b.ngay.localeCompare(a.ngay)).slice(0, 50),
  // NXT BTP cắt theo lệnh có ngày lệnh trong khoảng (như src/btpLenh.js): tem thân chính vải chính, mọi ngày tạo tem
  // SL may mẫu theo lệnh (phiếu điều tiết DuTruHaoHut): 0 hoặc 2-12 cái
  mayMau: (lenh) => (lenh && hInt(`mm${lenh}`, 0, 3) ? hInt(`mmsl${lenh}`, 2, 12) : 0),
  btpCatLenh: ({ lenhSX: lenh, tuNgay, denNgay }) => lenhSX.filter((l) => (lenh ? l.lenhSX === lenh : inRange(l.ngay, tuNgay, denNgay))).map((l) => {
    const ts = tem.filter((t) => t.lenhSX === l.lenhSX && /chính|vc/i.test(t.loaiNL || '') && t.chiTiet === chiTietList[0][1]); // mẫu không có tem chi tiết trống: lấy chi tiết đầu
    const qs = quetXuat.filter((x) => ts.some((t) => t.barcode === x.barcode));
    const slBTP = ts.reduce((a, t) => a + t.soLuong, 0);
    const slXuat = qs.reduce((a, x) => a + x.soLuong, 0);
    return {
      lenhSX: l.lenhSX, ngayLenh: l.ngay, maHang: l.maHang, slLenh: l.soLuong, soTem: ts.length, slBTP, slXuat,
      slVaoChuyen: qs.filter((x) => x.thoiGianNhan).reduce((a, x) => a + x.soLuong, 0), slTon: slBTP - slXuat, slMayMau: module.exports.mayMau(l.lenhSX),
    };
  }),
  btpCatNXT: ({ lenhSX: lenh, tuNgay, denNgay }) => tem
    .filter((t) => (!lenh || t.lenhSX === lenh) && inRange(t.ngayTao, tuNgay, denNgay))
    .flatMap((t) => {
      const goc = {
        loaiTem: 'Tem cắt', barcode: t.barcode, ngayTao: t.ngayTao, lenhSX: t.lenhSX, maHang: t.maHang, mua: 'SS27', loaiNL: t.loaiNL, chiTiet: t.chiTiet,
        mau: t.mau, mauVai: t.mau, size: t.size, banCat: 1 + (t.idBanMay % 9), banMay: t.idBanMay % 500, idBanMay: t.idBanMay, phieuHoachToan: String(130000 + (t.idBanMay % 5000)),
      };
      const xs = quetXuat.filter((x) => x.barcode === t.barcode);
      if (!xs.length) return [{ ...goc, slCat: t.soLuong, slTon: t.soLuong - t.slXuat }];
      return xs.map((x, i) => {
        const pc = phieuCap.find((p) => p.soPhieu === x.soPhieu);
        return {
          ...goc, slCat: i ? null : t.soLuong, slTon: i ? null : t.soLuong - t.slXuat,
          soPhieuCap: x.soPhieu, temXuat: x.barcode, lenhXuat: pc.lenhSX, po: x.po, sizeDat: x.size, xn: pc.xnCode, maTo: pc.to,
          ngayNhan: pc.ngayNhan, slXuat: x.soLuong, thoiGianXuat: x.thoiGianXuat, nguoiXuat: x.nguoiXuat,
          slNhan: x.thoiGianNhan ? x.soLuong : null, thoiGianNhan: x.thoiGianNhan,
        };
      });
    })
    .sort((a, b) => a.ngayTao.localeCompare(b.ngayTao) || a.barcode.localeCompare(b.barcode)),
  btpCatXuat: ({ lenhSX: lenh, loaiNL, chiTiet, mau, size, tuNgay, denNgay }) => {
    const codes = new Set(tem.filter((t) => t.lenhSX === lenh && t.loaiNL === loaiNL && t.chiTiet === chiTiet && t.mau === mau && t.size === size
      && (!tuNgay || inRange(t.ngayTao, tuNgay, denNgay))).map((t) => t.barcode));
    const groups = new Map();
    quetXuat.filter((x) => codes.has(x.barcode)).forEach((x) => {
      const pc = phieuCap.find((p) => p.soPhieu === x.soPhieu);
      const ct = phieuCapCT.find((c) => c.soPhieu === x.soPhieu && c.mau === x.mau && c.size === x.size) || {};
      const key = `${x.soPhieu}|${ct.size}`;
      const g = groups.get(key) || {
        soPhieuCap: x.soPhieu, xn: pc.xnCode, maTo: pc.to, po: ct.po, mauDat: ct.mau, sizeDat: ct.size,
        slDat: ct.slDat, slDaXuatPhieu: ct.slXuat, soTem: 0, soLuong: 0, tuLuc: x.thoiGianXuat, denLuc: x.thoiGianXuat,
      };
      g.soTem++; g.soLuong += x.soLuong;
      if (x.thoiGianXuat < g.tuLuc) g.tuLuc = x.thoiGianXuat;
      if (x.thoiGianXuat > g.denLuc) g.denLuc = x.thoiGianXuat;
      groups.set(key, g);
    });
    return [...groups.values()];
  },
  cumChuyen: () => [],
  keHoachNgay: ({ xn, d0 }) => (to[xn] || []).map((t) => ({ line: t.ma, maHang: hangCuaTo(xn, t.ma, d0), keHoach: hInt(`kh${xn}${t.ma}${d0}`, 500, 1100) })),
  sanLuongGio: ({ d0 }) => xiNghiep.flatMap((xn) => to[xn.ma].map((t) => {
    const row = { xn: `XN${xn.ma}`, line: `Chuyền ${t.ma}`, maHang: hangCuaTo(xn.ma, t.ma, d0) };
    const isToday = d0 === new Date().toISOString().slice(0, 10);
    const maxH = isToday ? Math.min(14, Math.max(1, ((new Date().getUTCHours() + 7) % 24) - 6)) : 10;
    for (let h = 1; h <= 14; h++) {
      row[`h${h}`] = h <= maxH ? hInt(`h${xn.ma}${t.ma}${d0}${h}`, 40, 110) : 0;
      row[`r${h}`] = h <= maxH ? hInt(`r${xn.ma}${t.ma}${d0}${h}`, 0, 8) : 0;
      row[`f${h}`] = h <= maxH ? hInt(`f${xn.ma}${t.ma}${d0}${h}`, 0, 3) : 0;
    }
    return row;
  })),
  laoDong: ({ d0 }) => xiNghiep.flatMap((xn) => to[xn.ma].map((t) => {
    const tong = hInt(`ld${xn.ma}${t.ma}`, 28, 42);
    return { xn: `XÍ NGHIỆP MAY ${xn.ma}`, line: t.ma, tong, hienDien: tong - hInt(`vm${xn.ma}${t.ma}${d0}`, 0, 5) };
  })),
  qcNscl: ({ tuNgay, denNgay }) => datesBetween(tuNgay, denNgay).flatMap((d) => xiNghiep.flatMap((xn) => to[xn.ma].map((t) => {
    // hôm nay: 1/4 số tổ chưa bấm (để thử cảnh báo QC)
    if (d === new Date().toISOString().slice(0, 10) && Number(t.ma) % 4 === 2) return { ngay: d, xn: `Xí Nghiệp 0${xn.ma}`, line: t.ma, dat: 0, loi: 0, sua: 0 };
    const dat = hInt(`qd${xn.ma}${t.ma}${d}`, 350, 800);
    const loi = hInt(`ql${xn.ma}${t.ma}${d}`, 5, 60);
    return { ngay: d, xn: `Xí Nghiệp 0${xn.ma}`, line: t.ma, dat, loi, sua: Math.floor(loi * 0.8) };
  }))),
  qcNsclPO: ({ tuNgay }) => xiNghiep.flatMap((xn) => to[xn.ma].flatMap((t) => poMau(xn.ma, t.ma).map((p, i) => {
    if (Number(t.ma) % 4 === 2 && tuNgay === new Date().toISOString().slice(0, 10)) return null;
    const dat = hInt(`qp${xn.ma}${t.ma}${p.po}${tuNgay}`, 150, 400) * (i ? 0.3 : 1);
    const fix = hInt(`qpf${xn.ma}${t.ma}${p.po}`, 2, 20);
    return { xn: `Xí Nghiệp 0${xn.ma}`, line: t.ma, po: p.po, maHang: p.maHang, dat: Math.round(dat), loi: hInt(`qpr${p.po}`, 0, 3), sua: fix };
  }).filter(Boolean))),
  khToNgay: ({ xn }) => (to[xn] || []).flatMap((t) => poMau(xn, t.ma).map((p) => ({
    maTo: t.ma, maHang: p.maHang, po: p.po, soLuong: p.soLuong, ngayBatDau: p.batDau, ngayKetThuc: p.ngayXuat,
  }))),
  qcLoiChiTiet: ({ tuNgay, denNgay }) => {
    const loiList = [['QAD00012', 'Sụp mí', 'Cụm Lỗi Cấu Trúc'], ['QAD00019', 'Đứt chỉ', 'Cụm Lỗi Cấu Trúc'], ['QAD00076', 'Dơ dầu', 'Cụm Lỗi Vệ Sinh Công Nghiệp'],
      ['QAD00003', 'Lỗi vải', 'Cụm Lỗi NPL'], ['QAD00105', 'Rạn đường may', 'Cụm Lỗi Cấu Trúc'], ['QAD00106', 'Lỗi dơ phấn', 'Cụm Lỗi Vệ Sinh Công Nghiệp']];
    const n = datesBetween(tuNgay, denNgay).length;
    return xiNghiep.flatMap((xn) => to[xn.ma].flatMap((t) => loiList.map(([maLoi, tenLoi, cumLoi]) => ({
      xn: `Xí Nghiệp 0${xn.ma}`, line: t.ma, maLoi, tenLoi, cumLoi, soLan: hInt(`lc${xn.ma}${t.ma}${maLoi}`, 0, 8) * n,
    }))));
  },
  qcLoiGio: ({ tuNgay }) => xiNghiep.flatMap((xn) => to[xn.ma].flatMap((t) => [1, 2, 3, 5].flatMap((h) => [['QAD00001', 'Nhăn, vặn'], ['QAD00052', 'Sót chỉ']]
    .map(([maLoi, tenLoi]) => ({ xn: `Xí Nghiệp 0${xn.ma}`, line: t.ma, gioLam: `C_${h}H`, maLoi, tenLoi, soLan: hInt(`lg${xn.ma}${t.ma}${h}${maLoi}${tuNgay}`, 0, 3) }))
    .filter((r) => r.soLan)))),
  qcLogLoi: ({ tuNgay, denNgay }) => {
    let id = 0;
    return datesBetween(tuNgay, denNgay).flatMap((d) => module.exports.qcLoiGio({ tuNgay: d }).flatMap((r) => Array.from({ length: r.soLan }, (_, i) => ({
      id: ++id, ngay: d, xn: r.xn, line: r.line, checkPoint: `0${2300 + Number(r.line)}`, gioLam: r.gioLam, maLoi: r.maLoi, tenLoi: r.tenLoi,
      matTruoc: i % 2 === 0, benTrong: false, canhBao: false, viTri: '', mucDo: '',
    })))).reverse();
  },
  doanhThuNgay: ({ xnNum, tuNgay, denNgay }) => datesBetween(tuNgay, denNgay).map((d, i) => {
    const keHoach = hInt(`dtk${xnNum}${d}`, 30000, 45000);
    const thucHien = Math.floor(keHoach * (0.75 + hash(`dtt${xnNum}${d}`) * 0.35));
    return { id: i + 1, ngay: d, keHoach, thucHien, conLai: keHoach - thucHien };
  }),
  // ---- Nhập xuất tồn theo điều tiết ----
  dtPhieu: ({ lenhSX: lenh }) => dieuTiet.filter((p) => p.lenhSX === lenh).map((p) => ({ id: p.id, loaiNL: p.loaiNL })),
  dtTacNghiep: ({ lenhSX: lenh }) => {
    const ids = new Set(dieuTiet.filter((p) => p.lenhSX === lenh).map((p) => p.id));
    return tacNghiep.filter((t) => ids.has(t.idPhieu));
  },
  dtBanMay: ({ lenhSX: lenh }) => {
    const ids = new Set(dieuTiet.filter((p) => p.lenhSX === lenh).map((p) => p.id));
    const groups = new Map();
    banMay.filter((b) => ids.has(b.idPhieu)).forEach((b) => {
      const tems = tem.filter((t) => t.idBanMay === b.idBanMay);
      if (!tems.length) return;
      const key = [b.idPhieu, b.mau, b.size].join('|');
      const g = groups.get(key) || { idPhieu: b.idPhieu, mau: b.mau, size: b.size, soBo: 0, slCat: 0, slXuat: 0 };
      g.soBo++; g.slCat += b.soLuong; g.slXuat += Math.min(...tems.map((t) => t.slXuat));
      groups.set(key, g);
    });
    return [...groups.values()];
  },
  dtChiTiet: ({ lenhSX: lenh, mau, size, loaiNL }) => {
    const groups = new Map();
    tem.filter((t) => t.lenhSX === lenh && (mau === '*' || t.mau === mau) && t.size === size && (!loaiNL || t.loaiNL === loaiNL)).forEach((t) => {
      const key = `${t.loaiNL}|${t.chiTiet}`;
      const g = groups.get(key) || { loaiNL: t.loaiNL, chiTiet: t.chiTiet, soTem: 0, slCat: 0, slXuat: 0 };
      g.soTem++; g.slCat += t.soLuong; g.slXuat += t.slXuat;
      groups.set(key, g);
    });
    return [...groups.values()].map((g) => ({ ...g, slTon: g.slCat - g.slXuat }));
  },
  dtPhieuCap: ({ lenhSX: lenh, mau, size, loaiNL }) => {
    const groups = new Map();
    const tems = new Map(tem.filter((t) => t.lenhSX === lenh && (mau === '*' || t.mau === mau) && t.size === size && (!loaiNL || t.loaiNL === loaiNL)).map((t) => [t.barcode, t]));
    const temMoiBo = (id) => tem.filter((t) => t.idBanMay === id).length;
    quetXuat.filter((x) => tems.has(x.barcode)).forEach((x) => {
      const t = tems.get(x.barcode);
      const key = `${x.soPhieu}|${t.loaiNL}`;
      const pc = phieuCap.find((p) => p.soPhieu === x.soPhieu);
      const ct = phieuCapCT.find((c) => c.soPhieu === x.soPhieu && c.mau === x.mau && c.size === x.size) || {};
      const g = groups.get(key) || {
        soPhieuCap: x.soPhieu, loaiNL: t.loaiNL, xn: pc.xnCode, maTo: pc.to, po: ct.po, sizeDat: ct.size, slDat: ct.slDat,
        soTem: 0, bo: new Map(), tuLuc: x.thoiGianXuat, denLuc: x.thoiGianXuat,
      };
      g.soTem++;
      const b = g.bo.get(t.idBanMay) || { n: 0, min: Infinity };
      b.n++; b.min = Math.min(b.min, x.soLuong);
      g.bo.set(t.idBanMay, b);
      if (x.thoiGianXuat < g.tuLuc) g.tuLuc = x.thoiGianXuat;
      if (x.thoiGianXuat > g.denLuc) g.denLuc = x.thoiGianXuat;
      groups.set(key, g);
    });
    return [...groups.values()].map(({ bo, ...g }) => ({
      ...g, soBo: bo.size, slSP: [...bo.entries()].reduce((s, [id, b]) => s + (b.n >= temMoiBo(id) ? b.min : 0), 0),
    }));
  },
  // Báo cáo may ra: mỗi tổ 1-3 PO, số lũy kế tăng theo ngày từ ngày bắt đầu
  mayRa: ({ xn, tuNgay, denNgay }) => (to[xn] || []).flatMap((t) => poMau(xn, t.ma).map((p) => {
    const f = (d) => Math.max(0, Math.min(1, (new Date(d) - new Date(p.batDau)) / (p.soNgay * 86400000)));
    const truoc = new Date(new Date(tuNgay) - 86400000).toISOString().slice(0, 10);
    const vaoLK = Math.floor(p.soLuong * Math.min(1, f(denNgay) * 1.15));
    const vaoTruoc = Math.floor(p.soLuong * Math.min(1, f(truoc) * 1.15));
    const nhapLK = Math.floor(p.soLuong * Math.max(0, f(denNgay) - 0.08));
    const nhapTruoc = Math.floor(p.soLuong * Math.max(0, f(truoc) - 0.08));
    return {
      maTo: t.ma, po: p.po, maHang: p.maHang, lenhSX: p.lenhSX, soLuong: p.soLuong, khachHang: p.khachHang,
      vaoKy: vaoLK - vaoTruoc, vaoLK, nhapKy: nhapLK - nhapTruoc, nhapLK, ngayBatDau: p.batDau, ngayXuat: p.ngayXuat,
    };
  }).filter((r) => r.vaoKy > 0 || r.nhapKy > 0)),
  nsclLuuTru: () => ['pro_nscl_03_2026', 'pro_nscl_04_2026'].map((name) => ({ name })),
  mayRaHiPro: ({ tuNgay, denNgay }) => xiNghiep.flatMap((xn) => to[xn.ma].flatMap((t) => poMau(xn.ma, t.ma).map((p) => {
    const f = (d) => Math.max(0, Math.min(1, (new Date(d) - new Date(p.batDau)) / (p.soNgay * 86400000)));
    const lk = (d) => Math.floor(p.soLuong * Math.max(0, f(d) - 0.03));
    const truoc = new Date(new Date(tuNgay) - 86400000).toISOString().slice(0, 10);
    const homQua = new Date(new Date(denNgay) - 86400000).toISOString().slice(0, 10);
    return { xn: `Xí Nghiệp 0${xn.ma}`, line: t.ma, po: p.po, maHang: p.maHang, mayRaKy: lk(denNgay) - lk(truoc), mayRaNgay: lk(denNgay) - lk(homQua), mayRaLK: lk(denNgay) };
  }))).concat(keHoach.filter((k) => k.ngayBatDau.slice(0, 10) <= denNgay).map((k) => {
    const f = Math.min(1, (new Date(denNgay) - new Date(k.ngayBatDau)) / (new Date(k.ngayKetThuc) - new Date(k.ngayBatDau)));
    return { xn: `Xí Nghiệp 0${k.xn}`, line: k.maTo, po: k.po, maHang: k.maHang, mayRaKy: 0, mayRaNgay: hInt(`sxn${k.po}${denNgay}`, 40, 160), mayRaLK: Math.floor(k.soLuong * Math.max(0, f) * 0.9), datNgay: hInt(`sxn${k.po}${denNgay}`, 40, 160) - 6, loiNgay: hInt(`lo${k.po}`, 3, 15) };
  })),
  // Tổ trưởng may: kế hoạch tổ (PO đang chạy tại ngày d), size theo SBD, phiếu đặt có 1 dòng sai size và 1 size đặt vượt KH
  poToMay: ({ xn, to: maTo, d }) => poToMau(xn, maTo, d).map((k) => ({ po: k.po, chay: 1 })),
  khToPO: ({ xn, to: maTo, d }) => poToMau(xn, maTo, d).map((k) => ({
    po: k.po, maHang: k.maHang, lenhSX: k.lenhSX, soLuong: k.soLuong, khNgay: Math.round(k.soLuong / 8), ngayVaoChuyen: k.ngayVaoChuyen, ngayKetThuc: k.ngayKetThuc, hoanThanh: 0, nangLuc: 350,
  })),
  khToSize: ({ xn, to: maTo, d }) => poToMau(xn, maTo, d).flatMap((k) => sizeToMau(k).map((x) => ({ po: k.po, maHang: k.maHang, mau: x.mau, size: x.size, soLuong: x.kh, dangChay: 1 }))),
  datToSize: ({ xn, to: maTo, d }) => poToMau(xn, maTo, d).flatMap((k, i) => {
    const rows = sizeToMau(k).flatMap((x, j) => {
      const dat = Math.round(x.kh * (j === 1 && i === 0 ? 0.7 : 0.45));
      return [
        { soPhieu: `26${1000 + i}${j}1`, lenhSX: `${k.lenhSX};`, ngayTao: `${d}T02:00:00.000Z`, ngayNhan: `${d}T01:00:00.000Z`, po: k.po, maHang: k.maHang, mau: x.mau, size: x.size, slDat: dat, slNhan: Math.floor(dat * 0.8) },
        { soPhieu: `26${1000 + i}${j}0`, ngayTao: new Date(new Date(d) - 3 * 86400000).toISOString(), po: k.po, maHang: k.maHang, mau: x.mau, size: x.size, slDat: dat, slNhan: dat },
      ];
    });
    if (i === 0) rows.push({ soPhieu: `26${1000 + i}99`, ngayTao: `${d}T03:00:00.000Z`, po: k.po, maHang: k.maHang, mau: mauList[0], size: 'XXL', slDat: 40, slNhan: 0 });
    return rows;
  }),
  lenhToSize: ({ xn, to: maTo, d }) => poToMau(xn, maTo, d).flatMap((k) => sizeToMau(k).map((x) => ({
    lenhSX: k.lenhSX, po: k.po, mau: x.mau.split(' ')[0], size: x.size, slLenh: x.kh + (x.size === 'M' ? 12 : 0),
  }))),
};
