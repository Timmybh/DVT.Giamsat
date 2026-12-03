// ============================================================================
// TOÀN BỘ CÂU SQL NẰM Ở ĐÂY.
// Mỗi câu phải trả về đúng các cột alias (AS ...) để giao diện hiển thị.
// db: 'egmf' hoặc 'hipro' - chọn database chạy câu lệnh.
// Viết cho SQL Server bản cũ: không dùng STRING_SPLIT, TRY_CAST, STRING_AGG.
//
// Xí nghiệp / tổ / kế hoạch (theo dự án DH-DVT):
//   Lib_XiNghiep (XNId, TenXiNghiep) -> Lib_PhanXuong (PXId, XNId) -> Lib_CumChuyen (CumId, TenCum = số tổ)
//   OMM_KeHoachThang -> OMM_PO_ChiTiet -> OMM_PO -> OMM_DonHang (MaHang)
// BTP cắt (theo khảo sát eGMF 22/10/2026):
//   Bravo_LenhSanXuat_Master (DocNo = lệnh SX) + _Detail (ProductCode); CUTTING_LenhSanXuat_SoLuongLenh
//   CUTTING_PhieuCapBTP (phiếu cấp: TenPhanXuong = 'XN1', TenCum = số tổ) -> _ChiTiet (IdCapBTP: PO, màu, size, SL)
//   CUTTING_PhieuHoachToan_TemBarCode (tem BTP cắt: Barcode, SoLuong, SoLuongThucXuat)
//   CUTTING_PhieuCapBTP_BarcodeChiTiet (mỗi lần quét tem xuất cho phiếu cấp: TemBarcodeBTP = Barcode của tem)
// Lệnh SX trong các bảng CUTTING lưu dạng 'TUNTT-0634-2026;' (có thể nhiều lệnh, ngăn bằng ';').
// ============================================================================

// Điều kiện khớp 1 lệnh SX trong cột dạng 'A;' hoặc 'A; B;'
const matchLenh = (col) => `';' + REPLACE(${col}, ' ', '') + ';' LIKE '%;' + @lenhSX + ';%'`;
// Tem cắt thuộc XN theo phòng ban ghi trên tem ('XÍ NGHIỆP MAY 2'): tên kết thúc bằng số XN (cho phép '02'). @xnSo = '' là mọi XN
const temXN = `(@xnSo = '' OR LTRIM(RTRIM(t.TenPhongBan)) LIKE N'%[^0-9]' + @xnSo OR LTRIM(RTRIM(t.TenPhongBan)) LIKE N'%[^0-9]0' + @xnSo)`;

// Chủng loại vải chính trong cột danh sách 'Vải chính, Keo' (như store báo cáo may ra; XN2 có thêm 'Vải chính B')
const VAI_CHINH = ['Vải chính', 'Vải chính 1', 'Vải chính A', 'Vải chính G'];
const vaiChinh = (col) => {
  const ds = `',' + REPLACE(ISNULL(${col}, ''), ', ', ',') + ','`;
  return VAI_CHINH.map((v) => `${ds} LIKE N'%,${v},%'`).concat(`(@xnCode = 'XN2' AND ${ds} LIKE N'%,Vải chính B,%')`).join(' OR ');
};

// PO của tổ @to tại ngày @d: kế hoạch chưa hoàn thành (như danh sách "Kế hoạch" của phần mềm / máy POS, không xét ngày
// vì tổ hay may sớm hoặc trễ so với KH; chỉ KH vào chuyền trong 2 tháng trước @d cho nhẹ), cộng kế hoạch đã hoàn thành có khoảng vào chuyền - kết thúc may phủ @d. Bỏ KH đã hủy.
const poChayToSQL = `
        SELECT DISTINCT po.PONo AS po
        FROM dbo.OMM_KeHoachThang k
        JOIN dbo.OMM_PO_ChiTiet pct ON pct.POCTId = k.CTPOId
        JOIN dbo.OMM_PO po ON po.POId = pct.POId
        JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
        JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
        WHERE px.XNId = @xn AND LTRIM(RTRIM(e.TenCum)) = @to AND k.SoLuong > 0
          AND ISNULL(k.TinhTrang, '') NOT IN (N'HuyCoNPL', N'HuyChuaNPL')
          AND k.NgayVaoChuyenKeHoachBatDau >= DATEADD(month, -2, @d)
          AND (ISNULL(k.TinhTrang, '') <> N'HoanThanh'
               OR (k.NgayVaoChuyenKeHoachBatDau < DATEADD(day, 1, @d) AND k.NgayMayKeHoachKetThuc >= @d))`;
// PO của các dòng phiếu cấp BTP theo điều kiện lọc lưới "Chi tiết đặt BTP" (@xnCode, @to, @tuNgay, @denNgay, @lenhSX, @po)
const poPhieuCapLocSQL = `
          SELECT ct.PO
          FROM dbo.CUTTING_PhieuCapBTP pc
          JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.IdCapBTP = pc.IdCapBTP
          WHERE pc.TenPhanXuong = @xnCode
            AND (@to = '' OR LTRIM(RTRIM(pc.TenCum)) = @to)
            AND pc.NgayNhanBTP >= @tuNgay AND pc.NgayNhanBTP < DATEADD(day, 1, @denNgay)
            AND (@lenhSX = '' OR pc.LenhSanXuat LIKE '%' + @lenhSX + '%' OR ct.LenhSanXuat LIKE '%' + @lenhSX + '%')
            AND (@po = '' OR ct.PO LIKE '%' + @po + '%')`;
// PO trong phiếu đặt BTP của tổ tạo trong 30 ngày tới hết @d
const poDatToSQL = `
        SELECT DISTINCT ct.PO AS po
        FROM dbo.CUTTING_PhieuCapBTP pc
        JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.IdCapBTP = pc.IdCapBTP
        WHERE pc.TenPhanXuong = @xnCode AND LTRIM(RTRIM(pc.TenCum)) = @to
          AND pc.NgayTao >= DATEADD(day, -30, @d) AND pc.NgayTao < DATEADD(day, 1, @d)`;

// Lọc kế hoạch (OMM_KeHoachThang k, OMM_PO po) theo 2 khoảng ngày, khoảng nào để trống ('') thì không lọc:
//  - Ngày SX @tuNgay..@denNgay: khoảng may kế hoạch (bắt đầu - kết thúc may) giao với khoảng xem; để trống 1 bên thì bỏ điều kiện bên đó
//  - Ngày lệnh @lenhTu..@lenhDen: PO có lệnh gốc Bravo (đã hoàn thiện, không đình chỉ) ngày lệnh trong khoảng.
// Ngày lệnh: API đọc trước danh sách PO của các lệnh trong khoảng (lenhGocKy + cpbPO, 2 câu nhỏ; lọc thẳng Detail_PO trong câu lớn bị timeout).
// nPO > 0: truyền PO thành tham số @p0.. (dùng được chỉ mục PONo, API chạy theo lô 2000 PO); nPO = 0: @dsPO = ';PO1;PO2;' (câu 1 PO như keHoachSize)
// nPO = 'lenh': PO lấy từ bảng tạm #lenh (câu phải bắt đầu bằng LENH_TAM, tham số @lenhTu / @lenhDen)
const khLoc = (nPO = 0) => `(@tuNgay = '' OR k.NgayMayKeHoachKetThuc >= @tuNgay) AND (@denNgay = '' OR k.NgayMayKeHoachBatDau < DATEADD(day, 1, @denNgay))
          AND ${nPO === 'lenh' ? 'po.PONo IN (SELECT DISTINCT po FROM #lenh)'
    : nPO ? `po.PONo IN (${Array.from({ length: nPO }, (_, i) => `@p${i}`).join(', ')})` : "(@lenhTu = '' OR CHARINDEX(';' + LTRIM(RTRIM(po.PONo)) + ';', @dsPO) > 0)"}`;
// Danh sách tham số @<tien>0, @<tien>1.. cho IN (...) (SQL Server cũ không có STRING_SPLIT); rỗng -> NULL (không khớp dòng nào)
const dsThamSo = (tien, n) => (n ? Array.from({ length: n }, (_, i) => `@${tien}${i}`).join(', ') : 'NULL');
// Dòng SBD nhập "Lấy tất cả SIZE" mà để trống size (vd PO 4558955102FOA409991): SoLuong lưu lệch (chỉ bằng 1 size),
// API tách lại theo size breakdown của PO (OMM_PO_ChiTiet_SizeBreakDown) x TiLe. moCtpo / moTiLe chỉ có ở các dòng này.
const SBD_MO = `CASE WHEN ISNULL(s.TenSize, '') = '' AND s.ThaoTacNhap = N'Lấy tất cả SIZE' THEN k.CTPOId END`;
const SBD_MO_TL = `CASE WHEN ISNULL(s.TenSize, '') = '' AND s.ThaoTacNhap = N'Lấy tất cả SIZE' THEN ISNULL(s.TiLe, 100) END`;
const sbdMoCot = `, ${SBD_MO} AS moCtpo, ${SBD_MO_TL} AS moTiLe`;
const sbdMoNhom = `, ${SBD_MO}, ${SBD_MO_TL}`;

// Lệnh gốc Bravo (đã hoàn thiện, không đình chỉ) có ngày lệnh @lenhTu..@lenhDen + dòng điều chỉnh / thu hồi -> #lenh (PO x lệnh).
// Chạy trong 1 lần gửi bằng bảng tạm (mssql gửi qua sp_executesql nên bảng tạm tự xóa khi câu xong):
// trước đây truyền IdDetail / PO thành hàng nghìn tham số @d0.. / @p0.. theo lô, chạy chậm hơn nhiều so với SSMS.
const LENH_TAM = `
      IF OBJECT_ID('tempdb..#lenh') IS NOT NULL DROP TABLE #lenh;
      WITH goc AS (
        SELECT DISTINCT a.DocNo
        FROM dbo.Bravo_LenhSanXuat_Detail a
        JOIN dbo.Bravo_LenhSanXuat_Master m ON m.Id = a.IdMaster
        WHERE ISNULL(a.TypeCt, 0) = 0 AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
          AND m.DocDate >= @lenhTu AND m.DocDate < DATEADD(day, 1, @lenhDen)
      ), id AS (
        SELECT a.Id AS idDetail
        FROM goc g JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.DocNo = g.DocNo
        WHERE ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
        UNION
        SELECT a.Id
        FROM goc g JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.ProductionOrderAdjNo = g.DocNo
        WHERE a.TypeCt IN (1, 2) AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
      )
      SELECT LTRIM(RTRIM(b.PO)) AS po, a.DocNo AS lenhSX, ISNULL(a.TypeCt, 0) AS typeCt, ISNULL(a.ProductionOrderAdjNo, '') AS lenhGoc,
             a.DocDate AS ngayLenh, LTRIM(RTRIM(ISNULL(a.DeptCode, ''))) AS dept, SUM(ISNULL(b.Quantity, 0)) AS slLenh
      INTO #lenh
      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
      JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
      WHERE b.IdDetail IN (SELECT idDetail FROM id)
      GROUP BY LTRIM(RTRIM(b.PO)), a.DocNo, ISNULL(a.TypeCt, 0), ISNULL(a.ProductionOrderAdjNo, ''), a.DocDate, LTRIM(RTRIM(ISNULL(a.DeptCode, '')));`;


// Nguồn HiPro NSCL có cả bảng lưu trữ tháng cũ (pro_nscl_MM_YYYY, pro_nscl_chi_tiet_loi_MM_YYYY): bangN / bangL = tên các bảng lưu trữ
// cần đọc (API chọn theo khoảng ngày). Chỉ lấy các cột dùng tới để bảng cũ thiếu cột mới vẫn chạy.
const QTY_COT = ['qty', 'reject', 'fix'].flatMap((c) => Array.from({ length: 14 }, (_, i) => `${c}_${i + 1}_h`)).join(', ');
const nsclNguon = (bangN = []) => (bangN.length
  ? `(SELECT id, pro_ke_hoach_san_xuat_id, pro_check_point_id, ${QTY_COT} FROM dbo.pro_nscl${bangN.map((b) => `
        UNION ALL SELECT id, pro_ke_hoach_san_xuat_id, pro_check_point_id, ${QTY_COT} FROM dbo.${b}`).join('')})`
  : 'dbo.pro_nscl');
const loiNguon = (bangL = [], cot = 'id, ma_loi, gio_lam, thoi_gian, pronscl_id, pro_loi_id') => (bangL.length
  ? `(SELECT ${cot} FROM dbo.pro_nscl_chi_tiet_loi${bangL.map((b) => `
        UNION ALL SELECT ${cot} FROM dbo.${b}`).join('')})`
  : 'dbo.pro_nscl_chi_tiet_loi');

