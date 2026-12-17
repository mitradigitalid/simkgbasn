/* ============================================================
   SIM KGB — Modul "Ajukan Usulan" oleh Admin (js/usulan-admin.js)
   Admin menginput usulan KGB atas nama ASN:
     • Entri manual  : pilih ASN → isi data berkala lama → data baru terisi otomatis dari Tabel Gaji
     • Unggah Excel  : banyak ASN sekaligus (pindai dulu → buat usulan), data baru dihitung server dari Tabel Gaji
   Usulan yang dibuat masuk ke alur yang sama (status "Dikirim") dan ditandai Sumber = Admin-Manual / Admin-Excel.
   ============================================================ */
(function () {
'use strict';
const K = window.KGB; if (!K) return;
const { S, api, esc, toast, openModal, closeModal, mHead, empty, debounce, ACT, $, $$, tgl, rp, saveBlob, namaLengkap, refresh, persist, isAdmin, go } = K;
const GJ = () => window.KGB_GAJI || null;
const spin = '<span class="spin sm"></span>';
const A = { tab: 'manual', rows: null, namaBerkas: '' };

function render() {
  const sec = $('#p-ajukanadmin');
  if (!sec.dataset.ready) {
    sec.dataset.ready = '1';
    sec.innerHTML = '<div class="page-head"><div><h1>Ajukan Usulan KGB</h1><p class="muted sm">Input usulan atas nama ASN: satu per satu (manual) atau banyak sekaligus lewat Excel. Data baru dihitung otomatis dari Tabel Gaji.</p></div></div>' +
      '<div class="card"><div id="auTabs" class="tabs" role="tablist" aria-label="Cara input"></div><div id="auBody"></div></div>';
    isiTab(); isiBody();
  } else { isiTab(); if (!$('#auBody').firstChild) isiBody(); }    // render ulang oleh penyegaran data TIDAK boleh menghapus isian formulir / hasil pindai
  if (GJ()) GJ().muat(false);
}
function isiTab() {
  $('#auTabs').innerHTML = [['manual', 'bi-pencil-square', 'Entri manual'], ['excel', 'bi-file-earmark-excel', 'Unggah Excel']].map(t => '<button class="tab" role="tab" aria-selected="' + (A.tab === t[0]) + '" data-act="auTab" data-t="' + t[0] + '"><i class="bi ' + t[1] + '"></i> ' + t[2] + '</button>').join('');
}
function isiBody() { if (A.tab === 'manual') tabManual(); else tabExcel(); }

// ═════════════ Entri manual ═════════════
const F = { th: '#au-th', bl: '#au-bl', gl: '#au-gl', mbT: '#au-mbt', mbB: '#au-mbb', gb: '#au-gb', tmt: '#au-tmt' };
let sedangIsi = false, gbManual = false;
const manual = sel => { const e = $(sel); return !!(e && e.dataset.auManual === '1'); };
function setNilai(sel, v) { const e = $(sel); if (!e) return; sedangIsi = true; try { e.value = String(v); } finally { sedangIsi = false; } }
const opsiGol = (jenis, pilih) => '<option value="">— pilih —</option>' + (((GJ() || {}).GOL || {})[jenis] || []).map(g => '<option' + (g === pilih ? ' selected' : '') + '>' + g + '</option>').join('');
const asnAktif = () => S.users.filter(u => u.Peran === 'ASN' && u.StatusAkun === 'Aktif' && u.NIP);
function nipDariTeks(t) { const m = String(t || '').match(/\d{18}/); return m ? m[0] : ''; }
function fld(id, lbl, extra, req) { return '<div class="field"><label for="' + id + '">' + lbl + (req ? '<span class="req">*</span>' : '') + '</label><input class="input" id="' + id + '" ' + (extra || '') + '></div>'; }
function tabManual() {
  const g = GJ();
  $('#auBody').innerHTML = (g ? '' : '<div class="alert warn-a" style="margin:18px"><i class="bi bi-exclamation-triangle"></i><span>Modul Tabel Gaji belum termuat; hitung otomatis tidak tersedia.</span></div>') +
    '<form id="auForm" class="card-pad" novalidate><div class="field"><label for="au-asn">Pegawai (ASN)<span class="req">*</span></label><input id="au-asn" class="input" list="au-list" placeholder="Ketik nama atau NIP lalu pilih dari daftar…" autocomplete="off"><datalist id="au-list">' +
    asnAktif().sort((a, b) => a.Nama.localeCompare(b.Nama)).map(u => '<option value="' + esc(namaLengkap(u) + ' — ' + u.NIP) + '">').join('') + '</datalist><div id="au-info" class="hint" aria-live="polite">Hanya ASN aktif yang terdaftar di Data Pegawai.</div></div>' +
    '<h3 style="margin:8px 0 12px">Data berkala lama</h3><div class="row3"><div class="field"><label for="au-jenis">Jenis ASN</label><select class="select" id="au-jenis"><option>PNS</option><option>PPPK</option></select></div><div class="field"><label for="au-gl-s">Golongan lama<span class="req">*</span></label><select class="select" id="au-gl-s">' + opsiGol('PNS', '') + '</select></div>' +
    '<div class="field"><label>Masa kerja lama<span class="req">*</span></label><div class="pair"><span><input class="input" id="au-th" type="number" min="0" max="45" inputmode="numeric" aria-label="Masa kerja lama (tahun)"><small>Tahun</small></span><span><input class="input" id="au-bl" type="number" min="0" max="11" inputmode="numeric" aria-label="Masa kerja lama (bulan)"><small>Bulan</small></span></div></div></div>' +
    '<div class="row2">' + fld('au-gl', 'Gaji pokok lama (Rp)', 'inputmode="numeric" autocomplete="off" placeholder="0"', 1) + fld('au-surat', 'Atas dasar surat (oleh pejabat)', 'maxlength="200" placeholder="Contoh: Kepala BKPSDM"', 1) + '</div>' +
    '<div class="row2">' + fld('au-tbl', 'Tanggal berkala lama', 'type="date"', 1) + fld('au-nomor', 'Nomor berkala lama', 'maxlength="200" placeholder="Contoh: 822.3/112/BKPSDM/2023"', 1) + '</div>' +
    '<div class="row2">' + fld('au-tmtl', 'TMT berkala lama', 'type="date"', 1) + '<div class="field"><label>Masa kerja berkala lama<span class="req">*</span></label><div class="pair"><span><input class="input" id="au-mkt" type="number" min="0" max="45" inputmode="numeric" aria-label="Masa kerja berkala lama (tahun)"><small>Tahun</small></span><span><input class="input" id="au-mkb" type="number" min="0" max="11" inputmode="numeric" aria-label="Masa kerja berkala lama (bulan)"><small>Bulan</small></span></div></div></div>' +
    '<h3 style="margin:8px 0 12px">Penetapan baru <span class="chip">otomatis dari Tabel Gaji</span></h3><div class="row3">' + fld('au-tmt', 'TMT berkala baru', 'type="date"', 1) + '<div class="field"><label for="au-gb-s">Golongan baru</label><select class="select" id="au-gb-s">' + opsiGol('PNS', '') + '</select></div>' +
    '<div class="field"><label>Masa kerja baru</label><div class="pair"><span><input class="input" id="au-mbt" type="number" min="0" max="45" inputmode="numeric" aria-label="Masa kerja baru (tahun)"><small>Tahun</small></span><span><input class="input" id="au-mbb" type="number" min="0" max="11" inputmode="numeric" aria-label="Masa kerja baru (bulan)"><small>Bulan</small></span></div></div></div>' +
    '<div class="row2">' + fld('au-gb', 'Gaji pokok baru (Rp)', 'inputmode="numeric" autocomplete="off" placeholder="otomatis"') + '<div></div></div>' +
    '<div id="au-hasil" class="note" aria-live="polite">Pilih golongan dan isi masa kerja lama.</div><div style="margin-top:10px"><button type="button" class="btn btn-secondary btn-sm" data-act="auIsiUlang"><i class="bi bi-magic"></i> Isi ulang dari Tabel Gaji</button></div>' +
    '<label class="check" style="margin-top:14px"><input type="checkbox" id="au-notif" checked> Kirim notifikasi ke ASN (WhatsApp/email sesuai pengaturan)</label>' +
    '<div id="au-err" class="alert err-a" role="alert" hidden style="margin-top:12px"><i class="bi bi-exclamation-circle"></i><span></span></div>' +
    '<div class="head-actions" style="margin-top:14px;justify-content:flex-end"><button type="button" class="btn btn-secondary" data-act="auReset">Kosongkan</button><button type="submit" class="btn btn-primary" id="au-kirim"><i class="bi bi-send"></i> Buat usulan</button></div></form>';
  // id selector tertentu dipetakan ke elemen sebenarnya
  F.th = '#au-th'; F.bl = '#au-bl'; F.gl = '#au-gl'; F.mbT = '#au-mbt'; F.mbB = '#au-mbb'; F.gb = '#au-gb'; F.tmt = '#au-tmt';
  const form = $('#auForm'); gbManual = false;
  form.addEventListener('input', onInput); form.addEventListener('change', onInput); form.addEventListener('submit', kirimManual);
  $('#au-asn').addEventListener('change', pilihAsn); $('#au-asn').addEventListener('input', pilihAsn);
  ['#au-gl', '#au-gb'].forEach(s => $(s).addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }));
}
function pilihAsn() {
  const nip = nipDariTeks($('#au-asn').value), info = $('#au-info'), u = nip && S.users.find(x => x.NIP === nip && x.Peran === 'ASN');
  if (!u) { $('#au-kirim').disabled = false; info.className = 'hint'; info.textContent = nip ? 'NIP tidak terdaftar sebagai ASN.' : 'Hanya ASN aktif yang terdaftar di Data Pegawai.'; return; }
  const jenis = (GJ() && GJ().jenisDariGol(u.Gol)) || $('#au-jenis').value, gol = GJ() ? GJ().normGol(jenis, u.Gol) : '';
  $('#au-jenis').value = jenis; $('#au-gl-s').innerHTML = opsiGol(jenis, gol); $('#au-gb-s').innerHTML = opsiGol(jenis, gol); gbManual = false;
  const aktif = S.usulan.some(x => x.NIP === nip && (x.Status === 'Dikirim' || x.Status === 'Diperiksa'));
  info.className = aktif ? 'err' : 'hint'; info.innerHTML = aktif ? '<i class="bi bi-exclamation-circle"></i><span>ASN ini masih memiliki usulan yang sedang diproses. Selesaikan dulu sebelum membuat usulan baru.</span>' : esc(namaLengkap(u)) + ' • Golongan profil: ' + esc(u.Gol || '—') + ' • ' + esc(u.UnitKerja || '—');
  $('#au-kirim').disabled = aktif; hitungAu();
}
function onInput(e) {
  if (sedangIsi) return; const id = e.target.id;
  if (id === 'au-jenis') { gbManual = false; $('#au-gl-s').innerHTML = opsiGol(e.target.value, ''); $('#au-gb-s').innerHTML = opsiGol(e.target.value, ''); hitungDeb(); return; }
  if (id === 'au-gl-s') { if (!gbManual) $('#au-gb-s').value = e.target.value; hitungDeb(); return; }
  if (id === 'au-gb-s') { gbManual = e.target.value !== $('#au-gl-s').value; hitungDeb(); return; }
  if (['au-mbt', 'au-mbb', 'au-gb'].indexOf(id) > -1) { e.target.dataset.auManual = '1'; hitungDeb(); return; }
  if (['au-th', 'au-bl', 'au-tmt', 'au-gl'].indexOf(id) > -1) hitungDeb();
}
function hitungAu() {
  const out = $('#au-hasil'), g = GJ(); if (!out) return;
  if (!g || !g.G.siap) { out.textContent = g && g.G.galat ? 'Tabel Gaji tidak dapat dimuat: ' + g.G.galat : 'Memuat Tabel Gaji…'; return; }
  const jenis = $('#au-jenis').value, gl = $('#au-gl-s').value, gb = $('#au-gb-s').value || gl;
  if (!gl) { out.textContent = 'Pilih golongan lama untuk menghitung otomatis.'; return; }
  const th = parseInt($(F.th).value, 10), bl = parseInt($(F.bl).value, 10) || 0;
  if (isNaN(th)) { out.textContent = 'Isi masa kerja lama (tahun) — masa kerja baru dan gaji pokok baru terisi otomatis.'; return; }
  const tmt = $(F.tmt).value, h = g.hitung({ jenis: jenis, golLama: gl, golBaru: gb, mkgLamaTh: th, mkgLamaBl: bl, tmtBaru: tmt });
  if (!h.ok) { out.innerHTML = '<div class="hasil-gaji"><span class="bad">' + esc(h.alasan) + '</span><span>Isi masa kerja baru dan gaji pokok baru secara manual.</span></div>'; return; }
  const lewat = [];
  if (!manual(F.mbT) && !manual(F.mbB)) { setNilai(F.mbT, h.mkgBaruTh); setNilai(F.mbB, h.mkgBaruBl); } else lewat.push('masa kerja baru');
  if (!manual(F.gb)) setNilai(F.gb, String(h.gajiBaru).replace(/\B(?=(\d{3})+(?!\d))/g, '.')); else lewat.push('gaji pokok baru');
  const c = g.catatan(h), gLama = Number(String($(F.gl).value).replace(/\D/g, '')) || 0;
  out.innerHTML = '<div class="hasil-gaji"><span class="ok">✓ Dihitung dari Tabel Gaji ' + esc(h.regulasi) + '</span><span>Golongan <b>' + esc(gb) + '</b> • masa kerja ' + th + ' → <b>' + h.mkgBaruTh + ' tahun</b> • gaji pokok baru <b>' + rp(h.gajiBaru) + '</b></span>' + (c ? '<span class="muted">' + esc(c) + '</span>' : '') +
    (!tmt ? '<span class="muted">TMT berkala baru belum diisi: dipakai peraturan terbaru. Isi TMT agar server memastikan peraturan yang berlaku.</span>' : '') + (gLama && gLama > h.gajiBaru ? '<span class="bad">Gaji pokok lama lebih tinggi dari hasil tabel — periksa golongan dan masa kerja.</span>' : '') +
    (lewat.length ? '<span class="bad">Diubah manual dan tidak ditimpa: ' + lewat.join(', ') + '.</span>' : '') + '</div>';
}
const hitungDeb = debounce(hitungAu, 150);
function kirimManual(ev) {
  ev.preventDefault(); const er = $('#au-err'), btn = $('#au-kirim'); er.hidden = true;
  const nip = nipDariTeks($('#au-asn').value), v = s => ($(s) ? $(s).value.trim() : ''), num = s => v(s).replace(/\D/g, '');
  if (!nip) { er.hidden = false; er.querySelector('span').textContent = 'Pilih pegawai (ASN) dari daftar terlebih dahulu.'; $('#au-asn').focus(); return; }
  const data = { JenisASN: v('#au-jenis'), GolonganLama: v('#au-gl-s'), MKLamaTh: v(F.th), MKLamaBl: v(F.bl), GajiPokokLama: num(F.gl), AtasDasarSurat: v('#au-surat'), TanggalBerkalaLama: v('#au-tbl'), NomorBerkalaLama: v('#au-nomor'),
    TMTBerkalaLama: v('#au-tmtl'), MKBerkalaTh: v('#au-mkt'), MKBerkalaBl: v('#au-mkb'), TMTBerkalaBaru: v(F.tmt), GolonganBaru: v('#au-gb-s') };
  if (manual(F.mbT) || manual(F.mbB)) { data.MKBaruTh = v(F.mbT); data.MKBaruBl = v(F.mbB); }          // hanya dikirim bila diubah manual; selain itu server menghitung dari Tabel Gaji
  if (manual(F.gb)) data.GajiPokokBaru = num(F.gb);
  btn.disabled = true; btn.innerHTML = spin + ' Membuat…';
  api('apiAdminUsulanBuat', S.token, { nip: nip, notif: $('#au-notif').checked, data: data }).then(r => {
    S.usulan.unshift(r.data.usulan); S.riwayat.push(r.data.riwayat); persist(); const i = r.data.info;
    openModal(mHead('Usulan berhasil dibuat', esc(r.data.usulan.IDUsulan)) + '<div class="modal-body"><div class="hasil-gaji"><span class="ok">✓ ' + esc(r.message) + '</span><span>' + esc(i.jenis) + ' • Golongan ' + esc(i.golLama) + ' → ' + esc(i.golBaru) + ' • masa kerja baru ' + esc(i.masaBaru) + ' • gaji pokok baru <b>' + rp(i.gajiBaru) + '</b></span><span class="muted">' + (i.sumber === 'tabel' ? 'Dihitung dari Tabel Gaji ' + esc(i.regulasi) + '.' : 'Memakai isian manual admin.') + ' ' + esc(i.cek) + '</span>' +
      (r.data.notif && r.data.notif.antri ? '<span class="muted">Notifikasi ke ASN masuk antrean (' + r.data.notif.antri + ' pesan).</span>' : '') + '</div></div><div class="modal-foot"><button class="btn btn-secondary" data-act="auLagi">Input lagi</button><button class="btn btn-primary" data-act="auLihat" data-id="' + esc(r.data.usulan.IDUsulan) + '">Lihat usulan</button></div>', { size: 'sm' });
  }).catch(e => { er.hidden = false; er.querySelector('span').textContent = e.message; er.scrollIntoView({ block: 'center' }); }).then(() => { btn.disabled = false; btn.innerHTML = '<i class="bi bi-send"></i> Buat usulan'; });
}

