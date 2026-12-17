/* ============================================================
   SIM KGB — Modul Tabel Gaji (js/gaji.js)
   1) Halaman "Tabel Gaji" (PNS: PP 5/2024 · PPPK: Perpres 11/2024). ASN: lihat saja. Admin: ubah, impor Excel.
   2) Integrasi formulir usulan ASN: golongan + masa kerja lama → masa kerja baru, golongan baru, gaji pokok baru TERISI OTOMATIS.
   3) Info Tabel Gaji pada jendela detail usulan.
   Tidak mengubah kode inti: menyuntikkan blok ke formulir lewat MutationObserver dan satu pengait (KGB_HOOK_FORM).
   ============================================================ */
(function () {
'use strict';
const K = window.KGB; if (!K) return;
const { S, api, esc, toast, openModal, closeModal, mHead, empty, debounce, ACT, $, $$, store, jparse, tgl, rp, saveBlob, isAdmin } = K;

const PNS_GOL = ['I/a', 'I/b', 'I/c', 'I/d', 'II/a', 'II/b', 'II/c', 'II/d', 'III/a', 'III/b', 'III/c', 'III/d', 'IV/a', 'IV/b', 'IV/c', 'IV/d', 'IV/e'];
const PPPK_GOL = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII'];
const GOL = { PNS: PNS_GOL, PPPK: PPPK_GOL };
const NAMA_JENIS = { PNS: 'Pegawai Negeri Sipil (PNS)', PPPK: 'PPPK' };
const LANGKAH = 2;

// ───────────────────────── Data & logika (cermin dari backend) ─────────────────────────
const G = { rows: [], ver: '', idx: {}, ts: 0, muat: false, siap: false, pendengar: [] };
function indeks() {
  const idx = {};
  G.rows.forEach(r => { if (r[6] !== 'Aktif') return; const J = idx[r[0]] = idx[r[0]] || {}, R = J[r[4]] = J[r[4]] || { berlaku: r[5], gol: {} }; (R.gol[r[1]] = R.gol[r[1]] || []).push([r[2], r[3]]); });
  Object.keys(idx).forEach(j => Object.keys(idx[j]).forEach(rg => Object.keys(idx[j][rg].gol).forEach(g => idx[j][rg].gol[g].sort((a, b) => a[0] - b[0]))));
  G.idx = idx; G.siap = G.rows.length > 0;
}
function normGol(jenis, g) {
  g = String(g == null ? '' : g).replace(/\s+/g, ''); let r = '';
  if (jenis === 'PNS') { const m = g.match(/^([IViv]+)\/([A-Ea-e])$/); if (m) r = m[1].toUpperCase() + '/' + m[2].toLowerCase(); }
  else if (jenis === 'PPPK') { const m = g.match(/^([IVXivx]+)$/); if (m) r = m[1].toUpperCase(); }
  return (GOL[jenis] || []).indexOf(r) > -1 ? r : '';
}
function jenisDariGol(g) { g = String(g || '').replace(/\s+/g, ''); if (/\//.test(g)) return normGol('PNS', g) ? 'PNS' : ''; return normGol('PPPK', g) ? 'PPPK' : ''; }
function regulasi(jenis, tanggal) {
  const regs = G.idx[jenis] || {}; let best = null;
  Object.keys(regs).forEach(k => { const b = regs[k].berlaku || ''; if (tanggal && b > tanggal) return; if (best === null || b > regs[best].berlaku) best = k; });
  return best === null ? null : { nama: best, berlaku: regs[best].berlaku, gol: regs[best].gol };
}
function cari(rows, mkg) {
  if (!rows || !rows.length) return null; let pilih = null;
  for (let i = 0; i < rows.length; i++) { if (rows[i][0] <= mkg) pilih = rows[i]; else break; }
  if (!pilih) return { gaji: rows[0][1], mkg: rows[0][0], status: 'dibawah' };
  if (pilih[0] === mkg) return { gaji: pilih[1], mkg: pilih[0], status: 'tepat' };
  return { gaji: pilih[1], mkg: pilih[0], status: mkg > rows[rows.length - 1][0] ? 'melebihi' : 'dibulatkan' };
}
function hitung(p) {
  const golB = p.golBaru || p.golLama, reg = regulasi(p.jenis, p.tmtBaru);
  if (!reg) return { ok: false, alasan: 'Tabel gaji ' + p.jenis + ' untuk TMT ' + (p.tmtBaru ? tgl(p.tmtBaru) : '—') + ' belum tersedia.' };
  const rows = reg.gol[golB]; if (!rows) return { ok: false, alasan: 'Golongan ' + golB + ' tidak ada pada tabel ' + reg.nama + '.' };
  const mkgBaru = p.mkgLamaTh + LANGKAH, c = cari(rows, mkgBaru);
  return { ok: true, regulasi: reg.nama, berlaku: reg.berlaku, golBaru: golB, mkgBaruTh: mkgBaru, mkgBaruBl: p.mkgLamaBl || 0, gajiBaru: c.gaji, baris: c.mkg, status: c.status };
}
function catatan(h) {
  return h.status === 'dibulatkan' ? 'MKG ' + h.mkgBaruTh + ' tidak punya baris sendiri pada tabel; dipakai baris MKG ' + h.baris + '.'
    : h.status === 'melebihi' ? 'Melebihi MKG tertinggi golongan ini (' + h.baris + '); dipakai gaji pokok tertinggi.'
    : h.status === 'dibawah' ? 'MKG di bawah baris terendah golongan ini (' + h.baris + '); dipakai baris terendah.' : '';
}

// ───────────────────────── Muat / cache lokal (buka instan, sinkron latar belakang) ─────────────────────────
const simpanLokal = () => store.set('kgb_gaji', JSON.stringify({ ver: G.ver, rows: G.rows }));
function pulihkan() { const d = jparse(store.get('kgb_gaji')); if (d && Array.isArray(d.rows) && d.rows.length) { G.rows = d.rows; G.ver = d.ver || ''; indeks(); } }
function beritahu() { G.pendengar.forEach(f => { try { f(); } catch (e) { /* abaikan */ } }); }
function muat(paksa) {
  if (!S.token || G.muat || (!paksa && Date.now() - G.ts < 30000)) return Promise.resolve();
  G.muat = true;
  return api('apiGajiTabel', S.token, G.ver).then(r => {
    if (!r.data.sama) { G.rows = r.data.rows; G.ver = r.data.ver; indeks(); simpanLokal(); }
    G.ts = Date.now(); beritahu();
  }).catch(e => { G.galat = e.message; if (!G.siap && S.page === 'gaji' && $('#gjMx')) $('#gjMx').innerHTML = '<div class="alert warn-a" style="margin:18px"><i class="bi bi-exclamation-triangle"></i><span>' + esc(e.message) + ' — pastikan berkas backend <b>Gaji.gs</b> dan <b>GajiData.gs</b> sudah ditempel dan dideploy versi baru.</span></div>'; })
    .then(() => { G.muat = false; });
}
pulihkan();
// ═════════════════════ HALAMAN TABEL GAJI ═════════════════════
const P = { jenis: 'PNS', reg: '', tanda: null };
function regsUntuk(jenis) { return Object.keys(G.idx[jenis] || {}).sort((a, b) => String(G.idx[jenis][b].berlaku).localeCompare(String(G.idx[jenis][a].berlaku))); }
function render() {
  const sec = $('#p-gaji');
  if (!sec.dataset.ready) {
    sec.dataset.ready = '1';
    sec.innerHTML = '<div class="page-head"><div><h1>Tabel Gaji</h1><p class="muted sm">Daftar gaji pokok sesuai peraturan yang berlaku. Dipakai untuk mengisi otomatis formulir usulan KGB.</p></div><div class="head-actions" id="gjAksi"></div></div>' +
      '<div class="card"><div class="card-head"><div class="seg" role="group" aria-label="Jenis ASN" id="gjJenis"></div><div id="gjReg" class="sm muted"></div></div>' +
      '<div class="toolbar" style="border-top:0" id="gjCekBar"></div><div id="gjMx"></div><p class="hint" style="padding:12px 18px" id="gjCatatan"></p></div>';
  }
  isi(); muat(false);
}
function isi() {
  const admin = isAdmin(), cg0 = $('#gjCg') ? $('#gjCg').value : '', cm0 = $('#gjCm') ? $('#gjCm').value : '';      // simpan isian cek cepat agar tidak hilang saat tampilan disegarkan
  $('#gjJenis').innerHTML = ['PNS', 'PPPK'].map(j => '<button type="button" aria-pressed="' + (P.jenis === j) + '" data-act="gjJenis" data-j="' + j + '">' + j + '</button>').join('');
  $('#gjAksi').innerHTML = (admin ? '<button class="btn btn-primary btn-sm" data-act="gjTambah"><i class="bi bi-plus-lg"></i> Tambah baris</button><button class="btn btn-secondary btn-sm" data-act="gjImpor"><i class="bi bi-upload"></i> Impor Excel</button><button class="btn btn-secondary btn-sm" data-act="gjResmi"><i class="bi bi-patch-check"></i> Data resmi</button>' : '') +
    '<button class="btn btn-secondary btn-sm" data-act="gjUnduh"><i class="bi bi-download"></i> Unduh Excel</button>';
  const regs = regsUntuk(P.jenis); if (!P.reg || regs.indexOf(P.reg) < 0) P.reg = regs[0] || '';
  const R = G.idx[P.jenis] && G.idx[P.jenis][P.reg];
  $('#gjReg').innerHTML = regs.length ? (regs.length > 1 ? '<select id="gjRegSel" class="select" aria-label="Peraturan" style="min-height:40px;width:auto">' + regs.map(r => '<option' + (r === P.reg ? ' selected' : '') + '>' + esc(r) + '</option>').join('') + '</select> ' : '<b>' + esc(P.reg) + '</b> ') + '• berlaku mulai ' + tgl(R ? R.berlaku : '') : '';
  const sel = $('#gjRegSel'); if (sel) sel.onchange = e => { P.reg = e.target.value; isi(); };
  // cek cepat
  const gols = GOL[P.jenis].filter(g => R && R.gol[g]);
  $('#gjCekBar').innerHTML = '<span class="lbl">Cek cepat</span><select id="gjCg" class="select" aria-label="Golongan">' + gols.map(g => '<option>' + g + '</option>').join('') + '</select><input id="gjCm" class="input" type="number" min="0" max="40" inputmode="numeric" placeholder="MKG (tahun)" aria-label="Masa kerja golongan (tahun)" style="max-width:170px"><div id="gjCh" class="sm" aria-live="polite" style="flex:1 1 220px"></div>';
  const cek = () => { const g = $('#gjCg').value, m = $('#gjCm').value; $$('#gjMx td.tanda').forEach(x => x.classList.remove('tanda')); if (!R || m === '') { $('#gjCh').textContent = ''; return; } const c = cari(R.gol[g], Number(m)); if (!c) { $('#gjCh').textContent = ''; return; }
    $('#gjCh').innerHTML = '<b>' + rp(c.gaji) + '</b> <span class="muted">Golongan ' + g + ', MKG ' + c.mkg + (c.status === 'tepat' ? '' : ' (' + (c.status === 'dibulatkan' ? 'dibulatkan ke bawah' : c.status === 'melebihi' ? 'di atas MKG tertinggi' : 'di bawah MKG terendah') + ')') + '</span>';
    const td = $('#gjMx td[data-g="' + g + '"][data-m="' + c.mkg + '"]'); if (td) { td.classList.add('tanda'); td.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } };
  if (cg0 && Array.from($('#gjCg').options).some(o => o.value === cg0)) $('#gjCg').value = cg0; $('#gjCm').value = cm0;
  $('#gjCg').onchange = cek; $('#gjCm').oninput = cek;
  // matriks
  if (!R) { $('#gjMx').innerHTML = G.muat || !G.galat ? '<div class="empty"><span class="spin"></span><p class="sm" style="margin-top:8px">Memuat Tabel Gaji…</p></div>' : ''; $('#gjCatatan').textContent = ''; return; }
  const rows = G.rows.filter(r => r[0] === P.jenis && r[4] === P.reg && (admin || r[6] === 'Aktif')), mp = {}, mk = new Set();
  rows.forEach(r => { mp[r[1] + '|' + r[2]] = r; mk.add(r[2]); });
  const mkgs = Array.from(mk).sort((a, b) => a - b), kol = GOL[P.jenis].filter(g => rows.some(r => r[1] === g));
  let h1 = '', h2 = '';
  if (P.jenis === 'PNS') { const grp = {}; kol.forEach(g => { const k = g.split('/')[0]; grp[k] = (grp[k] || 0) + 1; }); h1 = '<tr class="grp"><th rowspan="2">MKG</th>' + Object.keys(grp).map(k => '<th colspan="' + grp[k] + '">Golongan ' + k + '</th>').join('') + '</tr>'; h2 = '<tr class="sub">' + kol.map(g => '<th>' + g.split('/')[1] + '</th>').join('') + '</tr>'; }
  else { h1 = '<tr><th>MKG</th>' + kol.map(g => '<th>Gol. ' + g + '</th>').join('') + '</tr>'; }
  const body = mkgs.map(m => '<tr><td>' + m + '</td>' + kol.map(g => { const r = mp[g + '|' + m]; if (!r) return '<td class="kosong" data-g="' + g + '" data-m="' + m + '">–</td>'; return '<td class="' + (admin ? 'sel' : '') + (r[6] !== 'Aktif' ? ' nonaktif' : '') + '" data-g="' + g + '" data-m="' + m + '"' + (admin ? ' tabindex="0" role="button" data-act="gjEdit" aria-label="Ubah gaji golongan ' + g + ' MKG ' + m + '"' : '') + '>' + String(r[3]).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '</td>'; }).join('') + '</tr>').join('');
  $('#gjMx').innerHTML = '<div class="mxwrap" tabindex="0" aria-label="Tabel gaji pokok ' + P.jenis + '"><table class="mx"><thead>' + h1 + h2 + '</thead><tbody>' + body + '</tbody></table></div>';
  $('#gjCatatan').innerHTML = 'Angka dalam rupiah per bulan. “–” = golongan tidak memiliki baris pada MKG tersebut. ' + (admin ? 'Klik angka untuk mengubah. ' : '') + 'Sumber: lampiran ' + esc(P.reg) + '. Mohon cocokkan dengan salinan resmi peraturan.';
  cek();
}

// ── Admin: ubah / tambah baris ──
function editBaris(row, g, m) {
  const baru = !row, jenis = row ? row[0] : P.jenis, reg = row ? row[4] : P.reg, berlaku = row ? row[5] : ((G.idx[P.jenis] || {})[P.reg] || {}).berlaku || '';
  openModal(mHead(baru ? 'Tambah baris Tabel Gaji' : 'Ubah gaji pokok', baru ? '' : 'Golongan ' + esc(row[1]) + ' • MKG ' + row[2] + ' • ' + esc(reg)) + '<form id="gjForm" novalidate><div class="modal-body">' +
    '<div class="row2"><div class="field"><label for="ge-j">Jenis</label><select class="select" id="ge-j"' + (baru ? '' : ' disabled') + '><option' + (jenis === 'PNS' ? ' selected' : '') + '>PNS</option><option' + (jenis === 'PPPK' ? ' selected' : '') + '>PPPK</option></select></div>' +
    '<div class="field"><label for="ge-g">Golongan</label><select class="select" id="ge-g"' + (baru ? '' : ' disabled') + '></select></div></div>' +
    '<div class="row2"><div class="field"><label for="ge-m">MKG (tahun)</label><input class="input" id="ge-m" type="number" min="0" max="40" inputmode="numeric" value="' + (row ? row[2] : '') + '"' + (baru ? '' : ' disabled') + '></div>' +
    '<div class="field"><label for="ge-v">Gaji pokok (Rp)</label><input class="input" id="ge-v" inputmode="numeric" autocomplete="off" value="' + (row ? String(row[3]).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '') + '" autofocus></div></div>' +
    '<div class="row2"><div class="field"><label for="ge-r">Peraturan</label><input class="input" id="ge-r" maxlength="60" value="' + esc(reg) + '"' + (baru ? '' : ' disabled') + '></div><div class="field"><label for="ge-b">Berlaku mulai</label><input class="input" id="ge-b" type="date" value="' + esc(berlaku) + '"></div></div>' +
    (baru ? '' : '<div class="field"><label for="ge-s">Status</label><select class="select" id="ge-s"><option' + (row[6] === 'Aktif' ? ' selected' : '') + '>Aktif</option><option' + (row[6] !== 'Aktif' ? ' selected' : '') + '>Nonaktif</option></select><p class="hint">Baris nonaktif tidak dipakai perhitungan otomatis.</p></div>') +
    '<div id="geErr" class="alert err-a" role="alert" hidden><i class="bi bi-exclamation-circle"></i><span></span></div></div><div class="modal-foot"><button type="button" class="btn btn-secondary" data-act="closeModal">Batal</button><button class="btn btn-primary" type="submit" id="geSimpan">Simpan</button></div></form>', { size: 'sm' });
  const isiG = () => { const j = $('#ge-j').value; $('#ge-g').innerHTML = GOL[j].map(x => '<option' + ((row ? row[1] : g) === x ? ' selected' : '') + '>' + x + '</option>').join(''); };
  isiG(); $('#ge-j').onchange = isiG;
  $('#ge-v').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); });
  $('#gjForm').addEventListener('submit', ev => {
    ev.preventDefault(); const er = $('#geErr'), b = $('#geSimpan'); er.hidden = true; b.disabled = true; b.innerHTML = '<span class="spin sm"></span>';
    const d = { Jenis: $('#ge-j').value, Golongan: $('#ge-g').value, MKG: Number($('#ge-m').value), GajiPokok: $('#ge-v').value, Regulasi: $('#ge-r').value, BerlakuMulai: $('#ge-b').value, Status: $('#ge-s') ? $('#ge-s').value : 'Aktif' };
    api('apiGajiSimpan', S.token, d).then(r => {
      const x = r.data.baris, nr = [x.Jenis, x.Golongan, Number(x.MKG), Number(x.GajiPokok), x.Regulasi, x.BerlakuMulai, x.Status], i = G.rows.findIndex(z => z[0] === nr[0] && z[1] === nr[1] && z[2] === nr[2] && z[4] === nr[4]);
      if (i > -1) G.rows[i] = nr; else G.rows.push(nr); indeks(); G.ver = ''; simpanLokal(); closeModal(); isi(); toast(r.message); muat(true);
    }).catch(e => { er.hidden = false; er.querySelector('span').textContent = e.message; b.disabled = false; b.textContent = 'Simpan'; });
  });
}

// ── Excel: unduh / impor ──
const KOLOM_XL = ['Jenis', 'Golongan', 'MKG', 'Gaji Pokok', 'Regulasi', 'Berlaku Mulai'];
function butuhXlsx() { if (!window.XLSX) { toast('Pustaka Excel belum termuat. Coba lagi beberapa detik lagi.', 'warn'); return false; } return true; }
function unduhExcel() {
  if (!butuhXlsx()) return;
  const rows = G.rows.filter(r => r[0] === P.jenis && r[4] === P.reg && r[6] === 'Aktif').map(r => [r[0], r[1], r[2], r[3], r[4], r[5]]);
  if (!rows.length) { toast('Tabel belum tersedia.', 'warn'); return; }
  const ws = XLSX.utils.aoa_to_sheet([KOLOM_XL].concat(rows)); ws['!cols'] = [8, 11, 7, 14, 22, 14].map(w => ({ wch: w }));
  const pet = XLSX.utils.aoa_to_sheet([['PETUNJUK — gunakan berkas ini sebagai templat peraturan baru'], ['1. Ubah angka kolom "Gaji Pokok" sesuai peraturan baru. Jangan mengubah judul kolom.'], ['2. Ganti kolom "Regulasi" dengan nama peraturan baru (mis. PP 7/2026) dan "Berlaku Mulai" (yyyy-mm-dd).'], ['3. Isi LENGKAP semua golongan dan MKG untuk jenis ini. Peraturan yang belum lengkap akan ditolak saat perhitungan.'], ['4. Unggah lewat menu Tabel Gaji → Impor Excel (pindai dulu sebelum menyimpan).']]);
  pet['!cols'] = [{ wch: 110 }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Tabel Gaji'); XLSX.utils.book_append_sheet(wb, pet, 'Petunjuk');
  saveBlob(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'tabel_gaji_' + P.jenis + '_' + P.reg.replace(/[^A-Za-z0-9]+/g, '_') + '.xlsx');
  toast('Tabel gaji ' + P.jenis + ' diunduh.');
}
function bacaSheetGaji(buf) {
  const wb = XLSX.read(buf, { type: 'array', cellNF: true }), nama = wb.SheetNames.filter(n => n.toLowerCase() !== 'petunjuk')[0] || wb.SheetNames[0], ws = wb.Sheets[nama];
  if (XLSX.SSF && XLSX.SSF.is_date) Object.keys(ws).forEach(k => { const c = ws[k]; if (k[0] === '!' || !c || c.t !== 'n' || !c.z || !XLSX.SSF.is_date(c.z)) return; const p = XLSX.SSF.parse_date_code(c.v); if (p) { c.t = 's'; c.v = p.y + '-' + ('0' + p.m).slice(-2) + '-' + ('0' + p.d).slice(-2); delete c.z; } });
  const peta = { jenis: 'Jenis', golongan: 'Golongan', mkg: 'MKG', gajipokok: 'GajiPokok', regulasi: 'Regulasi', berlakumulai: 'BerlakuMulai', status: 'Status' };
  return XLSX.utils.sheet_to_json(ws, { defval: '', raw: true }).map(o => { const r = {}; Object.keys(o).forEach(k => { const a = peta[String(k).toLowerCase().replace(/[^a-z0-9]/g, '')]; if (a) r[a] = o[k]; }); return r; });
}
function imporExcel() {
  let rows = null;
  openModal(mHead('Impor Tabel Gaji dari Excel', 'Untuk peraturan baru atau koreksi massal') + '<div class="modal-body"><div class="note">Cara termudah: klik <b>Unduh Excel</b> di halaman Tabel Gaji, ubah angka dan nama peraturan (kolom Regulasi &amp; Berlaku Mulai), lalu unggah di sini. Isi <b>lengkap</b> semua golongan; peraturan yang tidak lengkap akan ditolak saat dipakai menghitung.</div>' +
    '<div class="field" style="margin:0"><label for="gx-f">Berkas Excel (.xlsx / .xls)</label><input class="input" type="file" id="gx-f" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"><p class="hint" id="gx-i">Kolom: Jenis, Golongan, MKG, Gaji Pokok, Regulasi, Berlaku Mulai.</p></div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-outline" id="gx-scan" disabled>Pindai (tanpa menulis)</button><button class="btn btn-primary" id="gx-go" disabled>Impor</button></div><div id="gx-out"></div></div><div class="modal-foot"><button class="btn btn-secondary" data-act="closeModal">Tutup</button></div>', { size: 'lg' });
  $('#gx-f').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return; const info = $('#gx-i');
    if (!/\.xlsx?$/i.test(f.name)) { info.textContent = 'Format tidak didukung. Gunakan berkas Excel (.xlsx atau .xls).'; rows = null; $('#gx-scan').disabled = $('#gx-go').disabled = true; e.target.value = ''; return; }
    if (!butuhXlsx()) return;
    const rd = new FileReader(); rd.onload = () => { try { rows = bacaSheetGaji(rd.result); if (!rows.length || !('GajiPokok' in rows[0])) throw new Error('kolom'); info.textContent = f.name + ' — ' + rows.length + ' baris terbaca.'; $('#gx-scan').disabled = $('#gx-go').disabled = false; } catch (x) { rows = null; info.textContent = 'Berkas tidak sesuai templat (kolom Jenis, Golongan, MKG, Gaji Pokok, Regulasi, Berlaku Mulai). Gunakan Unduh Excel sebagai templat.'; $('#gx-scan').disabled = $('#gx-go').disabled = true; } }; rd.readAsArrayBuffer(f);
  });
  const jalan = dry => {
    const out = $('#gx-out'); $('#gx-scan').disabled = $('#gx-go').disabled = true; out.innerHTML = '<span class="spin"></span>';
    api('apiGajiImpor', S.token, { rows: rows, dryRun: dry }).then(r => { const L = r.data.laporan;
      out.innerHTML = '<div class="alert ' + (dry ? 'info-a' : 'ok-a') + '" style="margin-top:12px"><i class="bi bi-info-circle"></i><span>' + (dry ? 'Hasil pindai — belum ada data yang ditulis.' : 'Impor selesai.') + '</span></div><div class="tbl-wrap"><table class="cmp"><tr><th>Baris</th><th>Baru</th><th>Diubah</th><th>Sama</th><th>Gagal</th></tr><tr><td>' + L.total + '</td><td class="new">' + L.baru + '</td><td>' + L.ubah + '</td><td>' + L.sama + '</td><td>' + L.gagal + '</td></tr></table></div>' +
        (r.data.galat.length ? '<div class="alert warn-a" style="margin-top:12px"><i class="bi bi-exclamation-triangle"></i><ul style="margin:0;padding-left:16px">' + r.data.galat.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '');
      if (!dry) { muat(true).then(isi); toast(r.message); }
    }).catch(e => { out.innerHTML = '<div class="alert err-a" style="margin-top:12px"><i class="bi bi-x-octagon"></i><span>' + esc(e.message) + '</span></div>'; }).then(() => { $('#gx-scan').disabled = $('#gx-go').disabled = !rows; });
  };
  $('#gx-scan').onclick = () => jalan(true); $('#gx-go').onclick = () => jalan(false);
}
function dataResmi() {
  openModal(mHead('Data resmi Tabel Gaji', 'PP 5/2024 (PNS) dan Perpres 11/2024 (PPPK)') + '<div class="modal-body"><p>Angka resmi sudah terisi otomatis saat pertama kali dibuka. Gunakan ini bila ada baris yang terhapus atau berubah tidak sengaja.</p><div class="stack"><div class="card card-pad"><b>Lengkapi baris yang hilang</b><p class="sm muted">Menambahkan baris resmi yang belum ada. Perubahan manual Anda <b>tidak</b> diubah.</p><button class="btn btn-secondary btn-sm" id="gr-a">Lengkapi</button></div>' +
    '<div class="card card-pad"><b>Kembalikan semua ke angka resmi</b><p class="sm muted">Menimpa gaji pokok baris resmi dengan angka dari peraturan (peraturan yang Anda impor sendiri tidak disentuh).</p><button class="btn btn-danger btn-sm" id="gr-b">Kembalikan</button></div></div><div id="gr-o"></div></div><div class="modal-foot"><button class="btn btn-secondary" data-act="closeModal">Tutup</button></div>', { size: 'sm' });
  const jalan = timpa => { $('#gr-o').innerHTML = '<span class="spin"></span>'; api('apiGajiSeed', S.token, { timpa: timpa }).then(r => { $('#gr-o').innerHTML = '<div class="alert ok-a" style="margin-top:12px"><i class="bi bi-check-circle"></i><span>' + esc(r.message) + '</span></div>'; muat(true).then(isi); }).catch(e => { $('#gr-o').innerHTML = '<div class="alert err-a" style="margin-top:12px"><i class="bi bi-x-octagon"></i><span>' + esc(e.message) + '</span></div>'; }); };
  $('#gr-a').onclick = () => jalan(false); $('#gr-b').onclick = () => jalan(true);
}
Object.assign(ACT, {
  gjJenis: el => { P.jenis = el.dataset.j; P.reg = ''; isi(); },
  gjTambah: () => editBaris(null), gjImpor: imporExcel, gjResmi: dataResmi, gjUnduh: unduhExcel,
  gjEdit: el => { const g = el.dataset.g, m = Number(el.dataset.m), r = G.rows.find(x => x[0] === P.jenis && x[1] === g && x[2] === m && x[4] === P.reg); if (r) editBaris(r); }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('td[data-act="gjEdit"]')) { e.preventDefault(); ACT.gjEdit(e.target); } });
