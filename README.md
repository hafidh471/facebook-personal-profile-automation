# Facebook personal profile automation

Automation ini dibuat seperti workflow Threads CDP, tapi targetnya Facebook personal profile lewat browser session yang sudah login.

Tidak ada password, cookie, token, atau data login yang disimpan di repo ini.

## Batasan penting

Facebook Graph API tidak mendukung posting otomatis ke personal profile. Karena itu workflow ini memakai Chromium CDP dan session browser yang sudah login.

Automation ini hanya untuk akun milik sendiri. Kalau Facebook menampilkan verifikasi, checkpoint, CAPTCHA, atau login challenge, selesaikan manual lewat browser/VNC. Script ini tidak mencoba bypass challenge.

## Alur kerja

1. Jalankan Chromium dengan remote debugging port `9222`.
2. Login Facebook secara manual di browser profile yang sama.
3. Script membuka `https://www.facebook.com/me`.
4. Script cek sinyal login.
5. Script membuka composer status.
6. Script mengisi caption.
7. Jika `DRY_RUN=true`, script berhenti sebelum klik Post.
8. Jika `DRY_RUN=false`, script klik Post.
9. Script membuka profile lagi dan mencari teks posting sebagai verifikasi.
10. Script hanya melaporkan sukses jika teks ditemukan di profile.

## Setup

```bash
npm install
cp .env.example .env
```

Isi `.env`:

```bash
FACEBOOK_PROFILE_URL=https://www.facebook.com/me
CHROME_CDP_URL=http://127.0.0.1:9222
CHROME_PROFILE_DIR=$HOME/facebook-profile-cdp
DRY_RUN=true
```

## Start Chromium CDP

```bash
npm run start:chrome
```

Cek CDP:

```bash
npm run check:chrome
```

Kalau belum login, buka browser/VNC memakai profile yang sama lalu login Facebook manual. Jangan simpan password di script.

## Generate konten

```bash
npm run draft
```

Output:

```text
out/next-post.txt
```

## Test isi composer tanpa posting

Pastikan `.env` masih:

```bash
DRY_RUN=true
```

Lalu jalankan:

```bash
npm run post -- --text-file=out/next-post.txt
```

## Posting beneran

Ubah `.env`:

```bash
DRY_RUN=false
```

Lalu:

```bash
npm run run
```

Output sukses:

```text
VERIFIED_POSTED_FACEBOOK_PERSONAL
...
```

Kalau output:

```text
UNVERIFIED
```

berarti tombol post mungkin sudah diklik, tapi teks belum ketemu di profile. Cek manual sebelum menjalankan ulang supaya tidak double post.

## Cron contoh

Jalankan tiap hari jam 10 pagi:

```bash
0 10 * * * cd /home/ubuntu/facebook-personal-profile-automation && /usr/bin/npm run run >> /home/ubuntu/logs/facebook-personal.log 2>&1
```

Saran: sebelum pakai cron, test manual dulu sampai `VERIFIED_POSTED_FACEBOOK_PERSONAL` muncul.

## Struktur

```text
facebook-personal-profile-automation/
├── content/posts.json
├── scripts/generate-content.js
├── scripts/post-facebook-personal-cdp.js
├── scripts/start-chromium-headless.sh
├── .env.example
├── .gitignore
├── package.json
└── README.md
```
