/* ============================================================
   SIM KGB — Modul CRM & Notifikasi (js/crm.js) • khusus Admin
   Tab: Kontak • Blast WA • Antrean • Pengaturan
   Memakai API bersama window.KGB dari app.js (tanpa duplikasi kode).
   Instan: dirender dari snapshot lokal, disegarkan di latar belakang.
   ============================================================ */
(function () {
'use strict';
const K = window.KGB; if (!K) return;
const { S, api, esc, toast, openModal, closeModal, mHead, pager, empty, tglJam, debounce, ACT, $, $$, store, jparse, copyText } = K;

const C = { tab: 'kontak', kontak: [], interaksi: [], blast: [], antrean: { hitung: {}, terakhir: [] }, status: {}, setting: null, ts: 0, muat: false,
  f: { q: '', status: '', segmen: '', pg: 1, per: 10 } };
const KEY = 'kgb_crm';
const spin = '<span class="spin sm"></span>';
const unitDari = k => String(k.Info || '').split(' • ')[0];

function pulihkan() { const d = jparse(store.get(KEY)); if (d && d.u === S.me.Username) { ['kontak', 'interaksi', 'blast', 'antrean', 'status'].forEach(k => { if (d[k]) C[k] = d[k]; }); C.ts = 0; } }
const simpan = debounce(() => { if (S.me) store.set(KEY, JSON.stringify({ u: S.me.Username, kontak: C.kontak, interaksi: C.interaksi.slice(-200), blast: C.blast, antrean: { hitung: C.antrean.hitung, terakhir: C.antrean.terakhir.slice(0, 20) }, status: C.status })); }, 400);

// ───────────────────────── Muat data (stale-while-revalidate) ─────────────────────────
function muat(paksa) {
  if (C.muat || (!paksa && Date.now() - C.ts < 20000)) return Promise.resolve();
  C.muat = true;
  return api('apiCrmBoot', S.token).then(r => {
    Object.assign(C, { kontak: r.data.kontak, interaksi: r.data.interaksi, blast: r.data.blast, antrean: r.data.antrean, status: r.data.status, ts: Date.now() });
    simpan(); if (S.page === 'crm') isiBody();
  }).catch(e => { if (e.code !== 'SESI') toast(e.message, 'error'); }).then(() => { C.muat = false; });
}

// ───────────────────────── Halaman ─────────────────────────
function render() {
  const sec = $('#p-crm');
  if (!sec.dataset.ready) {
    sec.dataset.ready = '1'; pulihkan();
    sec.innerHTML = '<div class="page-head"><div><h1>CRM &amp; Notifikasi</h1><p class="muted sm">Kelola kontak, kirim blast WhatsApp, dan pantau antrean notifikasi.</p></div><div class="head-actions" id="crmChips"></div></div>' +
      '<div class="card"><div id="crmTabs" class="tabs" role="tablist" aria-label="Menu CRM"></div><div id="crmBody"></div></div>';
  }
  isiTab(); isiBody(); muat(false);
}
function isiTab() {
  const t = [['kontak', 'Kontak', C.kontak.length], ['blast', 'Blast WA', C.blast.filter(b => b.Status === 'Berjalan').length || ''], ['antrean', 'Antrean', (C.antrean.hitung.Antri || 0) + (C.antrean.hitung.Gagal ? 0 : 0) || ''], ['setting', 'Pengaturan', '']];
  $('#crmTabs').innerHTML = t.map(x => '<button class="tab" role="tab" aria-selected="' + (C.tab === x[0]) + '" data-act="crmTab" data-t="' + x[0] + '">' + x[1] + (x[2] !== '' ? '<em>' + x[2] + '</em>' : '') + '</button>').join('');
  const s = C.status, chip = (ok, txt) => '<span class="badge ' + (ok ? 's-disetujui' : 's-diperiksa') + '">' + txt + '</span>';
  $('#crmChips').innerHTML = chip(s.waAktif, 'WhatsApp ' + (s.waAktif ? 'aktif' : 'nonaktif')) + chip(s.emailAktif, 'Email ' + (s.emailAktif ? 'aktif' : 'nonaktif')) + chip((s.trigger || {}).antrean, 'Pengiriman otomatis ' + ((s.trigger || {}).antrean ? 'aktif' : 'mati'));
}
function isiBody() { if (!$('#crmBody')) return; isiTab(); ({ kontak: tabKontak, blast: tabBlast, antrean: tabAntrean, setting: tabSetting })[C.tab](); }

// ───────────────────────── Tab: Kontak ─────────────────────────
function stWA(k) { return k.OptOut === 'YA' ? '<span class="badge s-ditolak">Opt-out</span>' : k.StatusWA === 'Terdaftar' ? '<span class="badge s-disetujui">WA aktif</span>' : k.StatusWA === 'Tidak Terdaftar' ? '<span class="badge s-ditolak">Bukan WA</span>' : k.NoWA ? '<span class="chip">Belum dicek</span>' : '<span class="muted xs">Tanpa nomor</span>'; }
function kontakTersaring() {
  const f = C.f, q = f.q.toLowerCase();
  return C.kontak.filter(k => {
    if (f.segmen && k.Segmen !== f.segmen) return false;
    if (f.status === 'OptOut') { if (k.OptOut !== 'YA') return false; } else if (f.status === 'Belum dicek') { if (k.StatusWA || !k.NoWA) return false; } else if (f.status === 'Tanpa nomor') { if (k.NoWA) return false; } else if (f.status && k.StatusWA !== f.status) return false;
    return !q || (k.Nama + ' ' + k.Email + ' ' + k.NoWA + ' ' + k.Tag + ' ' + k.Info).toLowerCase().indexOf(q) > -1;
  }).sort((a, b) => a.Nama.localeCompare(b.Nama));
}
function tabKontak() {
  const body = $('#crmBody');
  if (!$('#crmKB')) {
    const seg = Array.from(new Set(C.kontak.map(k => k.Segmen).filter(Boolean))).sort();
    body.innerHTML = '<div class="toolbar" style="border-top:1px solid var(--border)"><div class="grow" style="max-width:320px"><input id="crmQ" class="input" type="search" placeholder="Cari nama, nomor, tag, unit…" aria-label="Cari kontak" value="' + esc(C.f.q) + '"></div>' +
      '<select id="crmSeg" class="select" aria-label="Segmen"><option value="">Semua segmen</option>' + seg.map(s => '<option' + (C.f.segmen === s ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + '</select>' +
      '<select id="crmSt" class="select" aria-label="Status WhatsApp">' + ['', 'Terdaftar', 'Tidak Terdaftar', 'Belum dicek', 'Tanpa nomor', 'OptOut'].map(s => '<option value="' + s + '"' + (C.f.status === s ? ' selected' : '') + '>' + (s || 'Semua status WA') + '</option>').join('') + '</select>' +
      '<span class="grow"></span><button class="btn btn-secondary btn-sm" data-act="crmSync"><i class="bi bi-arrow-repeat"></i> Sinkronkan</button><button class="btn btn-secondary btn-sm" data-act="crmCek"><i class="bi bi-whatsapp"></i> Cek nomor WA</button><button class="btn btn-primary btn-sm" data-act="crmTambah"><i class="bi bi-person-plus"></i> Tambah</button></div><div id="crmKB"></div>';
    $('#crmQ').addEventListener('input', debounce(e => { C.f.q = e.target.value; C.f.pg = 1; isiKontak(); }, 200));
    $('#crmSeg').addEventListener('change', e => { C.f.segmen = e.target.value; C.f.pg = 1; isiKontak(); });
    $('#crmSt').addEventListener('change', e => { C.f.status = e.target.value; C.f.pg = 1; isiKontak(); });
  }
  isiKontak();
}
function isiKontak() {
  const list = kontakTersaring(), f = C.f; f.pg = Math.min(f.pg, Math.max(1, Math.ceil(list.length / f.per))); const part = list.slice((f.pg - 1) * f.per, f.pg * f.per);
  $('#crmKB').innerHTML = part.length ? '<div class="tbl-wrap"><table class="tbl stack-sm"><thead><tr><th>Kontak</th><th>No. WhatsApp</th><th>Segmen / unit</th><th>Tag</th><th>Terakhir dihubungi</th><th></th></tr></thead><tbody>' +
    part.map(k => '<tr><td class="first cell-main" data-l="Kontak"><strong>' + esc(k.Nama) + '</strong><span>' + esc(k.Email || '—') + '</span></td><td data-l="No. WhatsApp"><span class="mono">' + esc(k.NoWA || '—') + '</span> ' + stWA(k) + '</td>' +
      '<td data-l="Segmen / unit">' + esc(k.Segmen) + (k.Info ? '<br><span class="muted xs">' + esc(k.Info) + '</span>' : '') + '</td><td data-l="Tag">' + (k.Tag ? k.Tag.split(',').map(t => '<span class="chip">' + esc(t.trim()) + '</span>').join(' ') : '—') + '</td>' +
      '<td data-l="Terakhir dihubungi" class="mono nowrap">' + (k.TerakhirDihubungi ? tglJam(k.TerakhirDihubungi) : '—') + '</td><td class="cell-act"><button class="btn btn-outline btn-sm" data-act="crmBuka" data-id="' + esc(k.KontakID) + '">Detail</button></td></tr>').join('') +
    '</tbody></table></div>' + pager('crm', list.length, f.pg, f.per) : empty('bi-people', C.kontak.length ? 'Tidak ada kontak yang cocok' : 'Belum ada kontak', C.kontak.length ? 'Ubah kata kunci atau filter.' : 'Klik “Sinkronkan” untuk mengambil kontak dari data pegawai.');
}
function bukaKontak(id) {
  const k = C.kontak.find(x => x.KontakID === id) || {}, baru = !k.KontakID, v = x => esc(k[x] || '');
  const hist = C.interaksi.filter(i => i.KontakID === id).sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal))).slice(0, 12);
  openModal(mHead(baru ? 'Tambah kontak' : esc(k.Nama), baru ? '' : esc(k.KontakID) + ' • sumber: ' + esc(k.Sumber)) + '<div class="modal-body"><form id="kForm" novalidate>' +
    '<div class="row2"><div class="field"><label for="k-Nama">Nama<span class="req">*</span></label><input class="input" id="k-Nama" value="' + v('Nama') + '" autofocus></div><div class="field"><label for="k-NoWA">No. WhatsApp</label><input class="input" id="k-NoWA" inputmode="tel" placeholder="081234567890" value="' + v('NoWA') + '"></div></div>' +
    '<div class="row2"><div class="field"><label for="k-Email">Email</label><input class="input" id="k-Email" type="email" value="' + v('Email') + '"></div><div class="field"><label for="k-Segmen">Segmen</label><input class="input" id="k-Segmen" value="' + esc(k.Segmen || 'Umum') + '"></div></div>' +
    '<div class="field"><label for="k-Tag">Tag <span class="muted" style="font-weight:400">(pisahkan dengan koma)</span></label><input class="input" id="k-Tag" value="' + v('Tag') + '"></div>' +
    '<div class="field"><label for="k-Catatan">Catatan</label><textarea class="textarea" id="k-Catatan" maxlength="500">' + v('Catatan') + '</textarea></div>' +
    '<label class="check"><input type="checkbox" id="k-Opt"' + (k.OptOut === 'YA' ? ' checked' : '') + '> Opt-out: jangan kirim blast / pesan promosi ke kontak ini</label>' +
    '<div id="kErr" class="alert err-a" role="alert" hidden style="margin-top:12px"><i class="bi bi-exclamation-circle"></i><span></span></div></form>' +
    (baru ? '' : '<div><h4>Catat interaksi</h4><div class="row3"><select id="i-Kanal" class="select" aria-label="Kanal">' + ['TELEPON', 'WA', 'EMAIL', 'KUNJUNGAN', 'LAIN'].map(x => '<option>' + x + '</option>').join('') + '</select><select id="i-Arah" class="select" aria-label="Arah"><option>Keluar</option><option>Masuk</option></select><button class="btn btn-secondary" id="iSimpan" type="button">Catat</button></div><input class="input" id="i-Ring" style="margin-top:8px" placeholder="Ringkasan percakapan…" maxlength="300"></div>' +
      '<div><h4>Riwayat interaksi</h4><ul class="tl" id="kHist">' + (hist.length ? hist.map(h => '<li><b>' + esc(h.Kanal) + ' • ' + esc(h.Arah) + '</b> — ' + esc(h.Ringkasan) + '<time>' + tglJam(h.Tanggal) + ' • ' + esc(h.Oleh) + '</time></li>').join('') : '<li>Belum ada interaksi.</li>') + '</ul></div>') +
    '</div><div class="modal-foot"><button class="btn btn-secondary" data-act="closeModal">Tutup</button><button class="btn btn-primary" id="kSimpan" type="button">Simpan</button></div>', { size: 'lg' });
  $('#kSimpan').onclick = function () {
    const er = $('#kErr'); er.hidden = true; const btn = this; btn.disabled = true; btn.innerHTML = spin;
    api('apiCrmSimpan', S.token, { KontakID: k.KontakID || '', Nama: $('#k-Nama').value, NoWA: $('#k-NoWA').value, Email: $('#k-Email').value, Segmen: $('#k-Segmen').value, Tag: $('#k-Tag').value, Catatan: $('#k-Catatan').value, OptOut: $('#k-Opt').checked ? 'YA' : '' }).then(r => {
      const i = C.kontak.findIndex(x => x.KontakID === r.data.kontak.KontakID); if (i > -1) C.kontak[i] = r.data.kontak; else C.kontak.push(r.data.kontak);
      simpan(); closeModal(); isiBody(); toast(r.message);
    }).catch(e => { er.hidden = false; er.querySelector('span').textContent = e.message; btn.disabled = false; btn.textContent = 'Simpan'; });
  };
  const bi = $('#iSimpan'); if (bi) bi.onclick = function () {
    const btn = this; btn.disabled = true; btn.innerHTML = spin;
    api('apiCrmInteraksi', S.token, { kontakId: id, kanal: $('#i-Kanal').value, arah: $('#i-Arah').value, ringkasan: $('#i-Ring').value }).then(r => {
      C.interaksi.push(r.data.interaksi); const i = C.kontak.findIndex(x => x.KontakID === id); if (i > -1) C.kontak[i] = r.data.kontak; simpan(); isiKontak(); toast(r.message);
      const ul = $('#kHist'); if (ul) { const li = document.createElement('li'); li.innerHTML = '<b>' + esc(r.data.interaksi.Kanal) + ' • ' + esc(r.data.interaksi.Arah) + '</b> — ' + esc(r.data.interaksi.Ringkasan) + '<time>' + tglJam(r.data.interaksi.Tanggal) + '</time>'; ul.insertBefore(li, ul.firstChild); }
      $('#i-Ring').value = '';
    }).catch(e => toast(e.message, 'error')).then(() => { btn.disabled = false; btn.textContent = 'Catat'; });
  };
}

// ───────────────────────── Tab: Blast WA ─────────────────────────
function peringatan() {
  const s = C.status, p = [];
  if (!s.tokenSet) p.push('Token Fonnte belum diisi — buka tab <b>Pengaturan</b>.'); else if (!s.waAktif) p.push('WhatsApp belum diaktifkan di tab <b>Pengaturan</b>.');
  if (!(s.trigger || {}).antrean) p.push('Pengiriman otomatis belum aktif — pesan baru terkirim saat Anda menekan <b>Proses sekarang</b> di tab Antrean, atau aktifkan pemicu di tab Pengaturan.');
  return p.length ? '<div class="alert warn-a" style="margin:16px 18px 0"><i class="bi bi-exclamation-triangle"></i><span>' + p.join('<br>') + '</span></div>' : '';
}
function tabBlast() {
  const units = Array.from(new Set(C.kontak.map(unitDari).filter(Boolean))).sort(), seg = Array.from(new Set(C.kontak.map(k => k.Segmen).filter(Boolean))).sort();
  const sebelumnya = $('#blForm') ? { j: $('#bl-judul').value, p: $('#bl-pesan').value } : null;
  $('#crmBody').innerHTML = peringatan() + '<div class="card-pad" style="display:grid;gap:16px"><div><h3>Blast baru</h3><p class="sm muted">Pesan dikirim bertahap per batch dengan jeda acak agar nomor aman. Kontak opt-out dan nomor bukan WhatsApp otomatis dilewati.</p></div>' +
    '<form id="blForm" novalidate><div class="field"><label for="bl-judul">Judul (internal)</label><input class="input" id="bl-judul" maxlength="80"></div>' +
    '<div class="field"><label for="bl-pesan">Isi pesan</label><textarea class="textarea" id="bl-pesan" maxlength="900" placeholder="Halo {nama}, …"></textarea><p class="hint">Variabel: <span class="mono">{nama}</span> <span class="mono">{institusi}</span> <span class="mono">{link}</span>. Gunakan *teks* untuk huruf tebal.</p></div>' +
    '<div class="row3"><div class="field"><label for="bl-seg">Segmen</label><select id="bl-seg" class="select"><option value="">Semua</option>' + seg.map(s => '<option>' + esc(s) + '</option>').join('') + '</select></div><div class="field"><label for="bl-unit">Unit kerja</label><select id="bl-unit" class="select"><option value="">Semua</option>' + units.map(s => '<option>' + esc(s) + '</option>').join('') + '</select></div><div class="field"><label for="bl-tag">Tag</label><input class="input" id="bl-tag" placeholder="mis. vip"></div></div>' +
    '<div class="row3"><div class="field"><label for="bl-batch">Ukuran batch / menit</label><select id="bl-batch" class="select"><option>10</option><option>20</option><option>50</option></select></div><div class="field"><label for="bl-jeda">Jeda antar pesan</label><select id="bl-jeda" class="select"><option value="3">±3 detik</option><option value="5" selected>±5 detik</option><option value="8">±8 detik</option></select></div><label class="check" style="align-self:end"><input type="checkbox" id="bl-ter"> Hanya nomor terverifikasi WA</label></div>' +
    '<div id="blHasil" class="note" hidden></div><div class="head-actions"><button type="button" class="btn btn-secondary" data-act="crmBlastHitung"><i class="bi bi-calculator"></i> Hitung sasaran</button><button type="button" class="btn btn-primary" data-act="crmBlastKirim"><i class="bi bi-send"></i> Jadwalkan blast</button></div></form></div>' +
    '<div style="border-top:1px solid var(--border)"><div class="card-head"><h3>Riwayat blast</h3></div>' + (C.blast.length ? '<div class="tbl-wrap"><table class="tbl stack-sm"><thead><tr><th>Blast</th><th>Progres</th><th>Status</th><th>Dibuat</th><th></th></tr></thead><tbody>' +
      C.blast.map(b => { const tot = Number(b.Total) || 1, ok = Number(b.Terkirim) || 0, gg = Number(b.Gagal) || 0, pct = Math.round((ok + gg) / tot * 100);
        return '<tr><td class="first cell-main" data-l="Blast"><strong>' + esc(b.Judul) + '</strong><span class="mono">' + esc(b.BlastID) + ' • batch ' + esc(b.UkuranBatch) + ' • jeda ' + esc(b.JedaDetik) + ' dtk</span></td><td data-l="Progres" style="min-width:180px"><div class="progress" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pct + '%"></i></div><span class="xs muted">' + ok + ' terkirim • ' + gg + ' gagal • dari ' + b.Total + '</span></td>' +
          '<td data-l="Status"><span class="badge ' + (b.Status === 'Selesai' ? 's-disetujui' : b.Status === 'Berjalan' ? 's-diperiksa' : 's-ditolak') + '">' + esc(b.Status) + '</span></td><td data-l="Dibuat" class="mono nowrap">' + tglJam(b.Tanggal) + '</td><td class="cell-act">' + (b.Status === 'Berjalan' ? '<button class="btn btn-danger btn-sm" data-act="crmBlastStop" data-id="' + esc(b.BlastID) + '">Hentikan</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' : empty('bi-megaphone', 'Belum ada blast', 'Blast yang Anda jadwalkan akan tampil di sini.')) + '</div>';
  if (sebelumnya) { $('#bl-judul').value = sebelumnya.j; $('#bl-pesan').value = sebelumnya.p; }
}
function sasaranForm() { return { segmen: $('#bl-seg').value, unit: $('#bl-unit').value, tag: $('#bl-tag').value.trim(), hanyaTerdaftar: $('#bl-ter').checked }; }
function blastBody(dry) { return { judul: $('#bl-judul').value, pesan: $('#bl-pesan').value, sasaran: sasaranForm(), ukuranBatch: Number($('#bl-batch').value), jedaDetik: Number($('#bl-jeda').value), dryRun: dry }; }

// ───────────────────────── Tab: Antrean ─────────────────────────
function tabAntrean() {
  const h = C.antrean.hitung || {}, tile = (j, n, c) => '<div style="padding:14px 16px;border:1px solid var(--border);border-radius:12px"><div class="xs muted" style="font-weight:700;letter-spacing:.05em;text-transform:uppercase">' + j + '</div><div style="font-size:26px;font-weight:700;color:' + c + '">' + (n || 0) + '</div></div>';
  const rows = C.antrean.terakhir || [];
  $('#crmBody').innerHTML = peringatan() + '<div class="card-pad" style="display:grid;gap:16px"><div style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">' + tile('Antri', h.Antri, 'var(--text)') + tile('Diproses', h.Proses, 'var(--primary)') + tile('Terkirim', h.Terkirim, '#16A34A') + tile('Gagal', h.Gagal, '#DC2626') + tile('Batal', h.Batal, 'var(--muted)') + '</div>' +
    '<div class="head-actions"><button class="btn btn-primary btn-sm" data-act="crmProses"><i class="bi bi-lightning-charge"></i> Proses sekarang</button><button class="btn btn-secondary btn-sm" data-act="crmSegar"><i class="bi bi-arrow-clockwise"></i> Segarkan</button></div></div>' +
    (rows.length ? '<div class="tbl-wrap" style="border-top:1px solid var(--border)"><table class="tbl stack-sm"><thead><tr><th>Penerima</th><th>Kanal</th><th>Kejadian</th><th>Status</th><th>Dibuat</th><th>Keterangan</th></tr></thead><tbody>' +
      rows.map(r => '<tr><td class="first cell-main" data-l="Penerima"><strong>' + esc(r.Nama || '—') + '</strong><span class="mono">' + esc(r.Tujuan) + '</span></td><td data-l="Kanal"><span class="chip">' + esc(r.Kanal) + '</span></td><td data-l="Kejadian" class="xs">' + esc(r.Event) + (r.BlastID ? '<br><span class="muted">' + esc(r.BlastID) + '</span>' : '') + '</td>' +
        '<td data-l="Status"><span class="badge ' + (r.Status === 'Terkirim' ? 's-disetujui' : r.Status === 'Gagal' ? 's-ditolak' : r.Status === 'Batal' ? 's-perbaikan' : 's-diperiksa') + '">' + esc(r.Status) + '</span></td><td data-l="Dibuat" class="mono nowrap">' + tglJam(r.DibuatPada) + '</td><td data-l="Keterangan" class="xs">' + esc(r.Respon || '') + (Number(r.Percobaan) > 0 && r.Status !== 'Terkirim' ? ' (percobaan ' + esc(r.Percobaan) + ')' : '') + '</td></tr>').join('') + '</tbody></table></div>' : empty('bi-inbox', 'Antrean kosong', 'Notifikasi yang dikirim sistem akan tercatat di sini.'));
}

// ───────────────────────── Tab: Pengaturan ─────────────────────────
function tabSetting() {
  const s = C.setting, body = $('#crmBody');
  if (!s) { body.innerHTML = '<div class="empty"><span class="spin"></span><p class="sm" style="margin-top:8px">Memuat pengaturan…</p></div>'; api('apiNotifSetting', S.token).then(r => { C.setting = r.data; if (S.page === 'crm' && C.tab === 'setting') tabSetting(); }).catch(e => { body.innerHTML = '<div class="alert err-a" style="margin:18px"><i class="bi bi-x-octagon"></i><span>' + esc(e.message) + '</span></div>'; }); return; }
  const tr = s.trigger || {};
  body.innerHTML = '<form id="stForm" class="card-pad" style="display:grid;gap:18px" novalidate>' +
    '<div><h3>Kanal & kredensial</h3><p class="sm muted">Token Fonnte disimpan di Script Properties server dan tidak pernah dikirim kembali ke browser.</p></div>' +
    '<div class="row2"><div class="field"><label for="st-token">Token Fonnte</label><input class="input" id="st-token" type="password" autocomplete="off" placeholder="' + (s.tokenSet ? esc(s.tokenMask) + ' (tersimpan — kosongkan untuk tetap)' : 'Tempel token dari dashboard Fonnte') + '"><p class="hint">' + (s.tokenSet ? '<button type="button" class="link" data-act="crmHapusToken">Hapus token tersimpan</button>' : 'Belum ada token tersimpan.') + '</p></div>' +
    '<div style="display:grid;gap:4px;align-content:start"><label class="check"><input type="checkbox" id="st-wa"' + (s.waAktif ? ' checked' : '') + '> Aktifkan notifikasi WhatsApp</label><label class="check"><input type="checkbox" id="st-em"' + (s.emailAktif ? ' checked' : '') + '> Aktifkan notifikasi Email' + (s.sisaEmail != null ? ' <span class="muted xs">(sisa kuota hari ini: ' + s.sisaEmail + ')</span>' : '') + '</label></div></div>' +
    '<div class="row2"><div class="field"><label for="st-ins">Nama institusi (di pesan)</label><input class="input" id="st-ins" maxlength="80" value="' + esc(s.institusi) + '"></div><div class="field"><label for="st-url">Alamat aplikasi (variabel {link})</label><input class="input" id="st-url" placeholder="https://username.github.io/sim-kgb/" value="' + esc(s.appUrl || window.location.href.split('#')[0]) + '"></div></div>' +
    '<div class="card-pad" style="border:1px solid var(--border);border-radius:12px"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div class="grow"><b>Pengiriman otomatis</b><p class="sm muted">Pemicu tiap 1 menit mengirim antrean + pemanasan cache tiap 5 menit. Status: <b>' + (tr.antrean ? 'aktif' : 'mati') + '</b>' + (tr.catatan ? ' (' + esc(tr.catatan) + ')' : '') + '</p></div><button type="button" class="btn ' + (tr.antrean ? 'btn-secondary' : 'btn-primary') + ' btn-sm" data-act="crmTrigger" data-on="' + (tr.antrean ? '0' : '1') + '">' + (tr.antrean ? 'Matikan' : 'Aktifkan') + '</button></div></div>' +
    '<div><h3>Kejadian & templat pesan</h3><p class="sm muted">Variabel: <span class="mono">{nama} {id} {gajiBaru} {tmt} {catatan} {link} {institusi}</span>. Pesan status ditunda ±1 menit agar tombol “Urungkan” admin aman.</p></div>' +
    Object.keys(s.matriks).map(k => { const m = s.matriks[k]; return '<div class="card-pad" style="border:1px solid var(--border);border-radius:12px;display:grid;gap:10px" data-ev="' + k + '"><div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center"><b class="grow">' + esc(m.label) + '</b><label class="check"><input type="checkbox" class="ev-wa"' + (m.wa ? ' checked' : '') + '> WhatsApp</label><label class="check"><input type="checkbox" class="ev-em"' + (m.email ? ' checked' : '') + '> Email</label></div>' +
      '<input class="input ev-sub" aria-label="Subjek email" value="' + esc(m.subjek) + '" maxlength="120"><textarea class="textarea ev-pes" aria-label="Isi pesan" maxlength="1000" data-def="' + esc(m.bawaanPesan) + '" data-defs="' + esc(m.bawaanSubjek) + '">' + esc(m.pesan) + '</textarea><div><button type="button" class="btn btn-ghost btn-sm" data-act="crmResetTpl">Pulihkan templat bawaan</button></div></div>'; }).join('') +
    '<div id="stErr" class="alert err-a" role="alert" hidden><i class="bi bi-exclamation-circle"></i><span></span></div>' +
    '<div class="head-actions"><button class="btn btn-primary" type="submit" id="stSimpan">Simpan pengaturan</button><button type="button" class="btn btn-secondary" data-act="crmUji" data-k="WA"><i class="bi bi-whatsapp"></i> Uji kirim WhatsApp</button><button type="button" class="btn btn-secondary" data-act="crmUji" data-k="EMAIL"><i class="bi bi-envelope"></i> Uji kirim email</button></div></form>';
  $('#stForm').addEventListener('submit', simpanSetting);
}
function simpanSetting(ev) {
  ev.preventDefault();
  const er = $('#stErr'), btn = $('#stSimpan'); er.hidden = true; btn.disabled = true; btn.innerHTML = spin + ' Menyimpan…';
  const matriks = {}; $$('#stForm [data-ev]').forEach(c => { matriks[c.dataset.ev] = { wa: $('.ev-wa', c).checked, email: $('.ev-em', c).checked, subjek: $('.ev-sub', c).value, pesan: $('.ev-pes', c).value }; });
  const body = { waAktif: $('#st-wa').checked, emailAktif: $('#st-em').checked, institusi: $('#st-ins').value, appUrl: $('#st-url').value, matriks: matriks }; const tk = $('#st-token').value.trim(); if (tk) body.fonnteToken = tk;
  api('apiNotifSimpan', S.token, body).then(() => { toast('Pengaturan notifikasi disimpan.'); C.setting = null; return api('apiNotifSetting', S.token).then(r => { C.setting = r.data; C.status = Object.assign({}, C.status, { waAktif: r.data.waAktif, tokenSet: r.data.tokenSet, emailAktif: r.data.emailAktif, trigger: r.data.trigger }); simpan(); if (C.tab === 'setting') isiBody(); }); })
    .catch(e => { er.hidden = false; er.querySelector('span').textContent = e.message; btn.disabled = false; btn.textContent = 'Simpan pengaturan'; });
}

// ───────────────────────── Aksi ─────────────────────────
Object.assign(ACT, {
  crmTab: el => { C.tab = el.dataset.t; isiBody(); if (C.tab === 'antrean' || C.tab === 'blast') muat(true); },
  crmBuka: el => bukaKontak(el.dataset.id), crmTambah: () => bukaKontak(''),
  crmSegar: () => muat(true).then(() => toast('Data diperbarui.')),
  crmSync: el => { el.disabled = true; api('apiCrmSync', S.token).then(r => { toast(r.message); return muat(true); }).catch(e => toast(e.message, 'error')).then(() => { el.disabled = false; }); },
  crmCek: el => { el.disabled = true; el.innerHTML = spin + ' Mengecek…'; api('apiCrmCekWA', S.token, null).then(r => { toast(r.message, r.data.dicek ? 'success' : 'warn'); return muat(true); }).catch(e => toast(e.message, 'error')).then(() => { el.disabled = false; el.innerHTML = '<i class="bi bi-whatsapp"></i> Cek nomor WA'; }); },
  crmBlastHitung: el => {
    const box = $('#blHasil'); box.hidden = false; box.innerHTML = spin + ' Menghitung…'; el.disabled = true;
    api('apiBlastBuat', S.token, blastBody(true)).then(r => { const d = r.data; box.innerHTML = '<b>' + d.jumlah + ' kontak</b> memenuhi kriteria' + (d.jumlah > d.batas ? ' <span style="color:#DC2626">(melebihi batas ' + d.batas + ' — persempit filter)</span>' : '') + '.' + (d.contoh.length ? '<br><span class="xs muted">Contoh: ' + d.contoh.map(c => esc(c.Nama) + ' (' + esc(c.NoWA) + ')').join(', ') + '</span>' : ''); })
      .catch(e => { box.innerHTML = esc(e.message); }).then(() => { el.disabled = false; });
  },
  crmBlastKirim: () => {
    const b = blastBody(false); if (!b.judul.trim() || !b.pesan.trim()) { toast('Judul dan isi pesan wajib diisi.', 'warn'); return; }
    api('apiBlastBuat', S.token, blastBody(true)).then(r => {
      if (!r.data.jumlah) { toast('Tidak ada kontak yang memenuhi kriteria.', 'warn'); return; }
      const menit = Math.ceil(r.data.jumlah / b.ukuranBatch);
      openModal(mHead('Jadwalkan blast?') + '<div class="modal-body"><p>Pesan akan dikirim ke <b>' + r.data.jumlah + ' kontak</b> dalam ±' + menit + ' menit (' + b.ukuranBatch + ' pesan per menit, jeda ±' + b.jedaDetik + ' detik).</p><div class="note" style="white-space:pre-wrap">' + esc(b.pesan) + '</div></div><div class="modal-foot"><button class="btn btn-secondary" data-act="closeModal">Batal</button><button class="btn btn-primary" id="blGo">Ya, jadwalkan</button></div>', { size: 'sm' });
      $('#blGo').onclick = function () {
        this.disabled = true; this.innerHTML = spin;
        api('apiBlastBuat', S.token, b).then(x => { closeModal(); toast(x.message); return muat(true); }).catch(e => { closeModal(); toast(e.message, 'error'); });
      };
    }).catch(e => toast(e.message, 'error'));
  },
  crmBlastStop: el => { el.disabled = true; api('apiBlastStop', S.token, el.dataset.id).then(r => { toast(r.message); return muat(true); }).catch(e => { toast(e.message, 'error'); el.disabled = false; }); },
  crmProses: el => { el.disabled = true; el.innerHTML = spin + ' Memproses…'; api('apiProsesAntrian', S.token).then(r => { C.antrean = r.data.antrean; simpan(); const p = r.data.proses || {}; toast(p.diproses ? 'Diproses ' + p.diproses + ' pesan (' + (p.terkirim || 0) + ' terkirim, ' + (p.gagal || 0) + ' gagal).' : 'Tidak ada pesan yang siap dikirim.', p.diproses ? 'success' : 'warn'); isiBody(); }).catch(e => toast(e.message, 'error')).then(() => { if ($('[data-act="crmProses"]')) { const b = $('[data-act="crmProses"]'); b.disabled = false; b.innerHTML = '<i class="bi bi-lightning-charge"></i> Proses sekarang'; } }); },
  crmTrigger: el => { el.disabled = true; api('apiAktifkanTrigger', S.token, el.dataset.on === '1').then(r => { toast(r.message); C.status.trigger = r.data; if (C.setting) C.setting.trigger = r.data; simpan(); isiBody(); }).catch(e => { toast(e.message, 'error'); el.disabled = false; }); },
  crmHapusToken: () => { openModal(mHead('Hapus token Fonnte?') + '<div class="modal-body"><p>WhatsApp akan dinonaktifkan sampai token baru diisi.</p></div><div class="modal-foot"><button class="btn btn-secondary" data-act="closeModal">Batal</button><button class="btn btn-danger" id="htGo">Hapus token</button></div>', { size: 'sm' }); $('#htGo').onclick = function () { this.disabled = true; api('apiNotifSimpan', S.token, { hapusToken: true }).then(() => { closeModal(); C.setting = null; C.status.tokenSet = false; C.status.waAktif = false; toast('Token dihapus.'); isiBody(); }).catch(e => { closeModal(); toast(e.message, 'error'); }); }; },
  crmResetTpl: el => { const c = el.closest('[data-ev]'), t = $('.ev-pes', c); t.value = t.dataset.def; $('.ev-sub', c).value = t.dataset.defs; },
  crmUji: el => {
    const wa = el.dataset.k === 'WA';
    openModal(mHead(wa ? 'Uji kirim WhatsApp' : 'Uji kirim email') + '<form id="ujForm" novalidate><div class="modal-body"><div class="field"><label for="uj-t">' + (wa ? 'Nomor tujuan' : 'Email tujuan') + '</label><input class="input" id="uj-t" ' + (wa ? 'inputmode="tel" placeholder="081234567890"' : 'type="email"') + ' autofocus></div><p class="hint">Mengirim 1 pesan uji langsung (tidak lewat antrean). Simpan pengaturan lebih dulu bila baru mengisi token.</p><div id="ujOut"></div></div><div class="modal-foot"><button type="button" class="btn btn-secondary" data-act="closeModal">Tutup</button><button type="submit" class="btn btn-primary" id="ujGo">Kirim uji</button></div></form>', { size: 'sm' });
    $('#ujForm').addEventListener('submit', ev => {
      ev.preventDefault(); const b = $('#ujGo'), out = $('#ujOut'); b.disabled = true; b.innerHTML = spin;
      api('apiNotifUji', S.token, { kanal: el.dataset.k, tujuan: $('#uj-t').value }).then(r => { out.innerHTML = '<div class="alert ' + (r.data.ok ? 'ok-a' : 'err-a') + '"><i class="bi ' + (r.data.ok ? 'bi-check-circle' : 'bi-x-octagon') + '"></i><span>' + (r.data.ok ? esc(r.message) : esc(r.message) + ': ' + esc(r.data.respon)) + '</span></div>'; })
        .catch(e => { out.innerHTML = '<div class="alert err-a"><i class="bi bi-x-octagon"></i><span>' + esc(e.message) + '</span></div>'; }).then(() => { b.disabled = false; b.textContent = 'Kirim uji'; });
    });
  }
});
const pgAsli = ACT.pg;
ACT.pg = el => { if (el.dataset.t === 'crm') { C.f.pg = Number(el.dataset.pg); isiKontak(); } else pgAsli(el); };

K.registerPage('crm', render);
K.addNav('Admin', ['crm', 'bi-megaphone', 'CRM & Notifikasi'], 'pengaturan');
})();