module.exports = {
  // PO của tổ (tính 1 lần, API truyền danh sách cho các câu kế hoạch tổ bên dưới): chay = PO kế hoạch (poChayToSQL), dat = PO có phiếu đặt 30 ngày
  poToMay: {
    db: 'egmf',
    text: `
      SELECT po, 1 AS chay FROM (${poChayToSQL}) c
      UNION
      SELECT po, 0 AS chay FROM (${poDatToSQL}) d`,
  },

  // Danh mục xí nghiệp. API tự suy ra mã 'XN1'.. từ số trong tên để lọc bảng CUTTING
  xiNghiep: {
    db: 'egmf',
    text: `
      SELECT CAST(XNId AS varchar(20)) AS ma, TenXiNghiep AS ten
      FROM dbo.Lib_XiNghiep
      ORDER BY XNId`,
  },

  // Tổ eGMF theo CumId: HiPro nối sang qua pro_chuyen.oid_mapping -> DM_Chuyen.IdChuyenOMM (= Lib_CumChuyen.CumId)
  cumChuyen: {
    db: 'egmf',
    text: `
      SELECT e.CumId AS cumId, LTRIM(RTRIM(e.TenCum)) AS maTo, x.TenXiNghiep AS xnTen
      FROM dbo.Lib_CumChuyen e
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      JOIN dbo.Lib_XiNghiep x ON x.XNId = px.XNId`,
  },

  // Danh sách tổ theo xí nghiệp. Tham số: @xn (XNId). ma = số tổ (khớp CUTTING_PhieuCapBTP.TenCum)
  to: {
    db: 'egmf',
    text: `
      SELECT DISTINCT LTRIM(RTRIM(e.TenCum)) AS ma, N'Tổ ' + LTRIM(RTRIM(e.TenCum)) AS ten, LEN(LTRIM(RTRIM(e.TenCum))) AS len
      FROM dbo.Lib_CumChuyen e
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      WHERE px.XNId = @xn AND LTRIM(RTRIM(e.TenCum)) NOT IN ('', '0', '99')
      ORDER BY len, ma`,
  },

  // Kế hoạch phân bổ theo tổ x mã hàng x PO x lệnh SX (Bravo_LenhSanXuat_Detail_PO, slLenh = SL của PO trong lệnh).
  // PO có nhiều lệnh thành nhiều dòng; SL kế hoạch (của tổ x PO) chỉ ghi ở dòng đầu để tổng không bị lặp.
  // Tham số: @xn, @tuNgay, @denNgay
  keHoachPhanBo: ({ nPO = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT x.maTo, x.tenTo, x.maHang, x.po, l.lenhSX, l.ngayLenh, l.slLenh, l.lenhGoc, l.dept, l.typeCt,
             CASE l.typeCt WHEN 2 THEN N'Lệnh thu hồi' WHEN 1 THEN N'Lệnh điều chỉnh' WHEN 0 THEN N'Lệnh gốc' END AS loaiLenh,
             CASE WHEN ROW_NUMBER() OVER (PARTITION BY x.maTo, x.po ORDER BY ISNULL(l.typeCt, 0), l.lenhSX) = 1 THEN x.soLuong END AS soLuong,
             x.ngayVaoChuyen, x.ngayBatDau, x.ngayKetThuc
      FROM (
        SELECT LTRIM(RTRIM(e.TenCum)) AS maTo, LTRIM(RTRIM(e.TenCum)) AS tenTo,
               dh.MaHang AS maHang, po.PONo AS po, SUM(k.SoLuong) AS soLuong,
               MIN(k.NgayVaoChuyenKeHoachBatDau) AS ngayVaoChuyen,
               MIN(k.NgayMayKeHoachBatDau) AS ngayBatDau,
               MAX(k.NgayMayKeHoachKetThuc) AS ngayKetThuc
        FROM dbo.OMM_KeHoachThang k
        JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
        JOIN dbo.OMM_PO po ON po.POId = ct.POId
        JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
        JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
        JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
        WHERE px.XNId = @xn AND k.SoLuong > 0
          AND ${khLoc(nPO)}
        GROUP BY e.TenCum, dh.MaHang, po.PONo
      ) x
      LEFT JOIN (
        -- Mỗi lệnh (DocNo) 1 dòng. Loại lệnh theo Bravo TypeCt: 0 lệnh sản xuất (gốc), 1 điều chỉnh, 2 thu hồi; IsActive = 0 là đình chỉ (bỏ); chỉ lấy lệnh DocStatus = 4 (đã hoàn thiện)
        SELECT b.PO, a.DocNo AS lenhSX, MAX(ISNULL(a.TypeCt, 0)) AS typeCt, MAX(ISNULL(a.ProductionOrderAdjNo, '')) AS lenhGoc,
               MIN(a.DocDate) AS ngayLenh, SUM(ISNULL(b.Quantity, 0)) AS slLenh, MAX(LTRIM(RTRIM(ISNULL(a.DeptCode, '')))) AS dept
        FROM dbo.Bravo_LenhSanXuat_Detail_PO b
        JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
        WHERE ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
        GROUP BY b.PO, a.DocNo
      ) l ON l.PO = x.po
      ORDER BY LEN(x.maTo), x.maTo, x.ngayBatDau, x.po, l.lenhSX`,
  }),

  // Kế hoạch phân bổ đi từ lệnh (src/api.js docKeHoachTheoLenh), 3 câu nhỏ:
  // B1: IdDetail của lệnh gốc Bravo (đã hoàn thiện, không đình chỉ) có ngày lệnh trong khoảng + dòng điều chỉnh / thu hồi của các lệnh đó. Tham số: @lenhTu, @lenhDen
  // PO x lệnh của các lệnh trong khoảng ngày lệnh (1 lần gửi). Tham số: @lenhTu, @lenhDen
  lenhKy: { db: 'egmf', text: `${LENH_TAM}
      SELECT * FROM #lenh;` },
  // Kế hoạch tổ x mã hàng x PO của XN cho các PO có lệnh trong khoảng ngày lệnh (1 lần gửi, như scripts/ke-hoach-theo-lenh.sql).
  // Ngày SX từ / đến để trống bên nào thì không lọc bên đó. Tham số: @xn, @lenhTu, @lenhDen, @tuNgay, @denNgay
  khTheoLenhKy: { db: 'egmf', text: `${LENH_TAM}
      SELECT LTRIM(RTRIM(e.TenCum)) AS maTo, LTRIM(RTRIM(e.TenCum)) AS tenTo, dh.MaHang AS maHang, po.PONo AS po,
             SUM(k.SoLuong) AS soLuong, MIN(k.NgayVaoChuyenKeHoachBatDau) AS ngayVaoChuyen,
             MIN(k.NgayMayKeHoachBatDau) AS ngayBatDau, MAX(k.NgayMayKeHoachKetThuc) AS ngayKetThuc,
             MIN(LTRIM(RTRIM(ISNULL(k.TinhTrang, '')))) AS ttMin, MAX(LTRIM(RTRIM(ISNULL(k.TinhTrang, '')))) AS ttMax
      FROM dbo.OMM_KeHoachThang k
      JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
      JOIN dbo.OMM_PO po ON po.POId = ct.POId
      JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
      JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      WHERE px.XNId = @xn AND k.SoLuong > 0 AND po.PONo IN (SELECT DISTINCT po FROM #lenh)
        AND (@tuNgay = '' OR k.NgayMayKeHoachKetThuc >= @tuNgay)
        AND (@denNgay = '' OR k.NgayMayKeHoachBatDau < DATEADD(day, 1, @denNgay))
      GROUP BY e.TenCum, dh.MaHang, po.PONo;` },
  lenhGocKy: {
    db: 'egmf',
    text: `
      WITH goc AS (
        SELECT DISTINCT a.DocNo
        FROM dbo.Bravo_LenhSanXuat_Detail a
        JOIN dbo.Bravo_LenhSanXuat_Master m ON m.Id = a.IdMaster
        WHERE ISNULL(a.TypeCt, 0) = 0 AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
          AND m.DocDate >= @lenhTu AND m.DocDate < DATEADD(day, 1, @lenhDen)
      )
      SELECT a.Id AS idDetail
      FROM goc g JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.DocNo = g.DocNo
      WHERE ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
      UNION
      SELECT a.Id
      FROM goc g JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.ProductionOrderAdjNo = g.DocNo
      WHERE a.TypeCt IN (1, 2) AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4`,
  },
  // B2: PO x lệnh (SL, loại lệnh, lệnh gốc, ngày lệnh, DeptCode) của các IdDetail @d0..
  lenhPOTheoId: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(b.PO)) AS po, a.DocNo AS lenhSX, ISNULL(a.TypeCt, 0) AS typeCt, ISNULL(a.ProductionOrderAdjNo, '') AS lenhGoc,
             a.DocDate AS ngayLenh, LTRIM(RTRIM(ISNULL(a.DeptCode, ''))) AS dept, SUM(ISNULL(b.Quantity, 0)) AS slLenh
      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
      JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
      WHERE b.IdDetail IN (${dsThamSo('d', n)})
      GROUP BY LTRIM(RTRIM(b.PO)), a.DocNo, ISNULL(a.TypeCt, 0), ISNULL(a.ProductionOrderAdjNo, ''), a.DocDate, LTRIM(RTRIM(ISNULL(a.DeptCode, '')))`,
  }),
  // B3: kế hoạch theo tổ x mã hàng x PO của XN cho các PO @p0.. ; Ngày SX từ / đến, để trống bên nào thì không lọc bên đó.
  // ttMin / ttMax: tình trạng (OMM_KeHoachThang.TinhTrang) của các dòng KH, khác nhau thì API ghi cả hai
  khTheoPO: ({ nPO = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(e.TenCum)) AS maTo, LTRIM(RTRIM(e.TenCum)) AS tenTo, dh.MaHang AS maHang, po.PONo AS po,
             SUM(k.SoLuong) AS soLuong, MIN(k.NgayVaoChuyenKeHoachBatDau) AS ngayVaoChuyen,
             MIN(k.NgayMayKeHoachBatDau) AS ngayBatDau, MAX(k.NgayMayKeHoachKetThuc) AS ngayKetThuc,
             MIN(LTRIM(RTRIM(ISNULL(k.TinhTrang, '')))) AS ttMin, MAX(LTRIM(RTRIM(ISNULL(k.TinhTrang, '')))) AS ttMax
      FROM dbo.OMM_KeHoachThang k
      JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
      JOIN dbo.OMM_PO po ON po.POId = ct.POId
      JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
      JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      WHERE px.XNId = @xn AND k.SoLuong > 0 AND po.PONo IN (${Array.from({ length: nPO }, (_, i) => `@p${i}`).join(', ') || 'NULL'})
        AND (@tuNgay = '' OR k.NgayMayKeHoachKetThuc >= @tuNgay)
        AND (@denNgay = '' OR k.NgayMayKeHoachBatDau < DATEADD(day, 1, @denNgay))
      GROUP BY e.TenCum, dh.MaHang, po.PONo`,
  }),
  // PO đã có lệnh Bravo cho xí nghiệp (DeptCode = @dept, vd 'M2') nhưng chưa có kế hoạch phân bổ (OMM_KeHoachThang SoLuong > 0)
  // ở tổ nào của xí nghiệp. Lệnh gốc (TypeCt 0, DocStatus 4, không đình chỉ) có ngày lệnh từ @tuNgay - 60 ngày đến @denNgay;
  // SL = lệnh gốc + điều chỉnh / thu hồi (bỏ PO đã thu hồi hết). Có ngày lệnh @lenhTu..@lenhDen thì lấy đúng khoảng đó. Tham số: @xn, @dept, @tuNgay, @denNgay, @lenhTu, @lenhDen
  // Đọc theo 3 bước nhỏ (src/chuaPhanBo.js) thay cho 1 câu lớn: câu gộp chạy ~2 phút vì SQL Server quét Detail_PO lặp lại.
  // B1: lệnh gốc của XN trong khoảng ngày + các dòng Detail (gốc, điều chỉnh, thu hồi) -> chỉ đụng Detail + Master (~44 nghìn dòng)
  cpbLenh: {
    db: 'egmf',
    text: `
      WITH goc AS (
        SELECT a.DocNo, MIN(m.DocDate) AS ngayLenh
        FROM dbo.Bravo_LenhSanXuat_Detail a
        JOIN dbo.Bravo_LenhSanXuat_Master m ON m.Id = a.IdMaster
        WHERE ISNULL(a.TypeCt, 0) = 0 AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
          AND LTRIM(RTRIM(ISNULL(a.DeptCode, ''))) = @dept
          AND ((@lenhTu <> '' AND m.DocDate >= @lenhTu AND m.DocDate < DATEADD(day, 1, @lenhDen))
               OR (@lenhTu = '' AND m.DocDate >= DATEADD(day, -60, @tuNgay) AND m.DocDate < DATEADD(day, 1, @denNgay)))
        GROUP BY a.DocNo
      )
      SELECT g.DocNo AS lenhSX, g.ngayLenh, a.Id AS idDetail
      FROM goc g JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.DocNo = g.DocNo
      WHERE ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
      UNION ALL
      SELECT g.DocNo, g.ngayLenh, a.Id
      FROM goc g JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.ProductionOrderAdjNo = g.DocNo
      WHERE a.TypeCt IN (1, 2) AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4`,
  },
  // B2: SL theo dòng Detail x PO (x màu x size) cho danh sách IdDetail @d0..
  cpbPO: ({ n = 0, theoSize = false } = {}) => ({
    db: 'egmf',
    text: `
      SELECT b.IdDetail AS idDetail, LTRIM(RTRIM(b.PO)) AS po, MAX(b.ProductCode) AS maHang, SUM(ISNULL(b.Quantity, 0)) AS sl
             ${theoSize ? ", ISNULL(b.ColorCode, '') AS mau, ISNULL(b.SizeCode, '') AS size" : ''}
      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
      WHERE b.IdDetail IN (${dsThamSo('d', n)})
      GROUP BY b.IdDetail, LTRIM(RTRIM(b.PO))${theoSize ? ", ISNULL(b.ColorCode, ''), ISNULL(b.SizeCode, '')" : ''}`,
  }),
  // B3: các PO trong danh sách @q0.. đã đăng ký trong phần mềm kế hoạch (có OMM_PO); daPB = 1 khi đã có kế hoạch SL > 0 ở tổ thuộc XN.
  // PO không trả về = chưa đăng ký; trả về mà daPB = 0 = chưa phân chuyền.
  cpbDaPhanBo: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(po.PONo)) AS po, MAX(CASE WHEN px.XNId = @xn AND k.SoLuong > 0 THEN 1 ELSE 0 END) AS daPB
      FROM dbo.OMM_PO po
      LEFT JOIN dbo.OMM_PO_ChiTiet pct ON pct.POId = po.POId
      LEFT JOIN dbo.OMM_KeHoachThang k ON k.CTPOId = pct.POCTId
      LEFT JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      LEFT JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      WHERE po.PONo IN (${dsThamSo('q', n)})
      GROUP BY LTRIM(RTRIM(po.PONo))`,
  }),

  // Kế hoạch phân bổ theo size: tổ x mã hàng x PO x màu x size (OMM_KeHoachThang_SBD), cùng điều kiện ngày với keHoachPhanBo.
  // thuTuSize: STT size trên phiếu điều tiết của mã hàng. Lệnh ghép ở API từ lenhTheoSize. Tham số: @xn, @tuNgay, @denNgay
  keHoachTheoSize: ({ nPO = 0 } = {}) => ({
    db: 'egmf',
    text: `${nPO === 'lenh' ? LENH_TAM : ''}
      WITH sbd AS (
        SELECT LTRIM(RTRIM(e.TenCum)) AS maTo, dh.MaHang AS maHang, po.PONo AS po,
               ISNULL(s.TenMau, '') AS mau, ISNULL(s.TenSize, '') AS size, SUM(ISNULL(s.SoLuong, 0)) AS soLuong${sbdMoCot}
        FROM dbo.OMM_KeHoachThang k
        JOIN dbo.OMM_KeHoachThang_SBD s ON s.KHTId = k.KHTId
        JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
        JOIN dbo.OMM_PO po ON po.POId = ct.POId
        JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
        JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
        JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
        WHERE px.XNId = @xn AND k.SoLuong > 0
          AND ${khLoc(nPO)}
        GROUP BY LTRIM(RTRIM(e.TenCum)), dh.MaHang, po.PONo, ISNULL(s.TenMau, ''), ISNULL(s.TenSize, '')${sbdMoNhom}
      ),
      tt AS (
        SELECT p.MaHang, ts.SizeName, ts.SizeCode, MIN(ts.STT) AS stt
        FROM dbo.Cutting_PhieuDieuTietGiacSoDo_ThuTuSize ts
        JOIN dbo.Cutting_PhieuDieuTietGiacSoDo p ON p.Id = ts.PhieuDieuTietId
        WHERE p.MaHang IN (SELECT maHang FROM sbd)
        GROUP BY p.MaHang, ts.SizeName, ts.SizeCode
      )
      SELECT x.*,
             (SELECT MIN(t.stt) FROM tt t WHERE t.MaHang = x.maHang AND (t.SizeName = x.size OR t.SizeCode = REPLACE(x.size, ' ', ''))) AS thuTuSize
      FROM sbd x`,
  }),

  // SL kế hoạch theo lệnh SX x PO x màu x size (Bravo_LenhSanXuat_Detail_PO) cho các PO của keHoachTheoSize.
  // Lệnh điều chỉnh / thu hồi (TypeCt = 1 / 2, ProductionOrderAdjNo = lệnh gốc) cộng vào lệnh gốc; bỏ lệnh IsActive = 0. Tham số như keHoachTheoSize
  lenhTheoSize: ({ nPO = 0 } = {}) => ({
    db: 'egmf',
    text: `${nPO === 'lenh' ? LENH_TAM : ''}
      WITH dsPO AS (
        SELECT DISTINCT po.PONo AS po
        FROM dbo.OMM_KeHoachThang k
        JOIN dbo.OMM_KeHoachThang_SBD s ON s.KHTId = k.KHTId
        JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
        JOIN dbo.OMM_PO po ON po.POId = ct.POId
        JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
        JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
        JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
        WHERE px.XNId = @xn AND k.SoLuong > 0
          AND ${khLoc(nPO)}
      )
      SELECT CASE WHEN a.TypeCt IN (1, 2) AND ISNULL(a.ProductionOrderAdjNo, '') <> '' THEN a.ProductionOrderAdjNo ELSE a.DocNo END AS lenhSX,
             b.PO AS po, MAX(b.ProductCode) AS maHang, ISNULL(b.ColorCode, '') AS mau, ISNULL(b.SizeCode, '') AS size,
             SUM(ISNULL(b.Quantity, 0)) AS slLenh,
             MAX(LTRIM(RTRIM(ISNULL(a.DeptCode, '')))) AS dept,
             MIN(CASE WHEN ISNULL(a.TypeCt, 0) = 0 THEN a.DocDate END) AS ngayLenh
      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
      JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
      WHERE b.PO IN (SELECT po FROM dsPO) AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
      GROUP BY CASE WHEN a.TypeCt IN (1, 2) AND ISNULL(a.ProductionOrderAdjNo, '') <> '' THEN a.ProductionOrderAdjNo ELSE a.DocNo END,
               b.PO, ISNULL(b.ColorCode, ''), ISNULL(b.SizeCode, '')`,
  }),

  // Size breakdown của PO chi tiết (theo POCTId) để tách dòng SBD "Lấy tất cả SIZE" trống size. @c0.. = POCTId
  poSBD: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT POCTId AS ctpo, ISNULL(TenMau, '') AS mau, ISNULL(TenSize, '') AS size, SUM(ISNULL(SoLuong, 0)) AS sl, MIN(SBDChiTietId) AS thuTu
      FROM dbo.OMM_PO_ChiTiet_SizeBreakDown
      WHERE POCTId IN (${dsThamSo('c', n)})
      GROUP BY POCTId, ISNULL(TenMau, ''), ISNULL(TenSize, '')`,
  }),

  // Lệnh thu hồi (TypeCt = 2) chưa hoàn thiện (DocStatus <> 4, chưa trừ vào SL lệnh), bỏ lệnh đình chỉ (IsActive = 0),
  // theo lệnh gốc x PO x màu x size. @p0.. = PO
  thuHoiChoPO: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT ISNULL(a.ProductionOrderAdjNo, '') AS lenhGoc, LTRIM(RTRIM(b.PO)) AS po, a.DocNo AS lenhSX, MAX(ISNULL(a.DocStatus, 0)) AS trangThai,
             ISNULL(b.ColorCode, '') AS mau, ISNULL(b.SizeCode, '') AS size, SUM(ISNULL(b.Quantity, 0)) AS sl
      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
      JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
      WHERE b.PO IN (${dsThamSo('p', n)}) AND a.TypeCt = 2 AND ISNULL(a.IsActive, 1) <> 0 AND ISNULL(a.DocStatus, 0) <> 4
      GROUP BY ISNULL(a.ProductionOrderAdjNo, ''), LTRIM(RTRIM(b.PO)), a.DocNo, ISNULL(b.ColorCode, ''), ISNULL(b.SizeCode, '')`,
  }),
  // Chi tiết màu x size của 1 PO trên lệnh Bravo (lệnh điều chỉnh / thu hồi gom về lệnh gốc). Tham số: @po
  lenhSizePO: {
    db: 'egmf',
    text: `
      SELECT CASE WHEN a.TypeCt IN (1, 2) AND ISNULL(a.ProductionOrderAdjNo, '') <> '' THEN a.ProductionOrderAdjNo ELSE a.DocNo END AS lenhSX,
             ISNULL(b.ColorCode, '') AS mau, ISNULL(b.SizeCode, '') AS size, SUM(ISNULL(b.Quantity, 0)) AS slLenh,
             MAX(LTRIM(RTRIM(ISNULL(a.DeptCode, '')))) AS dept
      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
      JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
      WHERE b.PO = @po AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
      GROUP BY CASE WHEN a.TypeCt IN (1, 2) AND ISNULL(a.ProductionOrderAdjNo, '') <> '' THEN a.ProductionOrderAdjNo ELSE a.DocNo END,
               ISNULL(b.ColorCode, ''), ISNULL(b.SizeCode, '')`,
  },

  // Size breakdown kế hoạch của 1 tổ x mã hàng (OMM_KeHoachThang_SBD theo KHTId), gom theo màu x size.
  // thuTuSize = STT size trên phiếu điều tiết của mã hàng (Cutting_PhieuDieuTietGiacSoDo_ThuTuSize), null nếu chưa có điều tiết.
  // Cùng điều kiện với keHoachPhanBo. Tham số: @xn, @tuNgay, @denNgay, @to, @maHang, @po ('' = mọi PO)
  keHoachSize: {
    db: 'egmf',
    text: `
      SELECT ISNULL(s.TenMau, '') AS mau, ISNULL(s.TenSize, '') AS size, SUM(ISNULL(s.SoLuong, 0)) AS soLuong, MIN(s.SKId) AS thuTu,
             (SELECT MIN(ts.STT) FROM dbo.Cutting_PhieuDieuTietGiacSoDo_ThuTuSize ts
              JOIN dbo.Cutting_PhieuDieuTietGiacSoDo p ON p.Id = ts.PhieuDieuTietId
              WHERE p.MaHang = @maHang
                AND (ts.SizeName = ISNULL(s.TenSize, '') OR ts.SizeCode = REPLACE(ISNULL(s.TenSize, ''), ' ', ''))) AS thuTuSize${sbdMoCot}
      FROM dbo.OMM_KeHoachThang k
      JOIN dbo.OMM_KeHoachThang_SBD s ON s.KHTId = k.KHTId
      JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
      JOIN dbo.OMM_PO po ON po.POId = ct.POId
      JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
      JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      WHERE px.XNId = @xn AND k.SoLuong > 0 AND LTRIM(RTRIM(e.TenCum)) = @to AND dh.MaHang = @maHang AND (@po = '' OR po.PONo = @po)
        AND ${khLoc()}
      GROUP BY ISNULL(s.TenMau, ''), ISNULL(s.TenSize, '')${sbdMoNhom}`,
  },

  // Phiếu cấp BTP của 1 tổ. Tham số: @xnCode ('XN1'), @to (số tổ), @tuNgay, @denNgay (theo ngày nhận BTP)
  // SL kế hoạch phân bổ (OMM_KeHoachThang_SBD) theo tổ x PO x màu x size, cho các PO có trong phiếu cấp khớp điều kiện
  // của chiTietDatBTP. Màu / size ghi khác kiểu với phiếu cấp, API tự chuẩn hóa để ghép. Tham số như chiTietDatBTP + @xn
  khSBDTheoPhieuCap: {
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(e.TenCum)) AS maTo, po.PONo AS po, ISNULL(s.TenMau, '') AS mau, ISNULL(s.TenSize, '') AS size,
             SUM(ISNULL(s.SoLuong, 0)) AS soLuong${sbdMoCot}
      FROM dbo.OMM_KeHoachThang k
      JOIN dbo.OMM_KeHoachThang_SBD s ON s.KHTId = k.KHTId
      JOIN dbo.OMM_PO_ChiTiet pct ON pct.POCTId = k.CTPOId
      JOIN dbo.OMM_PO po ON po.POId = pct.POId
      JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      WHERE px.XNId = @xn AND (@to = '' OR LTRIM(RTRIM(e.TenCum)) = @to)
        AND po.PONo IN (
          SELECT ct.PO
          FROM dbo.CUTTING_PhieuCapBTP pc
          JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.IdCapBTP = pc.IdCapBTP
          WHERE pc.TenPhanXuong = @xnCode
            AND (@to = '' OR LTRIM(RTRIM(pc.TenCum)) = @to)
            AND pc.NgayNhanBTP >= @tuNgay AND pc.NgayNhanBTP < DATEADD(day, 1, @denNgay)
            AND (@lenhSX = '' OR pc.LenhSanXuat LIKE '%' + @lenhSX + '%' OR ct.LenhSanXuat LIKE '%' + @lenhSX + '%')
            AND (@po = '' OR ct.PO LIKE '%' + @po + '%'))
      GROUP BY LTRIM(RTRIM(e.TenCum)), po.PONo, ISNULL(s.TenMau, ''), ISNULL(s.TenSize, '')${sbdMoNhom}`,
  },

  // Tổng SL lệnh (Bravo) theo lệnh x PO x màu x size của các PO có trong lưới chi tiết đặt BTP (cùng điều kiện lọc)
  lenhTheoPhieuCap: {
    db: 'egmf',
    text: `
      SELECT CASE WHEN a.TypeCt IN (1, 2) AND ISNULL(a.ProductionOrderAdjNo, '') <> '' THEN a.ProductionOrderAdjNo ELSE a.DocNo END AS lenhSX,
             b.PO AS po, ISNULL(b.ColorCode, '') AS mau, ISNULL(b.SizeCode, '') AS size, SUM(ISNULL(b.Quantity, 0)) AS slLenh
      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
      JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
      WHERE ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4 AND b.PO IN (${poPhieuCapLocSQL})
      GROUP BY CASE WHEN a.TypeCt IN (1, 2) AND ISNULL(a.ProductionOrderAdjNo, '') <> '' THEN a.ProductionOrderAdjNo ELSE a.DocNo END,
               b.PO, ISNULL(b.ColorCode, ''), ISNULL(b.SizeCode, '')`,
  },
  // SL đặt (SoLuongCanCap) của từng xí nghiệp x tổ, mọi ngày, theo lệnh x PO x màu x size của các PO trong lưới chi tiết đặt BTP
  datTatCaToTheoPhieuCap: {
    db: 'egmf',
    text: `
      SELECT pc.TenPhanXuong AS xnCode, LTRIM(RTRIM(pc.TenCum)) AS maTo,
             ISNULL(NULLIF(ct.LenhSanXuat, ''), pc.LenhSanXuat) AS lenhSX, ct.PO AS po, ISNULL(ct.TenMau, '') AS mau,
             ISNULL(ct.SizeCode, '') AS size, SUM(ISNULL(ct.SoLuongCanCap, 0)) AS slDat
      FROM dbo.CUTTING_PhieuCapBTP pc
      JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.IdCapBTP = pc.IdCapBTP
      WHERE ct.PO IN (${poPhieuCapLocSQL})
      GROUP BY pc.TenPhanXuong, LTRIM(RTRIM(pc.TenCum)), ISNULL(NULLIF(ct.LenhSanXuat, ''), pc.LenhSanXuat), ct.PO, ISNULL(ct.TenMau, ''), ISNULL(ct.SizeCode, '')`,
  },

  // Mã hàng, lao động, SOT: lao động theo ngày x tổ x mã hàng (LCD_Truc_Quan_ChuyenMay_LaoDong),
  // ghép quy trình công nghệ (QTCN_QuyTrinhCongNghe_Master) theo mã hàng, lấy phiên bản mới nhất (mọi TinhOWE); loaiHS = 'SOT' nếu tick SOT, còn lại (SAM / trống) là 'SAM'.
  // SOT = TongThoiGian (giây / sản phẩm). API lọc xí nghiệp theo tên. Tham số: @tuNgay, @denNgay
  sotMaHang: {
    db: 'egmf',
    text: `
      SELECT ld.ngay, ld.xn, ld.line, ld.maHang, ld.tongLD, ld.hienDien, ld.ldTheoMa,
             q.Id AS idQTCN,
             -- thời gian chuẩn (giây / SP): tick SOT lấy TongThoiGian (SOT/s); còn lại lấy cột SAM, ô "SAM/Phút" trên màn hình QTCN -> x 60
             -- (SAM = 0 là chưa nhập -> trống)
             CASE WHEN q.TinhOWE = 'SOT' THEN q.TongThoiGian ELSE NULLIF(q.SAM, 0) * 60 END AS sot, q.TongThoiGian AS tgSOT, q.SAM AS tgSAM, q.SoLaoDong AS ldQTCN, q.MucTieuNangSuat AS mucTieu, q.NhipDoSanXuat AS nhipDo,
             q.ThoiGianLamViec AS thoiGianLamViec, q.TenKhachHang AS khachHang, q.TenChungLoai AS chungLoai, q.PhienBan AS phienBan, q.TrangThai AS trangThai,
             CASE WHEN q.Id IS NULL THEN NULL WHEN q.TinhOWE = 'SOT' THEN 'SOT' ELSE 'SAM' END AS loaiHS
      FROM (
        SELECT CAST(a.Ngay AS date) AS ngay, a.XiNghiep AS xn, ISNULL(a.TenChuyen, CAST(a.ToChuyen AS nvarchar(20))) AS line,
               LTRIM(RTRIM(a.MaHang)) AS maHang, MAX(a.TongSoLaoDong) AS tongLD, MAX(a.SoLaoDongHienDien) AS hienDien,
               MAX(a.SoLaoDongTheoMahang) AS ldTheoMa
        FROM dbo.LCD_Truc_Quan_ChuyenMay_LaoDong a
        WHERE a.Ngay >= @tuNgay AND a.Ngay < DATEADD(day, 1, @denNgay) AND ISNULL(a.MaHang, '') <> ''
        GROUP BY CAST(a.Ngay AS date), a.XiNghiep, ISNULL(a.TenChuyen, CAST(a.ToChuyen AS nvarchar(20))), LTRIM(RTRIM(a.MaHang))
      ) ld
      OUTER APPLY (
        SELECT TOP 1 m.Id, m.TongThoiGian, m.SAM, m.SoLaoDong, m.MucTieuNangSuat, m.NhipDoSanXuat, m.ThoiGianLamViec,
               m.TenKhachHang, m.TenChungLoai, m.PhienBan, m.TrangThai, m.TinhOWE
        FROM dbo.QTCN_QuyTrinhCongNghe_Master m
        WHERE LTRIM(RTRIM(m.MaHang)) = ld.maHang
        ORDER BY m.PhienBan DESC, m.Id DESC
      ) q
      ORDER BY ld.ngay DESC, ld.line, ld.maHang`,
  },

  phieuCapBTP: {
    db: 'egmf',
    text: `
      SELECT pc.SoPhieuCapBTP AS soPhieu, pc.NgayNhanBTP AS ngayNhan, pc.NgayTao AS ngayTao,
             pc.LenhSanXuat AS lenhSX, pc.ProductCode AS maHang, pc.SeasonCode AS mua,
             pc.TrangThai AS trangThai, pc.NguoiTao AS nguoiTao,
             ISNULL(ct.slDat, 0) AS slDat, ISNULL(ct.slXuat, 0) AS slXuat, ISNULL(ct.slNhan, 0) AS slNhan
      FROM dbo.CUTTING_PhieuCapBTP pc
      LEFT JOIN (
        SELECT IdCapBTP, SUM(SoLuong) AS slDat, SUM(SoLuongThucXuat) AS slXuat, SUM(SoLuongThucNhan) AS slNhan
        FROM dbo.CUTTING_PhieuCapBTP_ChiTiet GROUP BY IdCapBTP
      ) ct ON ct.IdCapBTP = pc.IdCapBTP
      WHERE pc.TenPhanXuong = @xnCode AND LTRIM(RTRIM(pc.TenCum)) = @to
        AND pc.NgayNhanBTP >= @tuNgay AND pc.NgayNhanBTP < DATEADD(day, 1, @denNgay)
      ORDER BY pc.NgayNhanBTP DESC, pc.SoPhieuCapBTP DESC`,
  },

  // Đặt / xuất / nhận BTP theo tổ x PO x màu x size (lũy kế mọi phiếu cấp của XN, không lọc ngày) cho tab Kế hoạch theo size.
  // slDat = SoLuongCanCap (SL tổ đặt), slXuat = SoLuongThucXuat (cắt đã xuất), slNhan = SoLuongThucNhan (tổ đã nhận). @xnCode, @p0.. = PO
  datTheoSize: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(pc.TenCum)) AS maTo, LTRIM(RTRIM(ct.PO)) AS po, ISNULL(ct.TenMau, '') AS mau, ISNULL(ct.SizeCode, '') AS size,
             SUM(ISNULL(ct.SoLuongCanCap, 0)) AS slDat, SUM(ISNULL(ct.SoLuongThucXuat, 0)) AS slXuat, SUM(ISNULL(ct.SoLuongThucNhan, 0)) AS slNhan
      FROM dbo.CUTTING_PhieuCapBTP pc
      JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.IdCapBTP = pc.IdCapBTP
      WHERE pc.TenPhanXuong = @xnCode AND ct.PO IN (${dsThamSo('p', n)})
      GROUP BY LTRIM(RTRIM(pc.TenCum)), LTRIM(RTRIM(ct.PO)), ISNULL(ct.TenMau, ''), ISNULL(ct.SizeCode, '')`,
  }),

  // Chi tiết đặt (PO x màu x size) của 1 phiếu cấp. Tham số: @soPhieu
  phieuCapChiTiet: {
    db: 'egmf',
    text: `
      SELECT ct.PO AS po, ct.TenMau AS mau, ct.SizeCode AS size, ct.SoLuong AS slDat,
             ISNULL(ct.SoLuongThucXuat, 0) AS slXuat, ISNULL(ct.SoLuongThucNhan, 0) AS slNhan
      FROM dbo.CUTTING_PhieuCapBTP_ChiTiet ct
      JOIN dbo.CUTTING_PhieuCapBTP pc ON pc.IdCapBTP = ct.IdCapBTP
      WHERE pc.SoPhieuCapBTP = @soPhieu
      ORDER BY ct.PO, ct.TenMau, ct.Id`,
  },

  // Chi tiết đặt BTP theo size, lọc nhiều phiếu. Tham số: @xnCode, @to ('' = tất cả tổ),
  // @tuNgay, @denNgay (ngày nhận BTP), @lenhSX, @po ('' = bỏ qua, có thì tìm gần đúng). Tối đa 3000 dòng.
  // slDat = SoLuongCanCap (SL tổ đặt trên phiếu); ct.SoLuong là SL kế hoạch chép từ SBD (slKHPhieu, dự phòng khi không ghép được SBD)
  chiTietDatBTP: {
    db: 'egmf',
    text: `
      SELECT TOP 3000 LTRIM(RTRIM(pc.TenCum)) AS maTo, pc.SoPhieuCapBTP AS soPhieu, pc.NgayNhanBTP AS ngayNhan,
             ISNULL(NULLIF(ct.LenhSanXuat, ''), pc.LenhSanXuat) AS lenhSX, pc.ProductCode AS maHang,
             ct.PO AS po, ct.TenMau AS mau, ct.SizeCode AS size,
             ISNULL(ct.SoLuongCanCap, 0) AS slDat, ISNULL(ct.SoLuong, 0) AS slKHPhieu,
             ISNULL(ct.SoLuongThucXuat, 0) AS slCap, ISNULL(ct.SoLuongThucNhan, 0) AS slNhan
      FROM dbo.CUTTING_PhieuCapBTP pc
      JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.IdCapBTP = pc.IdCapBTP
      WHERE pc.TenPhanXuong = @xnCode
        AND (@to = '' OR LTRIM(RTRIM(pc.TenCum)) = @to)
        AND pc.NgayNhanBTP >= @tuNgay AND pc.NgayNhanBTP < DATEADD(day, 1, @denNgay)
        AND (@lenhSX = '' OR pc.LenhSanXuat LIKE '%' + @lenhSX + '%' OR ct.LenhSanXuat LIKE '%' + @lenhSX + '%')
        AND (@po = '' OR ct.PO LIKE '%' + @po + '%')
      ORDER BY LEN(LTRIM(RTRIM(pc.TenCum))), LTRIM(RTRIM(pc.TenCum)), pc.NgayNhanBTP DESC, pc.SoPhieuCapBTP, ct.PO, ct.TenMau, ct.Id`,
  },

  // Tem BTP khâu cắt đã quét xuất cho 1 phiếu cấp. Tham số: @soPhieu
  phieuXuatTheoPhieuCap: {
    db: 'egmf',
    text: `
      SELECT bc.TemBarcodeBTP AS barcode, bc.ThoiGianQuetXuat AS thoiGianXuat, bc.NguoiQuetXuat AS nguoiXuat,
             bc.PO AS po, bc.Mau AS mau, bc.Size AS size, bc.ChungLoai AS chungLoai,
             bc.SoLuongDaXuat AS soLuong, bc.ThoiGianQuetNhan AS thoiGianNhan, bc.NguoiQuetNhan AS nguoiNhan,
             bc.TraBTP AS traBTP,
             -- màu SP = MauSP trên tem + CUTTING_PhieuHoachToan_Mau (màu vải -> màu SP, lọc theo màu vải của tem ở JS); màu vải: CUTTING_TemBarcode_Mau (tem nhiều màu vải ghi "a;b"), không có thì MauVai trên tem (tem gia công ...-IN lấy tem BTP gốc)
             COALESCE(NULLIF(t1.MauSP, ''), NULLIF(t2.MauSP, '')) AS mauSP, ISNULL(t1.mapMau, t2.mapMau) AS mapMau, COALESCE(NULLIF(mb.dsMau, ''), NULLIF(t1.MauVai, ''), NULLIF(t2.MauVai, '')) AS mauVai
      FROM dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc
      OUTER APPLY (SELECT TOP 1 t.MauSP, t.MauVai, STUFF((SELECT DISTINCT N'; ' + LTRIM(RTRIM(m.MauVai)) + N'=' + LTRIM(RTRIM(m.MauSanPham)) FROM dbo.CUTTING_PhieuHoachToan_Mau m
                 WHERE m.PhieuHoachToanId = t.PhieuHoachToanId AND ISNULL(m.MauVai, '') <> '' AND ISNULL(m.MauSanPham, '') <> '' FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '') AS mapMau
                   FROM dbo.CUTTING_PhieuHoachToan_TemBarCode t WHERE t.Barcode = bc.TemBarcodeBTP) t1
      OUTER APPLY (SELECT TOP 1 t.MauSP, t.MauVai, STUFF((SELECT DISTINCT N'; ' + LTRIM(RTRIM(m.MauVai)) + N'=' + LTRIM(RTRIM(m.MauSanPham)) FROM dbo.CUTTING_PhieuHoachToan_Mau m
                 WHERE m.PhieuHoachToanId = t.PhieuHoachToanId AND ISNULL(m.MauVai, '') <> '' AND ISNULL(m.MauSanPham, '') <> '' FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '') AS mapMau
                   FROM dbo.CUTTING_PhieuGiaCongXuatKho_DaQuet g
                   JOIN dbo.CUTTING_PhieuHoachToan_TemBarCode t ON t.Barcode = g.TemBarCodeBTP
                   WHERE t1.MauSP IS NULL AND g.TemBarCodeMoi = bc.TemBarcodeBTP) t2
      OUTER APPLY (SELECT STUFF((SELECT DISTINCT N'; ' + m.MauVai FROM dbo.CUTTING_TemBarcode_Mau m
                   WHERE m.Barcode = bc.TemBarcodeBTP AND ISNULL(m.MauVai, '') <> '' FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '') AS dsMau) mb
      WHERE bc.SoPhieuCapBTP = @soPhieu
      ORDER BY bc.ThoiGianQuetXuat, bc.IdPhieuXuatKhoBTP`,
  },

  // Tìm lệnh sản xuất (lệnh gốc, không lấy phiếu điều chỉnh TypeCt = 1). Tham số: @q
  lenhSX: {
    db: 'egmf',
    text: `
      SELECT TOP 50 m.DocNo AS lenhSX, d.ProductCode AS maHang, d.SeasonCode AS mua,
             m.CustomerCode AS khachHang, m.DocDate AS ngay, sl.SoLuongLenh AS soLuong
      FROM dbo.Bravo_LenhSanXuat_Master m
      OUTER APPLY (SELECT TOP 1 ProductCode, SeasonCode FROM dbo.Bravo_LenhSanXuat_Detail WHERE IdMaster = m.Id) d
      OUTER APPLY (SELECT TOP 1 SoLuongLenh FROM dbo.CUTTING_LenhSanXuat_SoLuongLenh
                   WHERE LenhSanXuat = m.DocNo + ';' OR LenhSanXuat = m.DocNo) sl
      WHERE m.IsActive = 1 AND ISNULL(m.TypeCt, 0) = 0 AND m.DocStatus = 4
        AND (@q = '' OR m.DocNo LIKE '%' + @q + '%' OR d.ProductCode LIKE '%' + @q + '%')
      ORDER BY m.DocDate DESC, m.Id DESC`,
  },

  // Nhập - xuất - tồn BTP cắt chi tiết từng tem: mỗi dòng = 1 tem x 1 lần quét xuất cho phiếu cấp (tem chưa xuất: 1 dòng trống phần xuất).
  // SL cắt / tồn chỉ ghi ở dòng đầu của tem để cộng không bị trùng. Lọc theo ngày tạo tem; @lenhSX = '' là mọi lệnh.
  // Gồm cả tem tổng hợp phối bộ (BTH.., CUTTING_PhieuHoachToan_TemBarcode_TongHop, gom tem nhiều bàn may): loaiTem = 'Tổng hợp',
  // không ghi SL cắt / tồn (SL đã nằm trong các tem cắt BTP), chỉ ghi các lần quét xuất.
  // Tham số: @lenhSX, @tuNgay, @denNgay, @xnSo ('' = mọi XN)
  // Tra 1 tem quét được (trang tổ trưởng may): mã là tem BTP cắt (TemBarCode), tem tổng hợp phối bộ (TongHop),
  // hoặc tem cấp BTP mới (BarcodeCapBTPMoi trên phiếu cấp, gồm nhiều tem BTP). Mỗi dòng = tem x 1 lượt quét xuất (chưa xuất: cột xuất trống).
  // Tham số: @ma
  temTra: {
    db: 'egmf',
    text: `
      DECLARE @ds TABLE (bc nvarchar(100) PRIMARY KEY);
      INSERT @ds VALUES (@ma);
      INSERT @ds SELECT DISTINCT bc.TemBarcodeBTP FROM dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc
        WHERE bc.BarcodeCapBTPMoi = @ma AND bc.TemBarcodeBTP IS NOT NULL AND bc.TemBarcodeBTP <> @ma;
      -- tem gia công (TemBarCodeMoi, vd BTP2611034610-IN) -> tem BTP gốc
      INSERT @ds SELECT DISTINCT g.TemBarCodeBTP FROM dbo.CUTTING_PhieuGiaCongXuatKho_DaQuet g
        WHERE g.TemBarCodeMoi IN (SELECT bc FROM @ds) AND g.TemBarCodeBTP IS NOT NULL AND g.TemBarCodeBTP NOT IN (SELECT bc FROM @ds);
      SELECT * FROM (
      SELECT N'Tem BTP cắt' AS loaiTem, t.Barcode AS barcode, t.NgayTao AS ngayTao,
             REPLACE(ISNULL(t.LenhSanXuat, ''), ';', '') AS lenhSX, REPLACE(ISNULL(t.MaHang, ''), ';', '') AS maHang, t.Mua AS mua,
             t.LoaiNguyenLieu AS loaiNL, t.TenChiTiet AS chiTiet, t.MauSP AS mau, t.MauVai AS mauVai, t.TenSize AS size,
             tc.BanCat AS banCat, CAST(t.BanMay AS nvarchar(200)) AS banMay, ht.SoPhieu AS phieuHoachToan, t.ViTriBTP AS viTri,
             t.TenPhongBan AS phongBan, t.SoLuong AS slTem, t.SoLuongThucXuat AS slThucXuat,
             bc.SoPhieuCapBTP AS soPhieuCap, bc.TemBarcodeBTP AS temBTPXuat, bc.BarcodeCapBTPMoi AS temXuat, REPLACE(ISNULL(bc.LenhSanXuat, ''), ';', '') AS lenhXuat,
             bc.PO AS po, bc.Size AS sizeDat, pc.TenPhanXuong AS xn, LTRIM(RTRIM(pc.TenCum)) AS maTo,
             bc.SoLuongDaXuat AS slXuat, bc.ThoiGianQuetXuat AS thoiGianXuat, bc.NguoiQuetXuat AS nguoiXuat,
             bc.SoLuongDaNhan AS slNhan, bc.ThoiGianQuetNhan AS thoiGianNhan,
             STUFF((SELECT DISTINCT N'; ' + m.MauVai FROM dbo.CUTTING_TemBarcode_Mau m WHERE m.Barcode = t.Barcode AND ISNULL(m.MauVai, '') <> '' FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '') AS dsMau,
             -- bảng nối màu vải -> màu SP của phiếu hoạch toán ("vải=SP; ..."), JS lọc theo màu vải của tem
             STUFF((SELECT DISTINCT N'; ' + LTRIM(RTRIM(m.MauVai)) + N'=' + LTRIM(RTRIM(m.MauSanPham)) FROM dbo.CUTTING_PhieuHoachToan_Mau m
                 WHERE m.PhieuHoachToanId = t.PhieuHoachToanId AND ISNULL(m.MauVai, '') <> '' AND ISNULL(m.MauSanPham, '') <> '' FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '') AS mapMau
      FROM dbo.CUTTING_PhieuHoachToan_TemBarCode t
      LEFT JOIN dbo.CUTTING_PhieuHoachToan ht ON ht.PhieuHoachToanId = t.PhieuHoachToanId
      OUTER APPLY (SELECT TOP 1 c.BanCat FROM dbo.CUTTING_PhieuHoachToan_TemBarcode_ChiTiet c WHERE c.IdTem = t.Id) tc
      LEFT JOIN dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc ON (bc.TemBarcodeBTP = t.Barcode
        OR bc.TemBarcodeBTP IN (SELECT g.TemBarCodeMoi FROM dbo.CUTTING_PhieuGiaCongXuatKho_DaQuet g WHERE g.TemBarCodeBTP = t.Barcode))
      LEFT JOIN dbo.CUTTING_PhieuCapBTP pc ON pc.SoPhieuCapBTP = bc.SoPhieuCapBTP
      WHERE t.Barcode IN (SELECT bc FROM @ds)
      UNION ALL
      SELECT N'Tem tổng hợp (phối bộ)', t.Barcode, t.NgayTao,
             REPLACE(ISNULL(t.LenhSanXuat, ''), ';', ''), REPLACE(ISNULL(t.MaHang, ''), ';', ''), t.Mua,
             t.LoaiNguyenLieu, t.TenChiTiet, NULL, mv.MauVai, t.TenSize,
             NULL, CAST(t.BanMay AS nvarchar(200)), ht.SoPhieu, t.ViTriBTP,
             t.TenPhongBan, t.SoLuong, t.SoLuongThucXuat,
             bc.SoPhieuCapBTP, bc.TemBarcodeBTP, bc.BarcodeCapBTPMoi, REPLACE(ISNULL(bc.LenhSanXuat, ''), ';', ''),
             bc.PO, bc.Size, pc.TenPhanXuong, LTRIM(RTRIM(pc.TenCum)),
             bc.SoLuongDaXuat, bc.ThoiGianQuetXuat, bc.NguoiQuetXuat,
             bc.SoLuongDaNhan, bc.ThoiGianQuetNhan,
             STUFF((SELECT DISTINCT N'; ' + m.MauVai FROM dbo.CUTTING_TemBarcode_Mau m WHERE m.Barcode = t.Barcode AND ISNULL(m.MauVai, '') <> '' FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, ''),
             STUFF((SELECT DISTINCT N'; ' + LTRIM(RTRIM(m.MauVai)) + N'=' + LTRIM(RTRIM(m.MauSanPham)) FROM dbo.CUTTING_PhieuHoachToan_Mau m
                 WHERE m.PhieuHoachToanId = t.PhieuHoachToanId AND ISNULL(m.MauVai, '') <> '' AND ISNULL(m.MauSanPham, '') <> '' FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '')
      FROM dbo.CUTTING_PhieuHoachToan_TemBarcode_TongHop t
      LEFT JOIN dbo.CUTTING_PhieuHoachToan ht ON ht.PhieuHoachToanId = t.PhieuHoachToanId
      OUTER APPLY (SELECT TOP 1 m.MauVai FROM dbo.CUTTING_TemBarcode_Mau m WHERE m.Barcode = t.Barcode) mv
      LEFT JOIN dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc ON (bc.TemBarcodeBTP = t.Barcode
        OR bc.TemBarcodeBTP IN (SELECT g.TemBarCodeMoi FROM dbo.CUTTING_PhieuGiaCongXuatKho_DaQuet g WHERE g.TemBarCodeBTP = t.Barcode))
      LEFT JOIN dbo.CUTTING_PhieuCapBTP pc ON pc.SoPhieuCapBTP = bc.SoPhieuCapBTP
      WHERE t.Barcode IN (SELECT bc FROM @ds)
      ) x
      ORDER BY x.barcode, x.thoiGianXuat`,
  },

  // Lượt xuất gia công (CUTTING_PhieuGiaCongXuatKho_DaQuet: tem BTP gốc -> tem gia công TemBarCodeMoi, vd ...-IN) của mã quét:
  // mã là tem BTP gốc, tem gia công, hoặc tem cấp mới (lấy các tem BTP trong đó). Tham số: @ma
  // Kế hoạch phân bổ (mọi XN) theo XN x tổ x PO x màu x size (SBD) của các PO trên lượt xuất tem; kế hoạch chưa nhập SBD thì màu / size trống
  // (khớp mọi màu / size). Bỏ kế hoạch huỷ. Tham số: @p0..
  khXuatTem: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT xn.TenXiNghiep AS xnTen, LTRIM(RTRIM(e.TenCum)) AS maTo, LTRIM(RTRIM(po.PONo)) AS po, LTRIM(RTRIM(dh.MaHang)) AS maHang,
             ISNULL(s.TenMau, '') AS mau, ISNULL(s.TenSize, '') AS size, SUM(ISNULL(s.SoLuong, k.SoLuong)) AS soLuong${sbdMoCot}
      FROM dbo.OMM_KeHoachThang k
      LEFT JOIN dbo.OMM_KeHoachThang_SBD s ON s.KHTId = k.KHTId
      JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
      JOIN dbo.OMM_PO po ON po.POId = ct.POId
      JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
      JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      JOIN dbo.Lib_XiNghiep xn ON xn.XNId = px.XNId
      WHERE po.PONo IN (${dsThamSo('p', n)}) AND k.SoLuong > 0 AND ISNULL(k.TinhTrang, '') NOT LIKE 'Huy%'
      GROUP BY xn.TenXiNghiep, LTRIM(RTRIM(e.TenCum)), LTRIM(RTRIM(po.PONo)), LTRIM(RTRIM(dh.MaHang)), ISNULL(s.TenMau, ''), ISNULL(s.TenSize, '')${sbdMoNhom}`,
  }),

  // Mùa (SeasonCode Bravo) theo lệnh SX. Tham số: @l0..
  muaTheoLenh: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT a.DocNo AS lenhSX, MAX(LTRIM(RTRIM(ISNULL(a.SeasonCode, '')))) AS mua
      FROM dbo.Bravo_LenhSanXuat_Detail a
      WHERE a.DocNo IN (${dsThamSo('l', n)})
      GROUP BY a.DocNo`,
  }),

  // Tem LOT (tem tách cây, vd BTP2610087246-4 = cây 4 của tem BTP2610087246): CUTTING_TemBarcode_TachCay.Code. Tham số: @goc (tem cha), @ma
  temLot: {
    db: 'egmf',
    text: `
      SELECT TOP 20 c.Code AS code, c.Barcode AS barcode, REPLACE(ISNULL(c.LenhSanXuat, ''), ';', '') AS lenhSX, REPLACE(ISNULL(c.MaHang, ''), ';', '') AS maHang,
             REPLACE(ISNULL(c.Mua, ''), ';', '') AS mua, c.BanMay AS banMay, c.TenSize AS size, c.STT AS cay, c.MaCay AS maCay, c.SoLopTrai AS soLop, c.Lot AS lot,
             c.LoaiNguyenLieu AS loaiNL, c.TenChiTiet AS chiTiet, c.Part AS part, c.PO AS po, c.SoLuong AS soLuong, c.NguoiCat AS nguoiCat, c.NguoiTrai AS nguoiTrai,
             c.NgayTao AS ngayTao, c.TenPhongBan AS phongBan
      FROM dbo.CUTTING_TemBarcode_TachCay c
      WHERE c.Barcode = @goc AND c.Code = @ma`,
  },

  // Kế hoạch phân bổ (tổ x PO) của các lệnh SX trên tem: lệnh -> PO (Bravo, đã hoàn thiện, không đình chỉ) -> OMM_KeHoachThang mọi XN.
  // PO chưa phân bổ vẫn ra 1 dòng (maTo trống). Tham số: @l0..
  khTheoLenhTem: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT l.lenhSX, l.po, l.slLenh, LTRIM(RTRIM(e.TenCum)) AS maTo, xn.TenXiNghiep AS xn, MAX(dh.MaHang) AS maHang,
             SUM(k.SoLuong) AS slKH, MIN(k.NgayMayKeHoachBatDau) AS ngayBatDau, MAX(k.NgayMayKeHoachKetThuc) AS ngayKetThuc,
             MAX(LTRIM(RTRIM(ISNULL(k.TinhTrang, '')))) AS tinhTrang
      FROM (
        SELECT a.DocNo AS lenhSX, LTRIM(RTRIM(b.PO)) AS po, SUM(ISNULL(b.Quantity, 0)) AS slLenh
        FROM dbo.Bravo_LenhSanXuat_Detail_PO b
        JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
        WHERE a.DocNo IN (${dsThamSo('l', n)}) AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
        GROUP BY a.DocNo, LTRIM(RTRIM(b.PO))
      ) l
      LEFT JOIN dbo.OMM_PO po ON po.PONo = l.po
      LEFT JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
      LEFT JOIN dbo.OMM_PO_ChiTiet ct ON ct.POId = po.POId
      LEFT JOIN dbo.OMM_KeHoachThang k ON k.CTPOId = ct.POCTId AND k.SoLuong > 0 AND ISNULL(k.TinhTrang, '') NOT LIKE 'Huy%'
      LEFT JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      LEFT JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      LEFT JOIN dbo.Lib_XiNghiep xn ON xn.XNId = px.XNId
      GROUP BY l.lenhSX, l.po, l.slLenh, LTRIM(RTRIM(e.TenCum)), xn.TenXiNghiep
      ORDER BY l.lenhSX, l.po, xn.TenXiNghiep, LEN(LTRIM(RTRIM(e.TenCum))), LTRIM(RTRIM(e.TenCum))`,
  }),

  temGiaCong: {
    db: 'egmf',
    text: `
      DECLARE @ds TABLE (bc nvarchar(100) PRIMARY KEY);
      INSERT @ds VALUES (@ma);
      INSERT @ds SELECT DISTINCT bc.TemBarcodeBTP FROM dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc
        WHERE bc.BarcodeCapBTPMoi = @ma AND bc.TemBarcodeBTP IS NOT NULL AND bc.TemBarcodeBTP <> @ma;
      SELECT g.TemBarCodeBTP AS temBTP, g.TemBarCodeMoi AS temGC, g.LoaiGiaCong AS loaiGC, g.MaGiaCong AS maGC,
             g.SLXuat AS slXuat, g.ThoiGianQuetXuat AS thoiGianXuat, g.NguoiQuetXuat AS nguoiXuat,
             g.SLNhan AS slNhan, g.ThoiGianXacNhan AS thoiGianNhan, g.NguoiXacNhan AS nguoiNhan, g.LanQuet AS lanQuet, g.GhiChu AS ghiChu,
             p.MaPhieu AS maPhieu, p.DonVi AS donVi, p.PhanHeGiaCong AS phanHe, p.TrangThai AS trangThai
      FROM dbo.CUTTING_PhieuGiaCongXuatKho_DaQuet g
      LEFT JOIN dbo.CUTTING_PhieuGiaCongXuatKho p ON p.PhieuGiaCongXuatKhoId = g.IdPhieuGiaCong
      WHERE g.TemBarCodeBTP IN (SELECT bc FROM @ds) OR g.TemBarCodeMoi IN (SELECT bc FROM @ds)
         OR g.TemBarCodeBTP IN (SELECT x.TemBarCodeBTP FROM dbo.CUTTING_PhieuGiaCongXuatKho_DaQuet x WHERE x.TemBarCodeMoi IN (SELECT bc FROM @ds))
      ORDER BY g.TemBarCodeBTP, g.ThoiGianQuetXuat`,
  },

  btpCatNXT: {
    db: 'egmf',
    text: `
      SELECT TOP 30000 * FROM (
      SELECT N'Tem cắt' AS loaiTem, t.Barcode AS barcode, t.NgayTao AS ngayTao,
             REPLACE(ISNULL(t.LenhSanXuat, ''), ';', '') AS lenhSX, REPLACE(ISNULL(t.MaHang, ''), ';', '') AS maHang, t.Mua AS mua,
             t.LoaiNguyenLieu AS loaiNL, t.TenChiTiet AS chiTiet, t.MauSP AS mau, t.MauVai AS mauVai, t.TenSize AS size,
             tc.BanCat AS banCat, CAST(t.BanMay AS nvarchar(200)) AS banMay, CAST(t.IdBanMay AS nvarchar(200)) AS idBanMay, ht.SoPhieu AS phieuHoachToan, t.ViTriBTP AS viTri,
             CASE WHEN ROW_NUMBER() OVER (PARTITION BY t.Id ORDER BY bc.ThoiGianQuetXuat) = 1 THEN ISNULL(t.SoLuong, 0) END AS slCat,
             CASE WHEN ROW_NUMBER() OVER (PARTITION BY t.Id ORDER BY bc.ThoiGianQuetXuat) = 1
                  THEN ISNULL(t.SoLuong, 0) - ISNULL(t.SoLuongThucXuat, 0) END AS slTon,
             bc.SoPhieuCapBTP AS soPhieuCap, bc.BarcodeCapBTPMoi AS temXuat, REPLACE(ISNULL(bc.LenhSanXuat, ''), ';', '') AS lenhXuat,
             bc.PO AS po, bc.Size AS sizeDat, pc.TenPhanXuong AS xn, LTRIM(RTRIM(pc.TenCum)) AS maTo, pc.NgayNhanBTP AS ngayNhan,
             bc.SoLuongDaXuat AS slXuat, bc.ThoiGianQuetXuat AS thoiGianXuat, bc.NguoiQuetXuat AS nguoiXuat,
             bc.SoLuongDaNhan AS slNhan, bc.ThoiGianQuetNhan AS thoiGianNhan
      FROM dbo.CUTTING_PhieuHoachToan_TemBarCode t
      LEFT JOIN dbo.CUTTING_PhieuHoachToan ht ON ht.PhieuHoachToanId = t.PhieuHoachToanId
      OUTER APPLY (SELECT TOP 1 c.BanCat FROM dbo.CUTTING_PhieuHoachToan_TemBarcode_ChiTiet c WHERE c.IdTem = t.Id) tc
      LEFT JOIN dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc ON bc.TemBarcodeBTP = t.Barcode
      LEFT JOIN dbo.CUTTING_PhieuCapBTP pc ON pc.SoPhieuCapBTP = bc.SoPhieuCapBTP
      WHERE t.NgayTao >= @tuNgay AND t.NgayTao < DATEADD(day, 1, @denNgay)
        AND (@lenhSX = '' OR ${matchLenh('t.LenhSanXuat')}) AND ${temXN}
      UNION ALL
      SELECT N'Tổng hợp', t.Barcode, t.NgayTao,
             REPLACE(ISNULL(t.LenhSanXuat, ''), ';', ''), REPLACE(ISNULL(t.MaHang, ''), ';', ''), t.Mua,
             t.LoaiNguyenLieu, t.TenChiTiet, NULL, mv.MauVai, t.TenSize,
             NULL, CAST(t.BanMay AS nvarchar(200)), CAST(t.IdBanMay AS nvarchar(200)), ht.SoPhieu, t.ViTriBTP,
             NULL, NULL,
             bc.SoPhieuCapBTP, bc.BarcodeCapBTPMoi, REPLACE(ISNULL(bc.LenhSanXuat, ''), ';', ''),
             bc.PO, bc.Size, pc.TenPhanXuong, LTRIM(RTRIM(pc.TenCum)), pc.NgayNhanBTP,
             bc.SoLuongDaXuat, bc.ThoiGianQuetXuat, bc.NguoiQuetXuat,
             bc.SoLuongDaNhan, bc.ThoiGianQuetNhan
      FROM dbo.CUTTING_PhieuHoachToan_TemBarcode_TongHop t
      LEFT JOIN dbo.CUTTING_PhieuHoachToan ht ON ht.PhieuHoachToanId = t.PhieuHoachToanId
      OUTER APPLY (SELECT TOP 1 m.MauVai FROM dbo.CUTTING_TemBarcode_Mau m WHERE m.Barcode = t.Barcode) mv
      LEFT JOIN dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc ON bc.TemBarcodeBTP = t.Barcode
      LEFT JOIN dbo.CUTTING_PhieuCapBTP pc ON pc.SoPhieuCapBTP = bc.SoPhieuCapBTP
      WHERE t.NgayTao >= @tuNgay AND t.NgayTao < DATEADD(day, 1, @denNgay)
        AND (@lenhSX = '' OR ${matchLenh('t.LenhSanXuat')}) AND ${temXN}
      ) x
      ORDER BY x.ngayTao, x.barcode, x.thoiGianXuat`,
  },

  // NXT BTP cắt theo lệnh (bỏ trống lệnh), đọc 3 bước ở src/btpLenh.js:
  // B1: lệnh gốc Bravo (TypeCt 0, DocStatus 4, không đình chỉ) có ngày lệnh trong khoảng xem, của XN (@dept 'M1'.., '' = mọi XN); hoặc đúng 1 lệnh @lenhSX (không xét ngày / XN),
  // kèm IdDetail của lệnh gốc + điều chỉnh / thu hồi (B2 dùng cpbPO để cộng SL lệnh). Tham số: @lenhSX, @dept, @tuNgay, @denNgay
  btpLenhKy: {
    db: 'egmf',
    text: `
      WITH goc AS (
        SELECT a.DocNo, MIN(m.DocDate) AS ngayLenh
        FROM dbo.Bravo_LenhSanXuat_Detail a
        JOIN dbo.Bravo_LenhSanXuat_Master m ON m.Id = a.IdMaster
        WHERE ISNULL(a.TypeCt, 0) = 0 AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
          AND ((@lenhSX <> '' AND a.DocNo = @lenhSX)
               OR (@lenhSX = '' AND (@dept = '' OR LTRIM(RTRIM(ISNULL(a.DeptCode, ''))) = @dept)
                   AND m.DocDate >= @tuNgay AND m.DocDate < DATEADD(day, 1, @denNgay)))
        GROUP BY a.DocNo
      )
      SELECT g.DocNo AS lenhSX, g.ngayLenh, a.Id AS idDetail
      FROM goc g JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.DocNo = g.DocNo
      WHERE ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
      UNION ALL
      SELECT g.DocNo, g.ngayLenh, a.Id
      FROM goc g JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.ProductionOrderAdjNo = g.DocNo
      WHERE a.TypeCt IN (1, 2) AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4`,
  },
  // B3: tem cắt của các lệnh (mọi ngày tạo tem) theo lệnh x loại NL: chỉ tem thân chính (TenChiTiet trống) của loại NL vải chính
  // ('chính' hoặc 'VC'). Lệnh có nhiều loại vải chính (Vải chính 1, Vải chính 2) thì mỗi loại đều đủ SL lệnh, API lấy loại nhỏ nhất (đồng bộ).
  // @l0.. = lệnh dạng 'X;' và 'X' (cột LenhSanXuat lưu 'X;')
  btpCatTheoLenh: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(REPLACE(t.LenhSanXuat, ';', ''))) AS lenhSX, ISNULL(t.LoaiNguyenLieu, '') AS loaiNL,
             COUNT(*) AS soTem, SUM(ISNULL(t.SoLuong, 0)) AS slBTP
      FROM dbo.CUTTING_PhieuHoachToan_TemBarCode t
      WHERE t.LenhSanXuat IN (${dsThamSo('l', n)})
        AND (t.LoaiNguyenLieu LIKE N'%chính%' OR t.LoaiNguyenLieu LIKE N'%VC%') AND ISNULL(t.TenChiTiet, '') = ''
      GROUP BY LTRIM(RTRIM(REPLACE(t.LenhSanXuat, ';', ''))), ISNULL(t.LoaiNguyenLieu, '')`,
  }),
  // SL may mẫu theo lệnh: DuTruHaoHut (số cái) của phiếu điều tiết giác sơ đồ. Một lệnh điều tiết nhiều lần, mỗi lần 1 phiếu có số
  // mẫu riêng (vd lần 1: 1 mẫu, lần 2: 2 mẫu) nên cộng các phiếu theo loại NL (ChungLoai); các loại NL cùng cắt một bộ mẫu nên
  // lấy loại lớn nhất. BTP vào chuyền nhỏ hơn BTP cắt / xuất đúng số này, SL bấm HiPro nhỏ hơn BTP nhận vào chuyền đúng số này. @l0.. như B3
  mayMauTheoLenh: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT lenhSX, MAX(sl) AS slMayMau
      FROM (
        SELECT LTRIM(RTRIM(REPLACE(d.LenhSanXuat, ';', ''))) AS lenhSX, ISNULL(d.ChungLoai, '') AS loaiNL, SUM(ISNULL(d.DuTruHaoHut, 0)) AS sl
        FROM dbo.Cutting_PhieuDieuTietGiacSoDo d
        WHERE d.LenhSanXuat IN (${dsThamSo('l', n)})
        GROUP BY LTRIM(RTRIM(REPLACE(d.LenhSanXuat, ';', ''))), ISNULL(d.ChungLoai, '')
      ) x
      GROUP BY lenhSX`,
  }),
  // B4: quét xuất / nhận của các lệnh theo lệnh x loại NL. Kho quét bằng tem cắt (BTP.., CUTTING_PhieuHoachToan_TemBarCode)
  // hoặc tem tổng hợp phối bộ (BTH.., CUTTING_PhieuHoachToan_TemBarcode_TongHop, gom nhiều bàn may); chỉ tem thân chính vải chính.
  // Xuất = SoLuongDaXuat, vào chuyền = SoLuongDaNhan. @l0.. như B3
  btpXuatTheoLenh: ({ n = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(REPLACE(bc.LenhSanXuat, ';', ''))) AS lenhSX, ISNULL(t.LoaiNguyenLieu, h.LoaiNguyenLieu) AS loaiNL,
             SUM(ISNULL(bc.SoLuongDaXuat, 0)) AS slXuat, SUM(ISNULL(bc.SoLuongDaNhan, 0)) AS slVaoChuyen
      FROM dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc
      LEFT JOIN dbo.CUTTING_PhieuHoachToan_TemBarCode t ON t.Barcode = bc.TemBarcodeBTP
      LEFT JOIN dbo.CUTTING_PhieuHoachToan_TemBarcode_TongHop h ON t.Id IS NULL AND h.Barcode = bc.TemBarcodeBTP
      WHERE bc.LenhSanXuat IN (${dsThamSo('l', n)}) AND (t.Id IS NOT NULL OR h.IdTemTH IS NOT NULL)
        AND (ISNULL(t.LoaiNguyenLieu, h.LoaiNguyenLieu) LIKE N'%chính%' OR ISNULL(t.LoaiNguyenLieu, h.LoaiNguyenLieu) LIKE N'%VC%')
        AND ISNULL(CASE WHEN t.Id IS NOT NULL THEN t.TenChiTiet ELSE h.TenChiTiet END, '') = ''
      GROUP BY LTRIM(RTRIM(REPLACE(bc.LenhSanXuat, ';', ''))), ISNULL(t.LoaiNguyenLieu, h.LoaiNguyenLieu)`,
  }),
  // Một dòng BTP cắt đã xuất cho phiếu cấp nào, kèm dòng đặt (PO x màu x size) tương ứng
  // trong CUTTING_PhieuCapBTP_ChiTiet (nối qua BarcodeChiTiet.IdCapBTPCT).
  // Tham số: @lenhSX, @loaiNL, @chiTiet, @mau, @size, @tuNgay, @denNgay (ngày tạo tem, '' là không lọc)
  btpCatXuat: {
    db: 'egmf',
    text: `
      SELECT bc.SoPhieuCapBTP AS soPhieuCap, MAX(pc.TenPhanXuong) AS xn, MAX(LTRIM(RTRIM(pc.TenCum))) AS maTo,
             MAX(ct.PO) AS po, MAX(ct.TenMau) AS mauDat, MAX(ct.SizeCode) AS sizeDat,
             MAX(ct.SoLuong) AS slDat, MAX(ct.SoLuongThucXuat) AS slDaXuatPhieu,
             COUNT(*) AS soTem, SUM(ISNULL(bc.SoLuongDaXuat, 0)) AS soLuong,
             MIN(bc.ThoiGianQuetXuat) AS tuLuc, MAX(bc.ThoiGianQuetXuat) AS denLuc
      FROM dbo.CUTTING_PhieuHoachToan_TemBarCode t
      JOIN dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc ON bc.TemBarcodeBTP = t.Barcode
      LEFT JOIN dbo.CUTTING_PhieuCapBTP pc ON pc.SoPhieuCapBTP = bc.SoPhieuCapBTP
      LEFT JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.Id = bc.IdCapBTPCT
      WHERE ${matchLenh('t.LenhSanXuat')}
        AND ISNULL(t.LoaiNguyenLieu, '') = @loaiNL AND ISNULL(t.TenChiTiet, '') = @chiTiet
        AND ISNULL(t.MauSP, '') = @mau AND ISNULL(t.TenSize, '') = @size
        AND (@tuNgay = '' OR (t.NgayTao >= @tuNgay AND t.NgayTao < DATEADD(day, 1, @denNgay)))
      GROUP BY bc.SoPhieuCapBTP, bc.IdCapBTPCT
      ORDER BY MIN(bc.ThoiGianQuetXuat)`,
  },

  // ======================= Tổ trưởng may / QC / Giám đốc XN =======================
  // Nguồn và cách tính theo dự án DH-DVT (egmf_ops.py, hipro.py, omm_plan.py).

  // Kế hoạch may trong ngày theo tổ x mã hàng: SoNgaySX <= 1 lấy SoLuong, ngược lại SoLuong / SoNgaySX. Tham số: @xn, @d0
  keHoachNgay: {
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(e.TenCum)) AS line, ISNULL(dh.MaHang, '') AS maHang,
             SUM(CASE WHEN ISNULL(k.SoNgaySX, 0) <= 1 THEN k.SoLuong ELSE k.SoLuong / k.SoNgaySX END) AS keHoach
      FROM dbo.OMM_KeHoachThang k
      JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      LEFT JOIN dbo.OMM_PO_ChiTiet pct ON pct.POCTId = k.CTPOId
      LEFT JOIN dbo.OMM_PO po ON po.POId = pct.POId
      LEFT JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
      WHERE px.XNId = @xn AND k.SoLuong > 0
        AND CAST(k.NgayMayKeHoachBatDau AS date) <= @d0 AND @d0 <= CAST(k.NgayMayKeHoachKetThuc AS date)
      GROUP BY e.TenCum, ISNULL(dh.MaHang, '')`,
  },

  // Sản lượng theo giờ (HiPro): tổng qty_1_h..qty_14_h (đạt) reject_1_h..reject_14_h (lỗi), fix_1_h..fix_14_h (lấy sửa) theo chuyền x mã hàng. Tham số: @d0. API lọc xí nghiệp theo tên nhà máy.
  sanLuongGio: {
    db: 'hipro',
    text: `
      SELECT nm.ten AS xn, c.ten AS line, dmc.IdChuyenOMM AS cumId, sp.ma_san_pham AS maHang,
             ${Array.from({ length: 14 }, (_, i) => `SUM(ISNULL(n.qty_${i + 1}_h, 0)) AS h${i + 1}`).join(', ')},
             ${Array.from({ length: 14 }, (_, i) => `SUM(ISNULL(n.reject_${i + 1}_h, 0)) AS r${i + 1}`).join(', ')},
             ${Array.from({ length: 14 }, (_, i) => `SUM(ISNULL(n.fix_${i + 1}_h, 0)) AS f${i + 1}`).join(', ')}
      FROM dbo.pro_nscl n
      JOIN dbo.pro_ke_hoach_san_xuat k ON k.id = n.pro_ke_hoach_san_xuat_id
      JOIN dbo.pro_chuyen c ON c.id = k.pro_chuyen_id
      LEFT JOIN dbo.DM_Chuyen dmc ON dmc.Oid = c.oid_mapping
      JOIN dbo.pro_nha_may nm ON nm.id = c.pro_nha_may_id
      JOIN dbo.pro_san_pham sp ON sp.id = k.pro_san_pham_id
      JOIN dbo.pro_check_point cp ON cp.id = n.pro_check_point_id AND cp.pro_chuyen_id = k.pro_chuyen_id
      WHERE k.ngay_san_xuat >= @d0 AND k.ngay_san_xuat < DATEADD(day, 1, @d0)
      GROUP BY nm.ten, c.ten, dmc.IdChuyenOMM, sp.ma_san_pham`,
  },

  // Sản lượng đạt (qty) lũy kế theo xí nghiệp x chuyền x mã hàng x PO trong khoảng ngày (pro_nscl hiện hành). Tham số: @tuNgay, @denNgay
  sanLuongTheoHang: {
    db: 'hipro',
    text: `
      SELECT nm.ten AS xn, c.ten AS line, dmc.IdChuyenOMM AS cumId, sp.ma_san_pham AS maHang, sp.po AS po,
             SUM(${Array.from({ length: 14 }, (_, i) => `ISNULL(n.qty_${i + 1}_h, 0)`).join(' + ')}) AS slSX
      FROM dbo.pro_nscl n
      JOIN dbo.pro_ke_hoach_san_xuat k ON k.id = n.pro_ke_hoach_san_xuat_id
      JOIN dbo.pro_chuyen c ON c.id = k.pro_chuyen_id
      LEFT JOIN dbo.DM_Chuyen dmc ON dmc.Oid = c.oid_mapping
      JOIN dbo.pro_nha_may nm ON nm.id = c.pro_nha_may_id
      JOIN dbo.pro_san_pham sp ON sp.id = k.pro_san_pham_id
      JOIN dbo.pro_check_point cp ON cp.id = n.pro_check_point_id AND cp.pro_chuyen_id = k.pro_chuyen_id
      WHERE k.ngay_san_xuat >= @tuNgay AND k.ngay_san_xuat < DATEADD(day, 1, @denNgay)
      GROUP BY nm.ten, c.ten, dmc.IdChuyenOMM, sp.ma_san_pham, sp.po`,
  },

  // Lao động theo chuyền trong ngày. Tham số: @d0. API lọc xí nghiệp theo tên.
  laoDong: {
    db: 'egmf',
    text: `
      SELECT XiNghiep AS xn, TenChuyen AS line, MAX(TongSoLaoDong) AS tong, MAX(SoLaoDongHienDien) AS hienDien
      FROM dbo.LCD_Truc_Quan_ChuyenMay_LaoDong
      WHERE Ngay >= @d0 AND Ngay < DATEADD(day, 1, @d0) AND TenChuyen IS NOT NULL
      GROUP BY XiNghiep, TenChuyen`,
  },

  // QC theo ngày x tổ (HiPro NSCL): đạt = qty_*_h, lỗi = reject_*_h, sửa = fix_*_h. Tham số: @tuNgay, @denNgay.
  // API lọc xí nghiệp theo tên nhà máy. Chỉ đọc bảng pro_nscl hiện hành (dữ liệu tháng cũ đã chuyển sang pro_nscl_MM_YYYY).
  // Kế hoạch phân bổ đang chạy tại ngày @d (ngày may kế hoạch phủ @d, SL > 0, không huỷ / hoàn thành) theo tổ x mã hàng x PO.
  // Dùng cho cảnh báo tổ QC có phân bổ nhưng không bấm năng suất. Tham số: @xn, @d
  khToNgay: {
    db: 'egmf',
    text: `
      SELECT LTRIM(RTRIM(e.TenCum)) AS maTo, dh.MaHang AS maHang, LTRIM(RTRIM(po.PONo)) AS po, SUM(k.SoLuong) AS soLuong,
             MIN(k.NgayMayKeHoachBatDau) AS ngayBatDau, MAX(k.NgayMayKeHoachKetThuc) AS ngayKetThuc
      FROM dbo.OMM_KeHoachThang k
      JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
      JOIN dbo.OMM_PO po ON po.POId = ct.POId
      JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
      JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      WHERE px.XNId = @xn AND k.SoLuong > 0
        AND ISNULL(k.TinhTrang, '') NOT IN (N'HuyCoNPL', N'HuyChuaNPL', N'HoanThanh')
        AND k.NgayMayKeHoachBatDau < DATEADD(day, 1, @d) AND k.NgayMayKeHoachKetThuc >= @d
      GROUP BY LTRIM(RTRIM(e.TenCum)), dh.MaHang, LTRIM(RTRIM(po.PONo))`,
  },

  qcNscl: ({ bangN = [], bangL = [] } = {}) => ({
    db: 'hipro',
    text: `
      SELECT CAST(k.ngay_san_xuat AS date) AS ngay, nm.ten AS xn, c.ten AS line, dmc.IdChuyenOMM AS cumId,
             SUM(${Array.from({ length: 14 }, (_, i) => `ISNULL(n.qty_${i + 1}_h, 0)`).join(' + ')}) AS dat,
             SUM(${Array.from({ length: 14 }, (_, i) => `ISNULL(n.reject_${i + 1}_h, 0)`).join(' + ')}) AS loi,
             SUM(${Array.from({ length: 14 }, (_, i) => `ISNULL(n.fix_${i + 1}_h, 0)`).join(' + ')}) AS sua
      FROM ${nsclNguon(bangN)} n
      JOIN dbo.pro_ke_hoach_san_xuat k ON k.id = n.pro_ke_hoach_san_xuat_id
      JOIN dbo.pro_chuyen c ON c.id = k.pro_chuyen_id
      LEFT JOIN dbo.DM_Chuyen dmc ON dmc.Oid = c.oid_mapping
      JOIN dbo.pro_nha_may nm ON nm.id = c.pro_nha_may_id
      JOIN dbo.pro_check_point cp ON cp.id = n.pro_check_point_id AND cp.pro_chuyen_id = k.pro_chuyen_id
      WHERE k.ngay_san_xuat >= @tuNgay AND k.ngay_san_xuat < DATEADD(day, 1, @denNgay)
      GROUP BY CAST(k.ngay_san_xuat AS date), nm.ten, c.ten, dmc.IdChuyenOMM`,
  }),

  // NSCL QC theo tổ x PO x mã hàng (tab Kế hoạch trang QC). dat = qty, loi = reject, sua = fix như qcNscl. Tham số: @tuNgay, @denNgay
  qcNsclPO: ({ bangN = [] } = {}) => ({
    db: 'hipro',
    text: `
      SELECT nm.ten AS xn, c.ten AS line, dmc.IdChuyenOMM AS cumId, LTRIM(RTRIM(sp.po)) AS po, MAX(sp.ma_san_pham) AS maHang,
             SUM(${Array.from({ length: 14 }, (_, i) => `ISNULL(n.qty_${i + 1}_h, 0)`).join(' + ')}) AS dat,
             SUM(${Array.from({ length: 14 }, (_, i) => `ISNULL(n.reject_${i + 1}_h, 0)`).join(' + ')}) AS loi,
             SUM(${Array.from({ length: 14 }, (_, i) => `ISNULL(n.fix_${i + 1}_h, 0)`).join(' + ')}) AS sua
      FROM ${nsclNguon(bangN)} n
      JOIN dbo.pro_ke_hoach_san_xuat k ON k.id = n.pro_ke_hoach_san_xuat_id
      JOIN dbo.pro_chuyen c ON c.id = k.pro_chuyen_id
      LEFT JOIN dbo.DM_Chuyen dmc ON dmc.Oid = c.oid_mapping
      JOIN dbo.pro_nha_may nm ON nm.id = c.pro_nha_may_id
      JOIN dbo.pro_san_pham sp ON sp.id = k.pro_san_pham_id
      JOIN dbo.pro_check_point cp ON cp.id = n.pro_check_point_id AND cp.pro_chuyen_id = k.pro_chuyen_id
      WHERE k.ngay_san_xuat >= @tuNgay AND k.ngay_san_xuat < DATEADD(day, 1, @denNgay)
      GROUP BY nm.ten, c.ten, dmc.IdChuyenOMM, LTRIM(RTRIM(sp.po))`,
  }),

  // Chi tiết lỗi theo tổ x mã lỗi (pro_nscl_chi_tiet_loi -> pro_loi -> pro_cum_loi). Tham số: @tuNgay, @denNgay
  qcLoiChiTiet: ({ bangN = [], bangL = [] } = {}) => ({
    db: 'hipro',
    text: `
      SELECT nm.ten AS xn, c.ten AS line, dmc.IdChuyenOMM AS cumId, ISNULL(l.ma_loi, d.ma_loi) AS maLoi, l.ten_loi AS tenLoi, cl.ten AS cumLoi, COUNT(*) AS soLan
      FROM ${loiNguon(bangL)} d
      JOIN ${nsclNguon(bangN)} n ON n.id = d.pronscl_id
      JOIN dbo.pro_ke_hoach_san_xuat k ON k.id = n.pro_ke_hoach_san_xuat_id
      JOIN dbo.pro_chuyen c ON c.id = k.pro_chuyen_id
      LEFT JOIN dbo.DM_Chuyen dmc ON dmc.Oid = c.oid_mapping
      JOIN dbo.pro_nha_may nm ON nm.id = c.pro_nha_may_id
      JOIN dbo.pro_check_point cp ON cp.id = n.pro_check_point_id AND cp.pro_chuyen_id = k.pro_chuyen_id
      LEFT JOIN dbo.pro_loi l ON l.id = d.pro_loi_id
      LEFT JOIN dbo.pro_cum_loi cl ON cl.id = l.pro_cum_loi_id
      WHERE k.ngay_san_xuat >= @tuNgay AND k.ngay_san_xuat < DATEADD(day, 1, @denNgay)
      GROUP BY nm.ten, c.ten, dmc.IdChuyenOMM, ISNULL(l.ma_loi, d.ma_loi), l.ten_loi, cl.ten`,
  }),

  // Chi tiết lỗi theo tổ x khung giờ (gio_lam, vd 'C_3H' = giờ 3) x mã lỗi trong 1 ngày (bảng Theo giờ trang QC). Tham số: @tuNgay, @denNgay
  qcLoiGio: ({ bangN = [], bangL = [] } = {}) => ({
    db: 'hipro',
    text: `
      SELECT nm.ten AS xn, c.ten AS line, dmc.IdChuyenOMM AS cumId, LTRIM(RTRIM(ISNULL(d.gio_lam, ''))) AS gioLam,
             ISNULL(l.ma_loi, d.ma_loi) AS maLoi, l.ten_loi AS tenLoi, COUNT(*) AS soLan, MIN(d.thoi_gian) AS tu, MAX(d.thoi_gian) AS den
      FROM ${loiNguon(bangL)} d
      JOIN ${nsclNguon(bangN)} n ON n.id = d.pronscl_id
      JOIN dbo.pro_ke_hoach_san_xuat k ON k.id = n.pro_ke_hoach_san_xuat_id
      JOIN dbo.pro_chuyen c ON c.id = k.pro_chuyen_id
      LEFT JOIN dbo.DM_Chuyen dmc ON dmc.Oid = c.oid_mapping
      JOIN dbo.pro_nha_may nm ON nm.id = c.pro_nha_may_id
      JOIN dbo.pro_check_point cp ON cp.id = n.pro_check_point_id AND cp.pro_chuyen_id = k.pro_chuyen_id
      LEFT JOIN dbo.pro_loi l ON l.id = d.pro_loi_id
      WHERE k.ngay_san_xuat >= @tuNgay AND k.ngay_san_xuat < DATEADD(day, 1, @denNgay)
      GROUP BY nm.ten, c.ten, dmc.IdChuyenOMM, LTRIM(RTRIM(ISNULL(d.gio_lam, ''))), ISNULL(l.ma_loi, d.ma_loi), l.ten_loi`,
  }),

  // Log bấm lỗi QC (mỗi lần bấm 1 dòng pro_nscl_chi_tiet_loi), mới nhất trước. thoi_gian trong bảng không phải giờ thật
  // (lưu dạng 1969-12-31 23:mm:ss) nên sắp theo id (thứ tự bấm) và hiện khung giờ gio_lam. Tham số: @tuNgay, @denNgay
  qcLogLoi: ({ bangN = [], bangL = [] } = {}) => ({
    db: 'hipro',
    text: `
      SELECT TOP 5000 d.id, CAST(k.ngay_san_xuat AS date) AS ngay, nm.ten AS xn, c.ten AS line, dmc.IdChuyenOMM AS cumId, cp.ten AS [checkPoint],
             LTRIM(RTRIM(ISNULL(d.gio_lam, ''))) AS gioLam, ISNULL(l.ma_loi, d.ma_loi) AS maLoi, l.ten_loi AS tenLoi,
             d.is_front AS matTruoc, d.is_inside AS benTrong, d.warning AS canhBao, d.vi_tri_loi AS viTri, d.muc_do_nghiem_trong AS mucDo
      FROM ${loiNguon(bangL, 'id, ma_loi, gio_lam, pronscl_id, pro_loi_id, is_front, is_inside, warning, vi_tri_loi, muc_do_nghiem_trong')} d
      JOIN ${nsclNguon(bangN)} n ON n.id = d.pronscl_id
      JOIN dbo.pro_ke_hoach_san_xuat k ON k.id = n.pro_ke_hoach_san_xuat_id
      JOIN dbo.pro_chuyen c ON c.id = k.pro_chuyen_id
      LEFT JOIN dbo.DM_Chuyen dmc ON dmc.Oid = c.oid_mapping
      JOIN dbo.pro_nha_may nm ON nm.id = c.pro_nha_may_id
      JOIN dbo.pro_check_point cp ON cp.id = n.pro_check_point_id AND cp.pro_chuyen_id = k.pro_chuyen_id
      LEFT JOIN dbo.pro_loi l ON l.id = d.pro_loi_id
      WHERE k.ngay_san_xuat >= @tuNgay AND k.ngay_san_xuat < DATEADD(day, 1, @denNgay)
      ORDER BY d.id DESC`,
  }),

  // Doanh thu xí nghiệp theo ngày (màn hình ERP "DOANH THU XÍ NGHIỆP"). Dữ liệu nhập tay nên có thể trùng ngày:
  // API giữ dòng Id lớn nhất mỗi ngày. Tham số: @xnNum, @tuNgay, @denNgay
  doanhThuNgay: {
    db: 'egmf',
    text: `
      SELECT Id AS id, Ngay AS ngay, DoanhThuKeHoach AS keHoach, DoanhThuThucHien AS thucHien, DoanhThuConLai AS conLai
      FROM dbo.LCD_Truc_Quan_XiNghiep_DoanhThu_Ngay
      WHERE CAST(XiNghiep AS nvarchar(20)) = @xnNum AND Ngay >= @tuNgay AND Ngay < DATEADD(day, 1, @denNgay)
      ORDER BY Ngay, Id`,
  },

  // ======================= Nhập xuất tồn BTP cắt theo điều tiết =======================
  // Cutting_PhieuDieuTietGiacSoDo (phiếu điều tiết: lệnh x loại NL) -> _TacNghiep (SL sản phẩm theo màu SP x size)
  // -> _ChiTiet_BanMay (bó cắt: màu SP, size, SL sản phẩm) -> CUTTING_PhieuHoachToan_TemBarcode_ChiTiet (IdBanMay)
  // -> CUTTING_PhieuHoachToan_TemBarCode (mỗi bó 1 tem / chi tiết). Bó đã xuất = SL xuất của tem chi tiết trống (tem thân chính,
  // kho quét tem này khi xuất); bó không có tem thân chính thì lấy SL xuất nhỏ nhất trong các tem của bó.

  // Các phiếu điều tiết của lệnh. Tham số: @lenhSX
  dtPhieu: {
    db: 'egmf',
    text: `
      SELECT m.Id AS id, ISNULL(m.ChungLoai, '') AS loaiNL
      FROM dbo.Cutting_PhieuDieuTietGiacSoDo m
      WHERE ${matchLenh('m.LenhSanXuat')}`,
  },

  // SL tác nghiệp theo phiếu x màu SP x size. Tham số: @lenhSX
  dtTacNghiep: {
    db: 'egmf',
    text: `
      SELECT t.IdMaster AS idPhieu, ISNULL(t.MauProduct, '') AS mau, ISNULL(t.Size, '') AS size, SUM(ISNULL(t.SoLuong, 0)) AS soLuong
      FROM dbo.Cutting_PhieuDieuTietGiacSoDo_TacNghiep t
      JOIN dbo.Cutting_PhieuDieuTietGiacSoDo m ON m.Id = t.IdMaster
      WHERE ${matchLenh('m.LenhSanXuat')}
      GROUP BY t.IdMaster, ISNULL(t.MauProduct, ''), ISNULL(t.Size, '')`,
  },

  // Bó đã cắt (đã in tem) theo phiếu x màu SP x size, kèm SL sản phẩm đã xuất đồng bộ. Tham số: @lenhSX
  dtBanMay: {
    db: 'egmf',
    text: `
      SELECT bm.IdPhieuDieuTiet AS idPhieu, ISNULL(bm.MauSanPham, '') AS mau, ISNULL(bm.TenSize, '') AS size,
             COUNT(*) AS soBo, SUM(ISNULL(bm.SoLuong, 0)) AS slCat, SUM(x.slXuat) AS slXuat
      FROM dbo.Cutting_PhieuDieuTietGiacSoDo_ChiTiet_BanMay bm
      JOIN dbo.Cutting_PhieuDieuTietGiacSoDo m ON m.Id = bm.IdPhieuDieuTiet
      JOIN (
        SELECT tc.IdBanMay,
               ISNULL(MIN(CASE WHEN ISNULL(t.TenChiTiet, '') = '' THEN ISNULL(t.SoLuongThucXuat, 0) END),
                      MIN(ISNULL(t.SoLuongThucXuat, 0))) AS slXuat
        FROM dbo.CUTTING_PhieuHoachToan_TemBarCode t
        JOIN dbo.CUTTING_PhieuHoachToan_TemBarcode_ChiTiet tc ON tc.IdTem = t.Id
        WHERE ${matchLenh('t.LenhSanXuat')}
        GROUP BY tc.IdBanMay
      ) x ON x.IdBanMay = bm.IdBanMay
      WHERE ${matchLenh('m.LenhSanXuat')}
      GROUP BY bm.IdPhieuDieuTiet, ISNULL(bm.MauSanPham, ''), ISNULL(bm.TenSize, '')`,
  },

  // Tem theo chi tiết của 1 màu SP x size (qua bó cắt). Tham số: @lenhSX, @mau ('*' = mọi màu), @size, @loaiNL ('' = mọi loại)
  dtChiTiet: {
    db: 'egmf',
    text: `
      WITH tems AS (
        SELECT DISTINCT t.Id, ISNULL(t.LoaiNguyenLieu, ISNULL(m.ChungLoai, '')) AS loaiNL, ISNULL(t.TenChiTiet, '') AS chiTiet,
               ISNULL(t.SoLuong, 0) AS sl, ISNULL(t.SoLuongThucXuat, 0) AS xuat
        FROM dbo.Cutting_PhieuDieuTietGiacSoDo_ChiTiet_BanMay bm
        JOIN dbo.Cutting_PhieuDieuTietGiacSoDo m ON m.Id = bm.IdPhieuDieuTiet
        JOIN dbo.CUTTING_PhieuHoachToan_TemBarcode_ChiTiet tc ON tc.IdBanMay = bm.IdBanMay
        JOIN dbo.CUTTING_PhieuHoachToan_TemBarCode t ON t.Id = tc.IdTem
        WHERE ${matchLenh('m.LenhSanXuat')} AND (@mau = '*' OR ISNULL(bm.MauSanPham, '') = @mau) AND ISNULL(bm.TenSize, '') = @size
          AND (@loaiNL = '' OR ISNULL(m.ChungLoai, '') = @loaiNL)
      )
      SELECT loaiNL, chiTiet, COUNT(*) AS soTem, SUM(sl) AS slCat, SUM(xuat) AS slXuat, SUM(sl) - SUM(xuat) AS slTon
      FROM tems GROUP BY loaiNL, chiTiet ORDER BY loaiNL, chiTiet`,
  },

  // Phiếu cấp đã nhận 1 màu SP x size, theo loại NL: số bó, SL sản phẩm đồng bộ (bó đủ tem mọi chi tiết).
  // Tham số: @lenhSX, @mau, @size
  dtPhieuCap: {
    db: 'egmf',
    text: `
      WITH tems AS (
        SELECT DISTINCT t.Id, t.Barcode, tc.IdBanMay, ISNULL(m.ChungLoai, '') AS loaiNL
        FROM dbo.Cutting_PhieuDieuTietGiacSoDo_ChiTiet_BanMay bm
        JOIN dbo.Cutting_PhieuDieuTietGiacSoDo m ON m.Id = bm.IdPhieuDieuTiet
        JOIN dbo.CUTTING_PhieuHoachToan_TemBarcode_ChiTiet tc ON tc.IdBanMay = bm.IdBanMay
        JOIN dbo.CUTTING_PhieuHoachToan_TemBarCode t ON t.Id = tc.IdTem
        WHERE ${matchLenh('m.LenhSanXuat')} AND (@mau = '*' OR ISNULL(bm.MauSanPham, '') = @mau) AND ISNULL(bm.TenSize, '') = @size
          AND (@loaiNL = '' OR ISNULL(m.ChungLoai, '') = @loaiNL)
      ),
      temMoiBo AS (SELECT IdBanMay, COUNT(*) AS n FROM tems GROUP BY IdBanMay),
      quet AS (
        SELECT bc.SoPhieuCapBTP, x.loaiNL, x.IdBanMay, COUNT(*) AS n, MIN(ISNULL(bc.SoLuongDaXuat, 0)) AS mn,
               MIN(bc.ThoiGianQuetXuat) AS tu, MAX(bc.ThoiGianQuetXuat) AS den, MAX(bc.IdCapBTPCT) AS idct
        FROM tems x JOIN dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc ON bc.TemBarcodeBTP = x.Barcode
        GROUP BY bc.SoPhieuCapBTP, x.loaiNL, x.IdBanMay
      )
      SELECT q.SoPhieuCapBTP AS soPhieuCap, q.loaiNL, MAX(pc.TenPhanXuong) AS xn, MAX(LTRIM(RTRIM(pc.TenCum))) AS maTo,
             MAX(ct.PO) AS po, MAX(ct.SizeCode) AS sizeDat, MAX(ct.SoLuong) AS slDat,
             COUNT(*) AS soBo, SUM(q.n) AS soTem, SUM(CASE WHEN q.n >= tb.n THEN q.mn ELSE 0 END) AS slSP,
             MIN(q.tu) AS tuLuc, MAX(q.den) AS denLuc
      FROM quet q
      JOIN temMoiBo tb ON tb.IdBanMay = q.IdBanMay
      LEFT JOIN dbo.CUTTING_PhieuCapBTP pc ON pc.SoPhieuCapBTP = q.SoPhieuCapBTP
      LEFT JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.Id = q.idct
      GROUP BY q.SoPhieuCapBTP, q.loaiNL
      ORDER BY MIN(q.tu)`,
  },
  // ======================= Báo cáo may ra (viết lại từ Report_BaoCaoMayRa_GetData_TuNgay_DenNgay) =======================
  // Đọc thẳng nguồn, không qua bảng snapshot Report_BaoCaoMayRa. Dòng = tổ x PO.
  //   "Trong kỳ" = @tuNgay..@denNgay. "Lũy kế" = từ lúc bắt đầu (không chặn dưới) đến hết @denNgay.
  //   Vào chuyền: quét nhận BTP (ThoiGianQuetNhan), không tính tem trả, chỉ vải chính, chỉ tem thân chính (TenChiTiet trống)
  //     để mỗi bó tính 1 lần (store cũ dùng DISTINCT nên gộp nhầm các bó cùng SL trong 1 phiếu xuất).
  //   Nhập kho: Lib_GiaoHangThanhPhamDetail đã xác nhận, phiếu không hủy, tổ theo Lib_XacNhanTemDongGoi.IdTo.
  //   SL: tổng phân bổ OMM_KeHoachThang của tổ x PO (mọi tháng), không cắt trần lũy kế theo SL như store cũ.
  // Dòng được lấy khi tổ x PO có kế hoạch vào chuyền / may giao với kỳ, hoặc có vào chuyền / nhập kho trong kỳ.
  // Tham số: @xn (XNId), @xnCode ('XN1'), @tuNgay, @denNgay. May ra (HiPro) ghép ở API theo tổ x PO.
  // nThem: số cặp tổ x PO có may ra HiPro trong kỳ nhưng kế hoạch không rơi vào kỳ (@tt0/@tp0..): vẫn lấy SL, vào chuyền, lệnh
  mayRa: ({ nThem = 0 } = {}) => ({
    db: 'egmf',
    text: `
      WITH kh AS (
        SELECT LTRIM(RTRIM(e.TenCum)) AS maTo, po.PONo AS po, MAX(dh.MaHang) AS maHang, SUM(k.SoLuong) AS soLuong,
               MIN(k.NgayVaoChuyenKeHoachBatDau) AS ngayKH,
               MAX(CASE WHEN k.NgayVaoChuyenKeHoachBatDau < DATEADD(day, 1, @denNgay)
                         AND ISNULL(k.NgayMayKeHoachKetThuc, k.NgayVaoChuyenKeHoachKetThuc) >= @tuNgay THEN 1 ELSE 0 END) AS trongKy
        FROM dbo.OMM_KeHoachThang k
        JOIN dbo.OMM_PO_ChiTiet ct ON ct.POCTId = k.CTPOId
        JOIN dbo.OMM_PO po ON po.POId = ct.POId
        JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
        JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
        JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
        WHERE px.XNId = @xn AND k.SoLuong > 0
        GROUP BY LTRIM(RTRIM(e.TenCum)), po.PONo
      ),
      nhan AS (
        SELECT LTRIM(RTRIM(pc.TenCum)) AS maTo, bc.PO AS po, pc.ProductCode AS maHang, pc.LenhSanXuat AS lenhSX,
               bc.ThoiGianQuetNhan AS luc, ISNULL(bc.SoLuongDaNhan, 0) AS sl
        FROM dbo.CUTTING_PhieuCapBTP_BarcodeChiTiet bc
        JOIN dbo.CUTTING_PhieuCapBTP pc ON pc.SoPhieuCapBTP = bc.SoPhieuCapBTP
        JOIN dbo.CUTTING_PhieuHoachToan_TemBarCode t ON t.Barcode = bc.TemBarcodeBTP
        WHERE pc.TenPhanXuong = @xnCode AND ISNULL(bc.TraBTP, 0) = 0 AND ISNULL(t.TenChiTiet, '') = ''
          AND bc.ThoiGianQuetNhan < DATEADD(day, 1, @denNgay)
          AND (${vaiChinh('bc.ChungLoai')})
      ),
      giao AS (
        SELECT DISTINCT LTRIM(RTRIM(cc.TenCum)) AS maTo, ct.PO AS po, ct.MaHang AS maHang, ct.Barcode AS barcode,
               CASE WHEN isXacNhan = 1 THEN ISNULL(ct.SoLuong, 0) ELSE 0 END AS sl, CAST(ct.NgayTaoPhieu AS date) AS ngay
        FROM dbo.Lib_GiaoHangThanhPhamDetail ct
        JOIN dbo.Lib_GiaoHangThanhPham ph ON ph.id = ct.idPhieu AND ph.TrangThai <> 'HUYPHIEU'
        JOIN dbo.Lib_XacNhanTemDongGoi dg ON dg.Barcode = ct.Barcode
        JOIN dbo.Lib_CumChuyen cc ON cc.CumId = dg.IdTo
        JOIN dbo.Lib_PhanXuong px ON px.PXId = cc.PXId
        WHERE px.XNId = @xn AND ct.NgayTaoPhieu < DATEADD(day, 1, @denNgay)
      ),
      keys AS (
        SELECT maTo, po FROM kh WHERE trongKy = 1
        UNION SELECT maTo, po FROM nhan WHERE luc >= @tuNgay
        UNION SELECT maTo, po FROM giao WHERE ngay >= @tuNgay${nThem ? `
        UNION SELECT maTo, po FROM kh WHERE ${Array.from({ length: nThem }, (_, i) => `(maTo = @tt${i} AND po = @tp${i})`).join(' OR ')}` : ''}
      ),
      vc AS (
        SELECT n.maTo, n.po, MAX(n.maHang) AS maHang, MAX(n.lenhSX) AS lenhSX, MIN(n.luc) AS ngayDau,
               SUM(CASE WHEN n.luc >= @tuNgay THEN n.sl ELSE 0 END) AS vaoKy, SUM(n.sl) AS vaoLK
        FROM nhan n JOIN keys k ON k.maTo = n.maTo AND k.po = n.po
        GROUP BY n.maTo, n.po
      ),
      nk AS (
        SELECT g.maTo, g.po, MAX(g.maHang) AS maHang,
               SUM(CASE WHEN g.ngay >= @tuNgay THEN g.sl ELSE 0 END) AS nhapKy, SUM(g.sl) AS nhapLK
        FROM giao g JOIN keys k ON k.maTo = g.maTo AND k.po = g.po
        GROUP BY g.maTo, g.po
      )
      SELECT k.maTo, k.po, COALESCE(vc.maHang, kh.maHang, nk.maHang) AS maHang, COALESCE(vc.lenhSX, lb.lenhSX) AS lenhSX, kh.soLuong,
             vc.vaoKy, vc.vaoLK, nk.nhapKy, nk.nhapLK,
             CASE WHEN vc.ngayDau IS NULL OR kh.ngayKH < vc.ngayDau THEN kh.ngayKH ELSE vc.ngayDau END AS ngayBatDau,
             xh.ngayXuat, kc.khachHang
      FROM keys k
      LEFT JOIN kh ON kh.maTo = k.maTo AND kh.po = k.po
      LEFT JOIN vc ON vc.maTo = k.maTo AND vc.po = k.po
      LEFT JOIN nk ON nk.maTo = k.maTo AND nk.po = k.po
      OUTER APPLY (SELECT MAX(CAST(x.EHD AS date)) AS ngayXuat FROM dbo.FG_LichXuatHangTuan_Imported x WHERE x.PO = k.po) xh
      OUTER APPLY (
        SELECT TOP 1 ISNULL(l.TenKhachHangNew, '') AS khachHang
        FROM dbo.Bravo_LenhSanXuat_Detail_PO b
        JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
        JOIN dbo.Lib_KhachHang l ON l.MaKhachHang = a.CustomerCode
        WHERE b.PO = k.po
      ) kc
      OUTER APPLY (
        SELECT STUFF((SELECT DISTINCT ', ' + a.DocNo
                      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
                      JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
                      WHERE b.PO = k.po AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4 AND ISNULL(a.TypeCt, 0) = 0
                      FOR XML PATH('')), 1, 2, '') AS lenhSX
      ) lb
      ORDER BY LEN(k.maTo), k.maTo, k.po`,
  }),

  // Các bảng lưu trữ NSCL theo tháng của HiPro (pro_nscl_MM_YYYY): dữ liệu tháng cũ bị chuyển khỏi pro_nscl
  nsclLuuTru: {
    db: 'hipro',
    text: `SELECT name FROM sys.tables WHERE name LIKE 'pro[_]nscl[_][0-9][0-9][_][0-9][0-9][0-9][0-9]'`,
  },
  loiLuuTru: {
    db: 'hipro',
    text: `SELECT name FROM sys.tables WHERE name LIKE 'pro[_]nscl[_]chi[_]tiet[_]loi[_][0-9][0-9][_][0-9][0-9][0-9][0-9]'`,
  },

  // May ra (HiPro) theo nhà máy x chuyền x PO: qty_*_h + sua_po_luy_ke. qty đã gồm cả SP lấy sửa (đối chiếu màn hình Ký nhận SP lỗi
  // 20/11/2026: tổng SP kiểm = qty, SP lỗi = fix) nên KHÔNG cộng thêm fix như store cũ (store cũ cộng dư phần sửa).
  // Thêm đạt lần đầu (qty - fix) và lỗi (reject + fix) của ngày @denNgay để tính đã kiểm (= đạt lần đầu + lỗi = qty + reject) / RFT,
  // đọc cả pro_nscl hiện hành lẫn các bảng lưu trữ truyền vào (tên đã kiểm ở API). Tham số: @tuLK, @tuNgay, @denNgay
  // arg: { bang: bảng lưu trữ, nPO: lọc theo danh sách PO @hp0.. (0 = mọi PO) }
  mayRaHiPro: ({ bang: bangLuuTru = [], nPO = 0 } = {}) => {
    const cong = (cot) => Array.from({ length: 14 }, (_, i) => `ISNULL(${cot}_${i + 1}_h, 0)`).join(' + ');
    const cot = `${cong('qty')} AS dat, ${cong('fix')} AS sua, ${cong('reject')} AS loi`;
    const nguon = [`SELECT pro_ke_hoach_san_xuat_id, pro_check_point_id, ${cot}, ISNULL(sua_po_luy_ke, 0) AS dc FROM dbo.pro_nscl`]
      .concat(bangLuuTru.map((b) => `SELECT pro_ke_hoach_san_xuat_id, pro_check_point_id, ${cot}, 0 AS dc FROM dbo.${b}`));
    return {
      db: 'hipro',
      text: `
      SELECT nm.ten AS xn, c.ten AS line, dmc.IdChuyenOMM AS cumId, sp.po AS po, MAX(sp.ma_san_pham) AS maHang,
             SUM(CASE WHEN k.ngay_san_xuat >= @tuNgay THEN n.dat + n.dc ELSE 0 END) AS mayRaKy,
             SUM(CASE WHEN k.ngay_san_xuat >= @denNgay THEN n.dat + n.dc ELSE 0 END) AS mayRaNgay,
             SUM(n.dat + n.dc) AS mayRaLK,
             SUM(CASE WHEN k.ngay_san_xuat >= @denNgay THEN n.dat - n.sua ELSE 0 END) AS datNgay,
             SUM(CASE WHEN k.ngay_san_xuat >= @denNgay THEN n.loi + n.sua ELSE 0 END) AS loiNgay
      FROM (${nguon.join('\n        UNION ALL ')}) n
      JOIN dbo.pro_ke_hoach_san_xuat k ON k.id = n.pro_ke_hoach_san_xuat_id
      JOIN dbo.pro_chuyen c ON c.id = k.pro_chuyen_id
      LEFT JOIN dbo.DM_Chuyen dmc ON dmc.Oid = c.oid_mapping
      JOIN dbo.pro_nha_may nm ON nm.id = c.pro_nha_may_id
      JOIN dbo.pro_san_pham sp ON sp.id = k.pro_san_pham_id
      JOIN dbo.pro_check_point cp ON cp.id = n.pro_check_point_id AND cp.pro_chuyen_id = k.pro_chuyen_id
      WHERE k.ngay_san_xuat >= @tuLK AND k.ngay_san_xuat < DATEADD(day, 1, @denNgay)${nPO ? `
        AND sp.po IN (${dsThamSo('hp', nPO)})` : ''}
      GROUP BY nm.ten, c.ten, dmc.IdChuyenOMM, sp.po`,
    };
  },

  // ======================= Tổ trưởng chuyền may: kế hoạch tổ theo PO x size =======================
  // Danh sách PO lấy 1 lần qua poToMay; @pc0.. = PO kế hoạch (chay), @pd0.. = PO có phiếu đặt 30 ngày. Tham số chung: @xn, @xnCode, @to, @d
  khToSize: ({ nChay = 0, nDat = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT po.PONo AS po, dh.MaHang AS maHang, ISNULL(s.TenMau, '') AS mau, ISNULL(s.TenSize, '') AS size,
             SUM(ISNULL(s.SoLuong, 0)) AS soLuong${sbdMoCot},
             CASE WHEN po.PONo IN (${dsThamSo('pc', nChay)}) THEN 1 ELSE 0 END AS dangChay
      FROM dbo.OMM_KeHoachThang k
      JOIN dbo.OMM_KeHoachThang_SBD s ON s.KHTId = k.KHTId
      JOIN dbo.OMM_PO_ChiTiet pct ON pct.POCTId = k.CTPOId
      JOIN dbo.OMM_PO po ON po.POId = pct.POId
      JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
      JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
      JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
      WHERE px.XNId = @xn AND LTRIM(RTRIM(e.TenCum)) = @to AND k.SoLuong > 0
        AND (po.PONo IN (${dsThamSo('pc', nChay)}) OR po.PONo IN (${dsThamSo('pd', nDat)}))
      GROUP BY po.PONo, dh.MaHang, ISNULL(s.TenMau, ''), ISNULL(s.TenSize, '')${sbdMoNhom}`,
  }),

  // Theo PO đang chạy của tổ: SL kế hoạch, KH ngày @d (như keHoachNgay), ngày vào chuyền / kết thúc may, lệnh SX (Bravo),
  // hoanThanh = 1 khi mọi dòng KH của PO ở tổ có tình trạng Hoàn thành (OMM_KeHoachThang.TinhTrang) trong phần mềm kế hoạch
  khToPO: ({ nChay = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT x.*,
             STUFF((SELECT DISTINCT ', ' + a.DocNo
                    FROM dbo.Bravo_LenhSanXuat_Detail_PO b
                    JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
                    WHERE b.PO = x.po AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
                    FOR XML PATH('')), 1, 2, '') AS lenhSX
      FROM (
        SELECT po.PONo AS po, MAX(dh.MaHang) AS maHang, SUM(k.SoLuong) AS soLuong,
               SUM(CASE WHEN CAST(k.NgayMayKeHoachBatDau AS date) <= @d AND @d <= CAST(k.NgayMayKeHoachKetThuc AS date)
                        THEN CASE WHEN ISNULL(k.SoNgaySX, 0) <= 1 THEN k.SoLuong ELSE k.SoLuong * 1.0 / k.SoNgaySX END
                        ELSE 0 END) AS khNgay,
               MIN(k.NgayVaoChuyenKeHoachBatDau) AS ngayVaoChuyen, MAX(k.NgayMayKeHoachKetThuc) AS ngayKetThuc,
               MAX(ISNULL(k.NangLucSXChuyen, 0)) AS nangLuc,
               MIN(CASE WHEN REPLACE(k.TinhTrang, ' ', '') IN (N'HoanThanh', N'Hoànthành') THEN 1 ELSE 0 END) AS hoanThanh
        FROM dbo.OMM_KeHoachThang k
        JOIN dbo.OMM_PO_ChiTiet pct ON pct.POCTId = k.CTPOId
        JOIN dbo.OMM_PO po ON po.POId = pct.POId
        JOIN dbo.OMM_DonHang dh ON dh.DHId = po.DHId
        JOIN dbo.Lib_CumChuyen e ON e.CumId = k.ChuyenId
        JOIN dbo.Lib_PhanXuong px ON px.PXId = e.PXId
        WHERE px.XNId = @xn AND LTRIM(RTRIM(e.TenCum)) = @to AND k.SoLuong > 0
          AND po.PONo IN (${dsThamSo('pc', nChay)})
        GROUP BY po.PONo
      ) x`,
  }),

  // Dòng chi tiết phiếu đặt BTP của tổ (SL đặt = SoLuongCanCap), tạo đến hết @d, thuộc PO đang chạy hoặc tạo trong 30 ngày
  datToSize: ({ nChay = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT pc.SoPhieuCapBTP AS soPhieu, pc.NgayTao AS ngayTao, pc.NgayNhanBTP AS ngayNhan,
             ISNULL(NULLIF(ct.LenhSanXuat, ''), pc.LenhSanXuat) AS lenhSX, ct.PO AS po, pc.ProductCode AS maHang, ISNULL(ct.TenMau, '') AS mau, ISNULL(ct.SizeCode, '') AS size,
             ISNULL(ct.SoLuongCanCap, 0) AS slDat, ISNULL(ct.SoLuongThucNhan, 0) AS slNhan
      FROM dbo.CUTTING_PhieuCapBTP pc
      JOIN dbo.CUTTING_PhieuCapBTP_ChiTiet ct ON ct.IdCapBTP = pc.IdCapBTP
      WHERE pc.TenPhanXuong = @xnCode AND LTRIM(RTRIM(pc.TenCum)) = @to AND pc.NgayTao < DATEADD(day, 1, @d)
        AND (pc.NgayTao >= DATEADD(day, -30, @d) OR ct.PO IN (${dsThamSo('pc', nChay)}))`,
  }),

  // SL kế hoạch theo lệnh x PO x màu x size (Bravo) cho PO đang chạy / có phiếu đặt gần đây của tổ (như lenhTheoSize)
  lenhToSize: ({ nChay = 0, nDat = 0 } = {}) => ({
    db: 'egmf',
    text: `
      SELECT CASE WHEN a.TypeCt IN (1, 2) AND ISNULL(a.ProductionOrderAdjNo, '') <> '' THEN a.ProductionOrderAdjNo ELSE a.DocNo END AS lenhSX,
             b.PO AS po, ISNULL(b.ColorCode, '') AS mau, ISNULL(b.SizeCode, '') AS size, SUM(ISNULL(b.Quantity, 0)) AS slLenh,
             MAX(LTRIM(RTRIM(ISNULL(a.DeptCode, '')))) AS dept
      FROM dbo.Bravo_LenhSanXuat_Detail_PO b
      JOIN dbo.Bravo_LenhSanXuat_Detail a ON a.Id = b.IdDetail
      WHERE (b.PO IN (${dsThamSo('pc', nChay)}) OR b.PO IN (${dsThamSo('pd', nDat)})) AND ISNULL(a.IsActive, 1) <> 0 AND a.DocStatus = 4
      GROUP BY CASE WHEN a.TypeCt IN (1, 2) AND ISNULL(a.ProductionOrderAdjNo, '') <> '' THEN a.ProductionOrderAdjNo ELSE a.DocNo END,
               b.PO, ISNULL(b.ColorCode, ''), ISNULL(b.SizeCode, '')`,
  }),
};