K.registerPage('gaji', render);
K.addNav('Admin', ['gaji', 'bi-cash-coin', 'Tabel Gaji'], 'pengaturan');
K.addNav('ASN', ['gaji', 'bi-cash-coin', 'Tabel Gaji']);

// ═════════════════════ INTEGRASI FORMULIR USULAN (ASN) ═════════════════════
const F = { th: '#f-MasaKerjaLama-th', bl: '#f-MasaKerjaLama-bl', gl: '#f-GajiPokokLama', mbT: '#f-MasaKerjaBaru-th', mbB: '#f-MasaKerjaBaru-bl', gb: '#f-GajiPokokBaru', tmt: '#f-TMTBerkalaBaru' };
let sedangIsi = false, gbManual = false;
const manual = sel => { const e = $(sel); return !!(e && e.dataset.gjManual === '1'); };
function setNilai(sel, v) { const e = $(sel); if (!e) return; sedangIsi = true; try { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); } finally { sedangIsi = false; } }
function opsiGol(jenis, pilih) { return '<option value="">— pilih —</option>' + (GOL[jenis] || []).map(g => '<option' + (g === pilih ? ' selected' : '') + '>' + g + '</option>').join(''); }
function htmlBlok(jenis, gl, gb) {
  return '<h3>Bantuan Tabel Gaji <span class="chip">otomatis</span></h3><p class="sm muted">Pilih jenis ASN dan golongan, lalu isi <b>masa kerja lama</b> di bawah. <b>Golongan baru, masa kerja baru, dan gaji pokok baru</b> terisi otomatis dari Tabel Gaji. Anda tetap dapat mengubahnya manual.</p>' +
    '<div class="row3"><div class="field"><label for="gj-jenis">Jenis ASN</label><select class="select" id="gj-jenis"><option' + (jenis === 'PNS' ? ' selected' : '') + '>PNS</option><option' + (jenis === 'PPPK' ? ' selected' : '') + '>PPPK</option></select></div>' +
    '<div class="field"><label for="gj-gl">Golongan lama</label><select class="select" id="gj-gl">' + opsiGol(jenis, gl) + '</select></div>' +
    '<div class="field"><label for="gj-gb">Golongan baru</label><select class="select" id="gj-gb">' + opsiGol(jenis, gb) + '</select></div></div>' +
    '<div id="gjHasil" class="note" aria-live="polite">Memuat Tabel Gaji…</div><div style="margin-top:10px"><button type="button" class="btn btn-secondary btn-sm" data-act="gjIsiUlang"><i class="bi bi-magic"></i> Isi ulang dari Tabel Gaji</button></div>';
}
function pasangBlok() {
  const form = $('#formKgb'); if (!form || $('#gjBlok') || form.dataset.gjPasang) return;
  const first = form.querySelector('.sec'); if (!first) return;
  form.dataset.gjPasang = '1'; gbManual = false;
  const v = (S.draft && S.draft.vals) || {}, jenis = ['PNS', 'PPPK'].indexOf(v.JenisASN) > -1 ? v.JenisASN : (jenisDariGol(S.me && S.me.Gol) || 'PNS');
  const gl = normGol(jenis, v.GolonganLama) || (jenisDariGol(S.me && S.me.Gol) === jenis ? normGol(jenis, S.me.Gol) : ''), gb = normGol(jenis, v.GolonganBaru) || gl;
  gbManual = !!(v.GolonganBaru && v.GolonganBaru !== v.GolonganLama);
  const div = document.createElement('div'); div.className = 'sec'; div.id = 'gjBlok'; div.innerHTML = htmlBlok(jenis, gl, gb); first.after(div);
  ['input', 'change'].forEach(ev => form.addEventListener(ev, onForm, true));
  muat(false).then(() => hitungForm());
  hitungForm();
}
function onForm(e) {
  if (sedangIsi) return; const t = e.target, id = t && t.id; if (!id) return;
  if (id === 'gj-jenis') { gbManual = false; ['#gj-gl', '#gj-gb'].forEach(s => { $(s).innerHTML = opsiGol(t.value, ''); }); hitungDeb(); return; }
  if (id === 'gj-gl') { if (!gbManual) $('#gj-gb').value = t.value; hitungDeb(); return; }
  if (id === 'gj-gb') { gbManual = t.value !== $('#gj-gl').value; hitungDeb(); return; }
  if (['f-MasaKerjaBaru-th', 'f-MasaKerjaBaru-bl', 'f-GajiPokokBaru'].indexOf(id) > -1) { t.dataset.gjManual = '1'; hitungDeb(); return; }   // pengguna mengubah manual → tidak ditimpa
  if (['f-MasaKerjaLama-th', 'f-MasaKerjaLama-bl', 'f-TMTBerkalaBaru', 'f-GajiPokokLama'].indexOf(id) > -1) hitungDeb();
}
function hitungForm() {
  const out = $('#gjHasil'); if (!out || !$('#gj-jenis')) return;
  const jenis = $('#gj-jenis').value, gl = $('#gj-gl').value, gb = $('#gj-gb').value || gl;
  if (!G.siap) { out.textContent = G.galat ? 'Tabel Gaji tidak dapat dimuat: ' + G.galat : 'Memuat Tabel Gaji…'; return; }
  if (!gl) { out.textContent = 'Pilih golongan lama untuk menghitung otomatis.'; return; }
  const th = parseInt($(F.th).value, 10), bl = parseInt($(F.bl).value, 10) || 0;
  if (isNaN(th)) { out.textContent = 'Isi masa kerja lama (tahun) pada bagian “Data berkala lama” — data baru akan terisi otomatis.'; return; }
  const tmt = $(F.tmt) ? $(F.tmt).value : '', h = hitung({ jenis: jenis, golLama: gl, golBaru: gb, mkgLamaTh: th, mkgLamaBl: bl, tmtBaru: tmt });
  if (!h.ok) { out.innerHTML = '<div class="hasil-gaji"><span class="bad">' + esc(h.alasan) + '</span><span>Isi masa kerja baru dan gaji pokok baru secara manual.</span></div>'; return; }
  const lewat = [];
  if (!manual(F.mbT) && !manual(F.mbB)) { setNilai(F.mbT, h.mkgBaruTh); setNilai(F.mbB, h.mkgBaruBl); } else lewat.push('masa kerja baru');
  if (!manual(F.gb)) setNilai(F.gb, h.gajiBaru); else lewat.push('gaji pokok baru');
  const gLama = Number(String($(F.gl).value).replace(/\D/g, '')) || 0, c = catatan(h);
  out.innerHTML = '<div class="hasil-gaji"><span class="ok">✓ Terisi otomatis dari Tabel Gaji ' + esc(h.regulasi) + ' (berlaku ' + tgl(h.berlaku) + ')</span>' +
    '<span>Golongan <b>' + esc(gb) + '</b> • masa kerja ' + th + ' → <b>' + h.mkgBaruTh + ' tahun</b> • gaji pokok baru <b>' + rp(h.gajiBaru) + '</b></span>' +
    (c ? '<span class="muted">' + esc(c) + '</span>' : '') + (!tmt ? '<span class="muted">TMT berkala baru belum diisi: dipakai peraturan terbaru (' + esc(h.regulasi) + ').</span>' : '') +
    (gLama && gLama > h.gajiBaru ? '<span class="bad">Gaji pokok lama (' + rp(gLama) + ') lebih tinggi dari hasil tabel — periksa golongan dan masa kerja.</span>' : '') +
    (lewat.length ? '<span class="bad">Diubah manual dan tidak ditimpa: ' + lewat.join(', ') + '. Klik “Isi ulang dari Tabel Gaji” untuk mengembalikan.</span>' : '') + '</div>';
}
const hitungDeb = debounce(hitungForm, 150);
ACT.gjIsiUlang = () => { [F.mbT, F.mbB, F.gb].forEach(s => { const e = $(s); if (e) delete e.dataset.gjManual; }); gbManual = false; const gl = $('#gj-gl'); if (gl && gl.value) $('#gj-gb').value = gl.value; hitungForm(); };
window.KGB_HOOK_FORM = function () {
  if (!$('#gjBlok')) return {}; const j = $('#gj-jenis').value, gl = $('#gj-gl').value, gb = $('#gj-gb').value;
  return gl ? { JenisASN: j, GolonganLama: gl, GolonganBaru: gb || gl } : { JenisASN: j };
};
G.pendengar.push(() => { hitungForm(); if (S.page === 'gaji' && $('#gjMx')) isi(); });
(function pantau() { const sec = $('#p-ajukan'); if (!sec) return; new MutationObserver(() => pasangBlok()).observe(sec, { childList: true }); pasangBlok(); })();

