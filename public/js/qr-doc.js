// Đọc QR từ ảnh chụp bằng jsQR, chịu được ảnh chụp màn hình (vân sọc moiré), lóa, QR nhỏ trong khung:
// đưa ảnh về cạnh dài ~1600px, làm xám; với từng cách xử lý (giữ nguyên / làm mờ 1-2-3 lần + tăng tương phản để xóa vân sọc)
// thử cả ảnh và các ô vuông trượt (cạnh = cạnh ngắn, 0.6 và 0.4 cạnh ngắn), ô lớn thu nhỏ còn <= 800px cho jsQR nhanh.
// Thử tối đa ~6 giây. Không dùng ctx.filter vì Safari iOS chưa hỗ trợ. window.docQR(nguon, w, h) -> chuỗi mã hoặc null.
(() => {
  const DAI = 1600;
  const TOI_DA = 800;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // Làm mờ hộp 3 điểm theo hàng rồi theo cột (tách được, nhanh)
  function mo(g, w, h) {
    const t = new Float32Array(g.length);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) t[o + x] = (g[o + Math.max(0, x - 1)] + g[o + x] + g[o + Math.min(w - 1, x + 1)]) / 3;
    }
    const r = new Float32Array(g.length);
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - 1) * w; const b = y * w; const c = Math.min(h - 1, y + 1) * w;
      for (let x = 0; x < w; x++) r[b + x] = (t[a + x] + t[b + x] + t[c + x]) / 3;
    }
    return r;
  }
  // Cắt vùng [x, y, a, b] của ảnh xám (thu nhỏ theo hệ số nguyên nếu lớn hơn TOI_DA), tăng tương phản k, trả RGBA cho jsQR
  function cat(g, w, [x0, y0, a, b], k) {
    const he = Math.max(1, Math.ceil(Math.max(a, b) / TOI_DA));
    const cw = Math.floor(a / he); const ch = Math.floor(b / he);
    const v = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        let s = 0;
        for (let dy = 0; dy < he; dy++) for (let dx = 0; dx < he; dx++) s += g[(y0 + y * he + dy) * w + x0 + x * he + dx];
        s /= he * he; v[y * cw + x] = s;
      }
    }
    // Chuẩn hóa theo độ lệch chuẩn (ảnh tối / lóa / nhạt đều về cùng độ tương phản), k = hệ số tăng thêm khi đã làm mờ
    let tb = 0; for (let i = 0; i < v.length; i++) tb += v[i]; tb /= v.length;
    let ps = 0; for (let i = 0; i < v.length; i++) ps += (v[i] - tb) * (v[i] - tb);
    const lc = Math.sqrt(ps / v.length) || 1;
    // Hệ số tương phản: k cố định, ảnh nhạt / tối (độ lệch chuẩn nhỏ) thử thêm hệ số theo độ lệch chuẩn
    const hs = [k];
    if (lc < 50) hs.push(Math.min(2, 50 / lc) * k);
    return hs.map((he2) => {
      const d = new Uint8ClampedArray(cw * ch * 4);
      for (let i = 0, j = 0; i < v.length; i++, j += 4) { d[j] = d[j + 1] = d[j + 2] = (v[i] - tb) * he2 + 128; d[j + 3] = 255; }
      return { d, cw, ch };
    });

  }
  function oVuong(w, h, a) {
    const buoc = (dai) => { const xs = []; for (let v = 0; v + a < dai; v += a / 2) xs.push(Math.round(v)); xs.push(Math.max(0, dai - a)); return [...new Set(xs)]; };
    const ds = [];
    buoc(w).forEach((x) => buoc(h).forEach((y) => ds.push([x, y, Math.min(a, w), Math.min(a, h)])));
    return ds;
  }
  window.docQR = (nguon, w0, h0) => {
    if (!w0 || !h0 || !window.jsQR) return null;
    const het = Date.now() + 6000; // ảnh không có QR: dừng sau ~6 giây
    const t = Math.min(1, DAI / Math.max(w0, h0));
    const w = Math.round(w0 * t); const h = Math.round(h0 * t);
    canvas.width = w; canvas.height = h;
    ctx.drawImage(nguon, 0, 0, w, h);
    const p = ctx.getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = p[j] * 0.299 + p[j + 1] * 0.587 + p[j + 2] * 0.114;
    // Ảnh xám đã làm mờ 0..3 lần (tính 1 lần); thử cả ảnh trước, rồi tới ô lớn, ô vừa, ô nhỏ; mỗi vùng thử đủ 4 mức mờ
    const gs = [g];
    for (let lan = 1; lan <= 3; lan++) gs.push(mo(gs[lan - 1], w, h));
    const ngan = Math.min(w, h);
    const nhom = [[[0, 0, w, h]], ...[1, 0.6, 0.4].map((f) => oVuong(w, h, Math.round(ngan * f)))];
    for (const vung of nhom) {
      for (const v of vung) {
        if (Date.now() > het) return null;
        for (let lan = 0; lan <= 3; lan++) {
          for (const { d, cw, ch } of cat(gs[lan], w, v, lan ? 2.5 : 1)) {
            const r = window.jsQR(d, cw, ch, { inversionAttempts: 'attemptBoth' });
            if (r && r.data) return r.data;
          }
        }
      }
    }
    return null;
  };
})();