// ═════════════ Unggah Excel ═════════════
const KOLOM = ['NIP', 'Jenis ASN', 'Golongan Lama', 'Masa Kerja Lama Tahun', 'Masa Kerja Lama Bulan', 'Gaji Pokok Lama', 'Atas Dasar Surat', 'Tanggal Berkala Lama', 'Nomor Berkala Lama', 'TMT Berkala Lama', 'Masa Kerja Berkala Lama Tahun', 'Masa Kerja Berkala Lama Bulan', 'TMT Berkala Baru', 'Golongan Baru', 'Masa Kerja Baru Tahun', 'Masa Kerja Baru Bulan', 'Gaji Pokok Baru'];
function templatExcel() {
  const g = GJ(); if (!g || !g.butuhXlsx()) return;
  const BARIS = 300, ws = {}, teks = new Set([0, 1, 2, 6, 7, 8, 9, 12, 13]);                            // NIP, golongan, nomor & tanggal berformat TEKS agar tidak rusak
  KOLOM.forEach((h, c) => { ws[XLSX.utils.encode_cell({ r: 0, c: c })] = { t: 's', v: h }; if (teks.has(c)) for (let r = 1; r <= BARIS; r++) ws[XLSX.utils.encode_cell({ r: r, c: c })] = { t: 's', v: '', z: '@' }; });
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: BARIS, c: KOLOM.length - 1 } }); ws['!cols'] = [20, 10, 12, 12, 12, 14, 26, 14, 24, 14, 14, 14, 14, 12, 12, 12, 14].map(w => ({ wch: w }));
  const pet = XLSX.utils.aoa_to_sheet([['PETUNJUK PENGISIAN — Usulan KGB oleh Admin'], ['Isi sheet "Data Usulan" mulai baris 2 (satu baris = satu ASN). Jangan mengubah judul kolom. Maksimal 300 baris.'], [],
    ['Kolom', 'Wajib?', 'Keterangan', 'Contoh'], ['NIP', 'Ya', '18 digit; ASN harus sudah terdaftar di Data Pegawai dan tidak sedang punya usulan aktif', '198501012010011001'], ['Jenis ASN', 'Tidak', 'PNS atau PPPK. Kosong = ditentukan dari golongan', 'PNS'],
    ['Golongan Lama', 'Ya*', 'PNS: III/c · PPPK: IX. *Kosong = memakai golongan di profil pegawai', 'III/c'], ['Masa Kerja Lama Tahun / Bulan', 'Tahun: Ya', 'Masa kerja golongan pada penetapan lama', '14 dan 0'], ['Gaji Pokok Lama', 'Ya', 'Angka rupiah', '4312200'],
    ['Atas Dasar Surat', 'Ya', 'Pejabat penetap', 'Kepala BKPSDM'], ['Tanggal Berkala Lama', 'Ya', 'yyyy-mm-dd atau dd/mm/yyyy', '2023-07-01'], ['Nomor Berkala Lama', 'Ya', 'Nomor SK lama', '822.3/112/BKPSDM/2023'], ['TMT Berkala Lama', 'Ya', 'yyyy-mm-dd atau dd/mm/yyyy', '2023-07-01'],
    ['Masa Kerja Berkala Lama Tahun / Bulan', 'Tahun: Ya', 'Masa kerja pada SK berkala lama', '14 dan 0'], ['TMT Berkala Baru', 'Ya', 'Menentukan peraturan Tabel Gaji yang dipakai', '2025-07-01'],
    ['Golongan Baru, Masa Kerja Baru Tahun/Bulan, Gaji Pokok Baru', 'TIDAK (opsional)', 'KOSONGKAN agar dihitung otomatis dari Tabel Gaji (golongan sama, masa kerja +2 tahun). Isi hanya bila ingin menimpa.', '(kosong)']]);
  pet['!cols'] = [{ wch: 44 }, { wch: 16 }, { wch: 80 }, { wch: 26 }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Data Usulan'); XLSX.utils.book_append_sheet(wb, pet, 'Petunjuk');
  saveBlob(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'templat_usulan_kgb_admin.xlsx'); toast('Templat Excel diunduh.');
}
function bacaExcel(buf) {
  const wb = XLSX.read(buf, { type: 'array', cellNF: true }), nama = wb.SheetNames.filter(n => n.toLowerCase() !== 'petunjuk')[0] || wb.SheetNames[0], ws = wb.Sheets[nama];
  if (XLSX.SSF && XLSX.SSF.is_date) Object.keys(ws).forEach(k => { const c = ws[k]; if (k[0] === '!' || !c || c.t !== 'n' || !c.z || !XLSX.SSF.is_date(c.z)) return; const p = XLSX.SSF.parse_date_code(c.v); if (p) { c.t = 's'; c.v = p.y + '-' + ('0' + p.m).slice(-2) + '-' + ('0' + p.d).slice(-2); delete c.z; } });
  return XLSX.utils.sheet_to_json(ws, { defval: '', raw: true }).filter(o => Object.keys(o).some(k => String(o[k]).trim() !== ''));
}
function tabExcel() {
  $('#auBody').innerHTML = '<div class="card-pad" style="display:grid;gap:16px"><div class="note"><b>Cara pakai:</b> (1) Unduh templat → (2) isi satu baris per ASN (kolom “baru” boleh <b>dikosongkan</b>, akan dihitung otomatis dari Tabel Gaji) → (3) unggah → (4) <b>Pindai</b> untuk memeriksa → (5) <b>Buat usulan</b>. Pindai tidak menulis data apa pun.</div>' +
    '<div class="head-actions"><button type="button" class="btn btn-secondary" data-act="auTemplat"><i class="bi bi-download"></i> Unduh templat Excel</button></div>' +
    '<div class="field" style="margin:0"><label for="au-file">Berkas Excel (.xlsx / .xls)</label><input class="input" type="file" id="au-file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"><p class="hint" id="au-fi">' + (A.rows ? esc(A.namaBerkas) + ' — ' + A.rows.length + ' baris siap dipindai.' : 'Belum ada berkas.') + '</p></div>' +
    '<label class="check"><input type="checkbox" id="au-xnotif" checked> Kirim notifikasi ke ASN (WhatsApp/email sesuai pengaturan)</label>' +
    '<div class="head-actions"><button class="btn btn-outline" id="au-scan"' + (A.rows ? '' : ' disabled') + ' data-act="auPindai" data-dry="1"><i class="bi bi-search"></i> Pindai (tanpa menulis)</button><button class="btn btn-primary" id="au-go"' + (A.rows ? '' : ' disabled') + ' data-act="auPindai" data-dry="0"><i class="bi bi-send"></i> Buat usulan</button></div><div id="au-out"></div></div>';
  $('#au-file').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return; A.rows = null; A.namaBerkas = '';
    const info2 = $('#au-fi'), nonaktif = () => { $('#au-scan').disabled = $('#au-go').disabled = true; };
    if (!/\.xlsx?$/i.test(f.name)) { info2.textContent = 'Format tidak didukung. Gunakan berkas Excel (.xlsx atau .xls).'; e.target.value = ''; nonaktif(); return; }
    if (!GJ() || !GJ().butuhXlsx()) return;
    const rd = new FileReader(); rd.onload = () => { try { const rows = bacaExcel(rd.result); if (!rows.length) throw new Error('kosong'); if (!rows.some(o => Object.keys(o).some(k => /^nip$/i.test(String(k).trim())))) throw new Error('nip'); A.rows = rows; A.namaBerkas = f.name; info2.textContent = f.name + ' — ' + rows.length + ' baris siap dipindai.'; $('#au-scan').disabled = $('#au-go').disabled = false; }
      catch (x) { info2.textContent = x.message === 'kosong' ? 'Berkas tidak berisi data. Isi mulai baris 2 pada sheet pertama.' : 'Kolom “NIP” tidak ditemukan. Gunakan templat dari tombol Unduh dan jangan ubah judul kolom.'; nonaktif(); } };
    rd.readAsArrayBuffer(f);
  });
}
function jalankanExcel(dry) {
  if (!A.rows) return; const out = $('#au-out'), tombol = [$('#au-scan'), $('#au-go')]; tombol.forEach(b => { b.disabled = true; }); out.innerHTML = '<span class="spin"></span> <span class="muted">' + (dry ? 'Memindai…' : 'Membuat usulan — jangan tutup halaman…') + '</span>';
  api('apiAdminUsulanImpor', S.token, { rows: A.rows, dryRun: dry, notif: $('#au-xnotif').checked }).then(r => {
    const R = r.data.ringkas, hs = r.data.hasil;
    out.innerHTML = '<div class="alert ' + (dry ? 'info-a' : (R.ok ? 'ok-a' : 'warn-a')) + '"><i class="bi bi-info-circle"></i><span>' + (dry ? 'Hasil pindai — <b>belum ada usulan dibuat</b>. ' : '') + '<b>' + R.ok + '</b> baris ' + (dry ? 'siap' : 'berhasil dibuat') + ', <b>' + R.gagal + '</b> bermasalah dari ' + R.total + ' baris.' + (!dry && r.data.notif && r.data.notif.antri ? ' Notifikasi diantre: ' + r.data.notif.antri + ' pesan.' : '') + '</span></div>' +
      '<div class="tbl-wrap"><table class="tbl stack-sm"><thead><tr><th>Baris</th><th>Pegawai</th><th>Golongan</th><th>Masa kerja baru</th><th>Gaji pokok baru</th><th>Hasil</th></tr></thead><tbody>' + hs.map(h => '<tr><td class="first mono" data-l="Baris">' + h.baris + '</td><td data-l="Pegawai"><b>' + esc(h.nama || '—') + '</b><br><span class="mono xs muted">' + esc(h.nip) + '</span></td><td data-l="Golongan">' + (h.info ? esc(h.info.jenis) + ' ' + esc(h.info.golLama) + (h.info.golBaru !== h.info.golLama ? ' → ' + esc(h.info.golBaru) : '') : '—') + '</td><td data-l="Masa kerja baru">' + (h.info ? esc(h.info.masaBaru) : '—') + '</td>' +
        '<td data-l="Gaji pokok baru">' + (h.info ? '<b>' + rp(h.info.gajiBaru) + '</b><br><span class="xs muted">' + (h.info.sumber === 'tabel' ? 'dari Tabel Gaji' : 'isian Excel') + '</span>' : '—') + '</td><td data-l="Hasil"><span class="' + (h.ok ? 'ok' : 'bad') + '" style="font-weight:600">' + (h.ok ? '✓ ' : '✗ ') + esc(h.id ? h.id + ' — ' : '') + esc(h.pesan) + '</span></td></tr>').join('') + '</tbody></table></div>';
    if (!dry) { toast(r.message); refresh(true); A.rows = null; A.namaBerkas = ''; const fi = $('#au-fi'); if (fi) fi.textContent = 'Selesai — pilih berkas lain untuk melanjutkan.'; const inp = $('#au-file'); if (inp) inp.value = ''; }
  }).catch(e => { out.innerHTML = '<div class="alert err-a"><i class="bi bi-x-octagon"></i><span>' + esc(e.message) + '</span></div>'; })
    .then(() => { const a = $('#au-scan'), b = $('#au-go'); if (a && b) a.disabled = b.disabled = !A.rows; });
}

