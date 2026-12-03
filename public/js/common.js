// Tiện ích dùng chung cho mọi trang
const App = {
  get xn() {
    return new URLSearchParams(location.search).get('xn') || localStorage.getItem('xn') || '';
  },
  // Ghi cả localStorage lẫn ?xn= trên URL (getter ưu tiên URL, nên phải đổi theo, nếu không đổi xí nghiệp sẽ không có tác dụng)
  set xn(v) {
    localStorage.setItem('xn', v);
    const u = new URL(location.href);
    if (u.searchParams.get('xn') !== v) { u.searchParams.set('xn', v); history.replaceState(null, '', u); }
  },

  // ?khoa=1 (hoặc true): link gửi cho người dùng thường (tablet ở chuyền): ẩn link điều hướng, khóa chọn xí nghiệp / tổ
  get khoa() { return /^(1|true)$/i.test(new URLSearchParams(location.search).get('khoa') || ''); },

  async api(path, params = {}) {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`/api/${path}${qs ? '?' + qs : ''}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || res.statusText);
    return data;
  },

  // Gắn header: tên ứng dụng, đường dẫn, chọn xí nghiệp
  async header(crumbs = [], onXnChange) {
    const h = document.createElement('header');
    h.innerHTML = `
      ${App.khoa ? '' : '<button type="button" class="nut-menu" id="nutMenu" title="Danh mục" aria-label="Danh mục">☰</button>'}
      ${App.khoa ? '<span class="brand">DVT Giám sát</span>' : '<a class="brand" href="/">DVT Giám sát</a>'}
      <div class="crumbs">${(App.khoa ? crumbs.slice(-1) : crumbs).map(([t, u]) => (u && !App.khoa ? `<a href="${u}">${t}</a>` : t)).join(' › ')}</div>
      <span id="mock"></span>
      <label>Xí nghiệp: <select id="xnSelect"></select></label>`;
    document.body.prepend(h);
    const f = document.createElement('footer');
    f.className = 'chan-trang';
    f.innerHTML = 'Author Nguyễn Vĩnh Thịnh - Phòng IT - Dovitec <span id="demTuongTac"></span>';
    TuongTac.veDem();
    document.body.appendChild(f);
    const sel = h.querySelector('#xnSelect');
    const [list, status] = await Promise.all([App.api('xi-nghiep'), App.api('status')]);
    if (status.mock) h.querySelector('#mock').innerHTML = '<span class="mock-badge">Dữ liệu mẫu</span>';
    sel.innerHTML = list.map((x) => `<option value="${x.ma}">${x.ten}</option>`).join('');
    if (!list.some((x) => x.ma === App.xn) && list.length) App.xn = list[0].ma;
    sel.value = App.xn;
    App.xn = sel.value;
    sel.onchange = () => { App.xn = sel.value; onXnChange && onXnChange(sel.value); };
    if (App.khoa) { sel.disabled = true; sel.title = 'Đã khóa theo link'; } else App.ganMenu(h.querySelector('#nutMenu'));
    return sel.value;
  },

  // Danh mục nút ☰: thẻ lớn và chức năng bên trong (tab mở bằng #tab=<data-tab>)
  MENU: [
    { icon: '<svg class="menu-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><rect x="8" y="8" width="3" height="3"/><rect x="13" y="8" width="3" height="3"/><rect x="8" y="13" width="3" height="3"/><path d="M13 13h3v3"/></svg>', title: 'Quét tem QR', url: '/role/quet-tem.html' },
    { icon: '🏠', title: 'Trang chính', url: '/' },
    { icon: '🧵', title: 'Tổ trưởng chuyền may', url: '/role/may.html', con: [['Đang hoạt động', '#tab=dang'], ['Đã hoàn thành', '#tab=xong']] },
    { icon: '🔍', title: 'Tổ trưởng QC', url: '/role/qc.html', con: [['Theo tổ', '#tab=tabTo'], ['Kế hoạch hôm nay', '#tab=tabKH']] },
    { icon: '📈', title: 'Tổ trưởng LEAN', url: '/lean/', con: [
      ['Kế hoạch phân bổ', '/lean/ke-hoach.html'], ['· Theo size', '/lean/ke-hoach.html#tab=tabSize'],
      ['Tình hình đặt BTP', '/lean/dat-btp.html'], ['· Chi tiết đặt BTP', '/lean/dat-btp.html#tab=tabChiTiet'],
      ['Nhập xuất tồn BTP cắt', '/lean/btp-cat.html'], ['Mã hàng, LĐ, SOT', '/lean/sot.html']] },
    { icon: '⚠️', title: 'Cảnh báo tuân thủ', url: '/role/tuan-thu.html' },
    { icon: '📋', title: 'Báo cáo may ra', url: '/role/may-ra.html' },
  ],
  ganMenu(nut) {
    if (!nut) return;
    const lk = (u) => { const [duong, hash = ''] = u.split('#'); return `${duong}?xn=${encodeURIComponent(App.xn)}${hash ? `#${hash}` : ''}`; };
    const hien = location.pathname.replace(/index\.html$/, '');
    const ve = () => App.MENU.map((m) => {
      const goc = m.url.startsWith('#') ? '' : m.url;
      return `<div class="menu-nhom"><a class="menu-the${hien === m.url ? ' dang' : ''}" href="${lk(m.url)}">${m.icon} ${m.title}</a>
        ${(m.con || []).map(([t, u]) => `<a class="menu-con${hien === (u.startsWith('#') ? m.url : u.split('#')[0]) && !u.includes('#') ? ' dang' : ''}" href="${lk(u.startsWith('#') ? m.url + u : u)}">${t}</a>`).join('')}</div>`;
    }).join('');
    const nen = document.createElement('div'); nen.className = 'menu-nen'; nen.hidden = true;
    const ngan = document.createElement('nav'); ngan.className = 'menu-ngan'; ngan.hidden = true;
    document.body.append(nen, ngan);
    const dong = () => { nen.hidden = ngan.hidden = true; };
    nut.onclick = () => { ngan.innerHTML = `<div class="menu-dau">DVT Giám sát <button type="button" class="menu-dong" aria-label="Đóng">✕</button></div>${ve()}`; ngan.querySelector('.menu-dong').onclick = dong; nen.hidden = ngan.hidden = false; };
    nen.onclick = dong;
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dong(); });
    // Link cùng trang chỉ đổi #tab: bấm tab tương ứng
    ngan.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a) return;
      if (a.pathname === location.pathname && a.hash) { dong(); setTimeout(App.moTabHash, 0); }
    });
  },
  moTabHash() {
    const m = /tab=([\w-]+)/.exec(location.hash);
    const b = m && document.querySelector(`.tabs button[data-tab="${m[1]}"]`);
    if (b) b.click();
  },

  num: (v) => (v == null ? '' : Number(v).toLocaleString('vi-VN')),
  date: (v) => (v ? new Date(v).toLocaleDateString('vi-VN') : ''),
  datetime: (v) => (v ? new Date(v).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : ''),
  pct: (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-'),
  pctTag: (a, b) => {
    if (!b) return '<span class="tag">-</span>';
    const p = (a / b) * 100;
    return `<span class="tag ${p >= 100 ? 'ok' : p >= 85 ? 'warn' : 'bad'}">${p.toFixed(0)}%</span>`;
  },
  // Ô số liệu: cards(el, [{ label, value, sub }])
  cards(el, items) {
    el.innerHTML = items.map((c) => `<div class="card"><div class="label">${c.label}</div><div class="value">${c.value}</div>${c.sub ? `<div class="sub">${c.sub}</div>` : ''}</div>`).join('');
  },
  // Ngày theo giờ máy người xem (YYYY-MM-DD)
  ymd: (v) => { const d = new Date(v); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); },
  // So sánh size: theo STT trên phiếu điều tiết (thuTuSize) nếu cả 2 có; không thì theo bậc size chuẩn
  // (XS < S < M < L < XL < 2XL..., lấy phần chữ cuối như 'UK 6-8 / EU S' -> S), rồi theo số, rồi theo chữ.
  sizeRank: (s) => {
    const R = { XXXS: 1, '3XS': 1, XXS: 2, '2XS': 2, XS: 3, S: 4, M: 5, L: 6, XL: 7, XXL: 8, '2XL': 8, XXXL: 9, '3XL': 9, '4XL': 10, '5XL': 11, '6XL': 12 };
    const tokens = String(s ?? '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).reverse();
    const t = tokens.find((x) => R[x]);
    return t ? R[t] : null;
  },
  sizeCmp: (a, b) => {
    if (a.thuTuSize != null && b.thuTuSize != null && a.thuTuSize !== b.thuTuSize) return a.thuTuSize - b.thuTuSize;
    const ra = App.sizeRank(a.size), rb = App.sizeRank(b.size);
    if (ra != null && rb != null && ra !== rb) return ra - rb;
    if ((ra == null) !== (rb == null)) return ra == null ? 1 : -1;
    return String(a.size).localeCompare(String(b.size), undefined, { numeric: true });
  },
  today: () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); },
  esc: (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),

  // Vẽ bảng. cols: [{ key, label, type: 'num'|'date'|'datetime', render(row), sum, value(row), total(rows) }]
  // sum: cộng cột (theo value(row) nếu có); total(rows): HTML tự tính cho ô tổng.
  // footer: dòng tổng hiện ngay dưới tiêu đề và ở cuối bảng (tính trên các dòng đang hiện).
  // filter (mặc định bật, filter: false để tắt): mỗi cột có nút ▾ để lọc giá trị / sắp xếp như Excel. Bộ lọc giữ nguyên khi vẽ lại cùng bảng.
  // chonCot: 'khóa' -> nút chọn cột hiển thị, nhớ theo máy (cột có an: true mặc định ẩn).
  // coDinh: số cột đầu đứng yên khi cuộn ngang. onData(data): gọi lại với các dòng đang hiện sau khi lọc.
  table(el, cols, rows, opts = {}) {
    el._tbl = { cols, rows, opts };
    if (!el._loc || el._loc.cols !== cols.map((c) => c.key).join('|')) el._loc = { cols: cols.map((c) => c.key).join('|'), an: {}, sort: null };
    if (opts.chonCot && !el._hien) {
      let luu = null;
      try { luu = JSON.parse(localStorage.getItem(`cot:${opts.chonCot}`)); } catch (e) { /* bỏ qua */ }
      el._hien = new Set(luu || cols.filter((c) => !c.an).map((c) => c.key));
      // Cột mới thêm sau khi người dùng đã lưu chọn cột: vẫn hiện (cotBiet = các cột đã có lúc trước; bản cũ chưa lưu thì dựa vào moi: true)
      let biet = null;
      try { biet = JSON.parse(localStorage.getItem(`cotBiet:${opts.chonCot}`)); } catch (e) { /* bỏ qua */ }
      if (luu) cols.filter((c) => !c.an && (biet ? !biet.includes(c.key) : c.moi)).forEach((c) => el._hien.add(c.key));
      try { localStorage.setItem(`cotBiet:${opts.chonCot}`, JSON.stringify(cols.map((c) => c.key))); } catch (e) { /* bỏ qua */ }
    }
    App._veBang(el);
  },

  // Chữ hiển thị của 1 ô (dùng cho bộ lọc)
  _chu(c, r) {
    if (c.type === 'num') return App.num(c.value ? c.value(r) : r[c.key]);
    if (c.type === 'date') return App.date(r[c.key]);
    if (c.type === 'datetime') return App.datetime(r[c.key]);
    if (c.render) { const d = document.createElement('div'); d.innerHTML = c.render(r); return d.textContent; }
    return String(r[c.key] ?? '');
  },

  _veBang(el) {
    const { cols: tatCaCot, rows, opts: { onClick, empty = 'Không có dữ liệu', footer, filter = true, maxRows, chonCot, coDinh, onData, nhom, gon } } = el._tbl;
    if (!rows.length) { el.innerHTML = `<div class="empty">${empty}</div>`; if (onData) onData([]); return; }
    // Bộ lọc giữ theo vị trí trong tatCaCot; cols chỉ gồm các cột đang hiện
    const viTri = new Map(tatCaCot.map((c, i) => [c, i]));
    const cols = el._hien ? tatCaCot.filter((c) => el._hien.has(c.key)) : tatCaCot;
    const loc = el._loc;
    let data = rows.filter((r) => tatCaCot.every((c, i) => !loc.an[i] || !loc.an[i].has(App._chu(c, r))));
    if (loc.sort) {
      const c = tatCaCot[loc.sort.i];
      const v = (r) => (c.value ? c.value(r) : r[c.key]);
      const cmp = c.type === 'num' ? (a, b) => Number(v(a) || 0) - Number(v(b) || 0)
        : (c.type === 'date' || c.type === 'datetime') ? (a, b) => new Date(v(a) || 0) - new Date(v(b) || 0)
          : (a, b) => App._chu(c, a).localeCompare(App._chu(c, b), 'vi', { numeric: true });
      data = [...data].sort((a, b) => cmp(a, b) * loc.sort.dir);
    }
    // nhom: { key: (r) => khóa nhóm, label: (khóa, các dòng) => html }: gom dòng theo nhóm (giữ thứ tự sắp trong nhóm), thêm dòng đầu nhóm có tổng con
    if (nhom) {
      const thuTu = new Map();
      data.forEach((r) => { const k = String(nhom.key(r)); if (!thuTu.has(k)) thuTu.set(k, thuTu.size); });
      const soSanh = nhom.sort || ((a, b) => thuTu.get(a) - thuTu.get(b));
      data = data.map((r, i) => [r, i]).sort(([a, i], [b, j]) => soSanh(String(nhom.key(a)), String(nhom.key(b))) || i - j).map(([r]) => r);
    }
    const cell = (c, r) => {
      if (c.render) return c.render(r);
      if (c.type === 'num') return App.num(r[c.key]);
      if (c.type === 'date') return App.date(r[c.key]);
      if (c.type === 'datetime') return App.datetime(r[c.key]);
      return App.esc(r[c.key]);
    };
    const dangLoc = Object.values(loc.an).some((x) => x && x.size);
    let totalRow = '';
    if (footer) {
      totalRow = `<tr class="total-row">${cols.map((c, i) => {
        if (c.total) return `<th class="${c.type === 'num' ? 'num' : ''}">${c.total(data)}</th>`;
        if (c.sum) return `<th class="num">${App.num(data.reduce((s, r) => s + Number((c.value ? c.value(r) : r[c.key]) || 0), 0))}</th>`;
        return i === 0 ? `<th title="${App.num(data.length)} dòng">Tổng${dangLoc ? ` <span class="loc-dem">(${App.num(data.length)}/${App.num(rows.length)} dòng)</span>` : ''}</th>` : '<th></th>';
      }).join('')}</tr>`;
    }
    const head = cols.map((c) => {
      const i = viTri.get(c);
      const nut = filter ? `<button class="loc-nut${(loc.an[i] && loc.an[i].size) || (loc.sort && loc.sort.i === i) ? ' on' : ''}" data-c="${i}" title="Lọc / sắp xếp">${loc.sort && loc.sort.i === i ? (loc.sort.dir > 0 ? '▲' : '▼') : '▾'}</button>` : '';
      return `<th class="${c.type === 'num' ? 'num' : ''}">${c.label}${nut}</th>`;
    }).join('');
    const theoNhom = new Map();
    if (nhom) data.forEach((r) => { const k = String(nhom.key(r)); (theoNhom.get(k) || theoNhom.set(k, []).get(k)).push(r); });
    const dauNhom = (r, i) => {
      if (!nhom) return '';
      const k = String(nhom.key(r));
      if (i > 0 && String(nhom.key(data[i - 1])) === k) return '';
      const rs = theoNhom.get(k);
      return `<tr class="nhom-dong">${cols.map((c, j) => {
        if (c.total) return `<td class="${c.type === 'num' ? 'num' : ''}">${c.total(rs)}</td>`;
        if (c.sum) return `<td class="num">${App.num(rs.reduce((s2, x) => s2 + Number((c.value ? c.value(x) : x[c.key]) || 0), 0))}</td>`;
        return j === 0 ? `<td>${nhom.label ? nhom.label(k, rs) : App.esc(k)}</td>` : '<td></td>';
      }).join('')}</tr>`;
    };
    const dangAn = tatCaCot.length - cols.length;
    const thanhCot = chonCot ? `<div class="thanh-bang"><button class="nut-cot">Cột hiển thị (${cols.length}/${tatCaCot.length}) ▾</button>${dangAn ? `<span class="loc-dem">${dangAn} cột đang ẩn</span>` : ''}</div>` : '';
    el.innerHTML = `${thanhCot}<div class="table-wrap"><table${gon ? ' class="bang-gon"' : ''}>
      <thead><tr>${head}</tr>${totalRow}</thead>
      <tbody>${data.length ? (maxRows ? data.slice(0, maxRows) : data).map((r, i) => `${dauNhom(r, i)}<tr data-i="${i}" class="${onClick ? 'clickable' : ''}">${cols.map((c) => `<td class="${c.type === 'num' ? 'num' : ''}">${cell(c, r)}</td>`).join('')}</tr>`).join('')
        : `<tr><td colspan="${cols.length}" class="empty">Không có dòng nào khớp bộ lọc</td></tr>`}
      ${maxRows && data.length > maxRows ? `<tr><td colspan="${cols.length}" class="empty">Đang hiện ${App.num(maxRows)} / ${App.num(data.length)} dòng. Lọc cột để thu hẹp; dòng Tổng vẫn tính đủ ${App.num(data.length)} dòng.</td></tr>` : ''}</tbody>
      ${totalRow ? `<tfoot>${totalRow}</tfoot>` : ''}</table></div>`;
    if (onClick) {
      el.querySelectorAll('tbody tr[data-i]').forEach((tr) => tr.addEventListener('click', () => {
        el.querySelectorAll('tr.selected').forEach((x) => x.classList.remove('selected'));
        tr.classList.add('selected');
        onClick(data[tr.dataset.i]);
      }));
    }
    const th = el.querySelector('thead tr:first-child th');
    if (th) el.style.setProperty('--th-cao', `${th.offsetHeight}px`);
    if (coDinh) {
      const ths = [...el.querySelectorAll('thead tr:first-child th')].slice(0, coDinh);
      let trai = 0;
      ths.forEach((h, k) => {
        el.querySelectorAll(`tr > :nth-child(${k + 1})`).forEach((o) => { o.classList.add('co-dinh'); o.style.left = `${trai}px`; });
        trai += h.offsetWidth;
      });
    }
    if (chonCot) el.querySelector('.nut-cot').onclick = (e) => { e.stopPropagation(); App._moCot(el, e.target); };
    if (onData) onData(data);
    el.querySelectorAll('.loc-nut').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); App._moLoc(el, Number(b.dataset.c), b); }));
  },

  // Hộp chọn cột hiển thị
  _moCot(el, nut) {
    document.querySelectorAll('.loc-hop').forEach((x) => x.remove());
    const { cols, opts } = el._tbl;
    const hop = document.createElement('div');
    hop.className = 'loc-hop';
    hop.innerHTML = `<div class="loc-ds" style="max-height:360px">${cols.map((c) => `<label><input type="checkbox" value="${c.key}"${el._hien.has(c.key) ? ' checked' : ''}> ${c.label}</label>`).join('')}</div>
      <div class="loc-cuoi"><button class="phu" data-md>Mặc định</button><button data-ok>OK</button></div>`;
    document.body.appendChild(hop);
    const r = nut.getBoundingClientRect();
    hop.style.top = `${r.bottom + window.scrollY + 4}px`;
    hop.style.left = `${r.left + window.scrollX}px`;
    const dong = () => { hop.remove(); document.removeEventListener('mousedown', ngoai); };
    const ngoai = (e) => { if (!hop.contains(e.target)) dong(); };
    setTimeout(() => document.addEventListener('mousedown', ngoai));
    const luu = (keys) => {
      el._hien = new Set(keys);
      try { localStorage.setItem(`cot:${opts.chonCot}`, JSON.stringify(keys)); } catch (e) { /* bỏ qua */ }
      dong(); App._veBang(el);
    };
    hop.querySelector('[data-ok]').onclick = () => luu([...hop.querySelectorAll('input:checked')].map((x) => x.value));
    hop.querySelector('[data-md]').onclick = () => {
      try { localStorage.removeItem(`cot:${opts.chonCot}`); } catch (e) { /* bỏ qua */ }
      el._hien = new Set(cols.filter((c) => !c.an).map((c) => c.key));
      dong(); App._veBang(el);
    };
  },

  // Hộp lọc kiểu Excel cho cột i. Danh sách giá trị chỉ vẽ tối đa 500 dòng khớp ô tìm.
  _moLoc(el, i, nut) {
    document.querySelectorAll('.loc-hop').forEach((x) => x.remove());
    const { cols, rows } = el._tbl;
    const c = cols[i];
    const loc = el._loc;
    const giaTri = [...new Set(rows.map((r) => App._chu(c, r)))];
    const so = (x) => Number(x.replace(/\./g, '').replace(',', '.') || 0);
    giaTri.sort(c.type === 'num' ? (a, b) => so(a) - so(b) : (a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    const bo = new Set(loc.an[i] || []); // giá trị bị bỏ tick
    const hop = document.createElement('div');
    hop.className = 'loc-hop';
    hop.innerHTML = `
      <button data-s="1">Sắp xếp tăng dần</button><button data-s="-1">Sắp xếp giảm dần</button>
      <input class="loc-tim" placeholder="Tìm…">
      <label class="loc-all"><input type="checkbox"> (Chọn tất cả)</label>
      <div class="loc-ds"></div>
      <div class="loc-cuoi"><button class="phu" data-x>Xóa lọc</button><button data-ok>OK</button></div>`;
    document.body.appendChild(hop);
    const r = nut.getBoundingClientRect();
    hop.style.top = `${r.bottom + window.scrollY + 4}px`;
    hop.style.left = `${Math.max(8, Math.min(r.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - hop.offsetWidth - 8))}px`;
    const ds = hop.querySelector('.loc-ds');
    const all = hop.querySelector('.loc-all input');
    const tim = hop.querySelector('.loc-tim');
    let khop = giaTri;
    const capNhatAll = () => {
      const chon = khop.filter((v) => !bo.has(v)).length;
      all.checked = chon === khop.length; all.indeterminate = chon > 0 && chon < khop.length;
    };
    const ve = () => {
      const q = tim.value.trim().toLowerCase();
      khop = q ? giaTri.filter((v) => v.toLowerCase().includes(q)) : giaTri;
      ds.innerHTML = khop.slice(0, 500).map((v, k) => `<label><input type="checkbox" data-k="${k}"${bo.has(v) ? '' : ' checked'}> ${App.esc(v === '' ? '(Trống)' : v)}</label>`).join('')
        + (khop.length > 500 ? `<div class="loc-them">… còn ${App.num(khop.length - 500)} giá trị, gõ thêm để tìm</div>` : '');
      ds.querySelectorAll('input').forEach((b) => (b.onchange = () => { const v = khop[b.dataset.k]; if (b.checked) bo.delete(v); else bo.add(v); capNhatAll(); }));
      capNhatAll();
    };
    all.onchange = () => { khop.forEach((v) => (all.checked ? bo.delete(v) : bo.add(v))); ve(); };
    // Gõ tìm rồi OK: chỉ giữ các giá trị khớp (như Excel)
    tim.oninput = ve;
    ve();
    tim.focus();
    const dong = () => { hop.remove(); document.removeEventListener('mousedown', ngoai); };
    const ngoai = (e) => { if (!hop.contains(e.target)) dong(); };
    setTimeout(() => document.addEventListener('mousedown', ngoai));
    hop.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { loc.sort = { i, dir: Number(b.dataset.s) }; dong(); App._veBang(el); }));
    hop.querySelector('[data-x]').onclick = () => { delete loc.an[i]; if (loc.sort && loc.sort.i === i) loc.sort = null; dong(); App._veBang(el); };
    hop.querySelector('[data-ok]').onclick = () => {
      if (tim.value.trim()) { const k = new Set(khop); giaTri.forEach((v) => { if (!k.has(v)) bo.add(v); }); }
      if (bo.size) loc.an[i] = bo; else delete loc.an[i];
      dong(); App._veBang(el);
    };
    tim.onkeydown = (e) => { if (e.key === 'Enter') hop.querySelector('[data-ok]').click(); if (e.key === 'Escape') dong(); };
  },

  loading(el) { el.innerHTML = '<div class="empty">Đang tải…</div>'; },
  error(el, err) { el.innerHTML = `<div class="empty" style="color:var(--bad)">Lỗi: ${App.esc(err.message)}</div>`; },
};

// Đếm lượt tương tác: mỗi lần mở trang, bấm (nút, liên kết, tab, dòng bảng...) hoặc đổi bộ lọc là 1 lượt.
// Gom các lượt và gửi về /api/tuong-tac (lưu SQLite trên máy chủ); số đếm hiện ở chân trang.
const TuongTac = {
  hang: [],
  dem: null,
  hen: null,
  them(loai, chiTiet) {
    this.hang.push({ trang: location.pathname, loai, chiTiet: chiTiet ? String(chiTiet).replace(/\s+/g, ' ').trim().slice(0, 200) : null, xn: App.xn || null });
    if (this.dem) { this.dem.tong += 1; this.dem.homNay += 1; this.ve(); }
    clearTimeout(this.hen);
    this.hen = setTimeout(() => this.gui(), 1000);
  },
  gui(dongTrang) {
    if (!this.hang.length) return;
    const ds = this.hang.splice(0);
    const body = JSON.stringify(ds);
    if (dongTrang && navigator.sendBeacon) { navigator.sendBeacon('/api/tuong-tac', new Blob([body], { type: 'text/plain' })); return; }
    fetch('/api/tuong-tac', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, keepalive: true })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && !this.hang.length) { this.dem = d; this.ve(); } }).catch(() => {});
  },
  ve() {
    const el = document.getElementById('demTuongTac');
    if (el && this.dem) el.textContent = `· Lượt tương tác: ${App.num(this.dem.tong)} (hôm nay ${App.num(this.dem.homNay)})`;
  },
  veDem() {
    fetch('/api/tuong-tac/dem').then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d) return;
      this.dem = { tong: d.tong + this.hang.length, homNay: d.homNay + this.hang.length };
      this.ve();
    }).catch(() => {});
  },
  ten(el) {
    return el.id || el.dataset.tab || el.getAttribute('aria-label') || el.title || el.textContent || el.tagName;
  },
};
TuongTac.them('xem', document.title);
document.addEventListener('click', (e) => {
  // select / ô nhập tính khi đổi giá trị (change), không tính lúc bấm vào
  const el = e.target.closest('a, button, summary, label, tr, [data-tab], [onclick], .clickable, .the-po, .nut');
  if (!el || el.closest('select, input, textarea')) return;
  TuongTac.them('bam', `${el.tagName.toLowerCase()}: ${TuongTac.ten(el)}`);
}, true);
document.addEventListener('change', (e) => {
  const el = e.target;
  if (!el.matches('select, input, textarea')) return;
  TuongTac.them('doi', `${el.id || el.name || el.tagName.toLowerCase()} = ${el.type === 'checkbox' ? el.checked : el.value}`);
}, true);
window.addEventListener('pagehide', () => TuongTac.gui(true));

// Mở tab theo #tab=... (link từ danh mục ☰)
window.addEventListener('load', () => setTimeout(App.moTabHash, 300));
window.addEventListener('hashchange', () => App.moTabHash());
