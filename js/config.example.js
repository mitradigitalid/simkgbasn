/* ============================================================
   CONTOH KONFIGURASI — salin menjadi config.js bila belum ada.
   Berkas config.js TIDAK ikut paket pembaruan, sehingga URL Anda tidak tertimpa.
   GAS_URL = URL Web App Apps Script (berakhiran /exec)
   Cara dapat: Apps Script → Deploy → Kelola deployment → salin "URL aplikasi web"
   ============================================================ */
window.APP_CONFIG = {
  GAS_URL: 'GANTI_DENGAN_URL_EXEC_APPS_SCRIPT',
  TIMEOUT_MS: 90000,   // batas tunggu per permintaan
  IDLE_MENIT: 15       // logout otomatis saat tidak aktif (menit); 0 = mati
};