// ═════════════════════ INFO PADA JENDELA DETAIL USULAN ═════════════════════
function suntikDetail(mdl) {
  const t = $('#mdTitle', mdl), m = t && t.textContent.match(/KGB-\d{4}-\d{3}/); if (!m) return;
  const us = S.usulan.find(x => x.IDUsulan === m[0]); if (!us || (!us.JenisASN && (!us.Sumber || us.Sumber === 'ASN'))) return;
  const h4 = Array.from(mdl.querySelectorAll('h4')).find(x => /Data KGB/.test(x.textContent)); if (!h4 || mdl.querySelector('.gj-info')) return;
  const beda = /^Berbeda/.test(us.CekGaji || ''), box = document.createElement('div'); box.className = 'note gj-info'; box.style.marginTop = '12px';
  box.innerHTML = '<b>Tabel Gaji</b>' + (us.JenisASN ? ' • ' + esc(us.JenisASN) + ' • Golongan ' + esc(us.GolonganLama) + ' → ' + esc(us.GolonganBaru || us.GolonganLama) : '') +
    (us.CekGaji ? '<br><span class="' + (beda ? 'bad' : 'ok') + '" style="font-weight:600">' + (beda ? '⚠ ' : '✓ ') + esc(us.CekGaji) + '</span>' : '') +
    (us.Sumber && us.Sumber !== 'ASN' ? '<br><span class="muted xs">Diinput admin: ' + esc(us.DibuatOleh || '') + ' (' + esc(us.Sumber) + ')</span>' : '');
  h4.parentNode.appendChild(box);
}
const mr = $('#modalRoot'); if (mr) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1 && n.querySelector && n.querySelector('.modal')) setTimeout(() => suntikDetail(n.querySelector('.modal')), 0); }))).observe(mr, { childList: true });

window.KGB_GAJI = { G: G, muat: muat, hitung: hitung, regulasi: regulasi, cari: cari, normGol: normGol, jenisDariGol: jenisDariGol, GOL: GOL, catatan: catatan, onData: f => G.pendengar.push(f), bacaSheetGaji: bacaSheetGaji, butuhXlsx: butuhXlsx };
})();