Object.assign(ACT, {
  auTab: el => { A.tab = el.dataset.t; isiTab(); isiBody(); },
  auIsiUlang: () => { [F.mbT, F.mbB, F.gb].forEach(s => { const e = $(s); if (e) delete e.dataset.auManual; }); gbManual = false; const gl = $('#au-gl-s'); if (gl && gl.value) $('#au-gb-s').value = gl.value; hitungAu(); },
  auReset: () => { tabManual(); },
  auLagi: () => { closeModal(); tabManual(); window.scrollTo(0, 0); },
  auLihat: el => { const id = el.dataset.id; closeModal(); go('usulan'); setTimeout(() => ACT.detail({ dataset: { id: id } }), 60); },
  auTemplat: templatExcel, auPindai: el => jalankanExcel(el.dataset.dry === '1')
});

K.registerPage('ajukanadmin', render);
K.addNav('Admin', ['ajukanadmin', 'bi-file-earmark-plus', 'Ajukan Usulan'], 'pegawai');

// Pintasan "Ajukan Usulan" di Dashboard dan halaman Usulan KGB (suntik tombol; tidak mengubah kode halaman tersebut)
function suntikTombol(sec) {
  if (!isAdmin() || !sec) return; const ha = sec.querySelector('.page-head .head-actions'); if (!ha || ha.querySelector('[data-act="go"][data-page="ajukanadmin"]')) return;
  const b = document.createElement('button'); b.className = 'btn btn-primary'; b.setAttribute('data-act', 'go'); b.setAttribute('data-page', 'ajukanadmin'); b.innerHTML = '<i class="bi bi-file-earmark-plus"></i> Ajukan Usulan'; ha.insertBefore(b, ha.firstChild);
}
['#p-dashboard', '#p-usulan'].forEach(s => { const sec = $(s); if (sec) { new MutationObserver(() => suntikTombol(sec)).observe(sec, { childList: true }); suntikTombol(sec); } });
})();
