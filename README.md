# AI Text Detector

Aplikasi web pengesanan teks AI dengan paparan laporan gaya Turnitin (split-view).
Dibina dengan **Node.js + Express**, **SQLite** (modul terbina dalam `node:sqlite`),
dan **HTML/CSS/JavaScript** di frontend.

> **Penafian:** Skor AI adalah anggaran statistik heuristik sahaja, bukan bukti
> mutlak bahawa sesuatu teks dijana AI.

---

## 1. Prasyarat

- **Node.js 22.5 atau lebih baharu** (disyorkan 24+).
  Semak: `node -v`
- npm (disertakan bersama Node.js).

> Nota Windows PowerShell: jika `npm` disekat oleh Execution Policy, gunakan
> `npm.cmd` sebagai ganti, atau jalankan sekali:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

---

## 2. Arahan Menjalankan (Terminal VS Code)

Buka folder projek dalam VS Code → `Terminal > New Terminal`, kemudian:

```powershell
# 1. (Jika projek masih kosong) mulakan projek Node
npm init -y

# 2. Pasang pakej
npm install express

# 3. Jalankan pelayan
npm start

# 4. Buka pelayar
start http://localhost:3000
```

Atau terus:

```powershell
node server.js
```

Mod pembangunan (auto-reload apabila fail berubah):

```powershell
npm run dev
```

Pelayan akan memaparkan:

```
AI Text Detector berjalan di http://localhost:3000
```

---

## 3. Struktur Fail

```
aidetector muas/
├── server.js            # Pelayan Express + endpoint API
├── db.js                # Lapisan SQLite (prepared statement, auto-cipta jadual)
├── analyzer.js          # Enjin analisis statistik (modular, mudah disambung ke AI)
├── package.json
├── detector.sqlite      # Dicipta automatik pada kali pertama dijalankan
└── public/
    ├── index.html       # Paparan split-view (input | laporan) + sejarah
    ├── style.css        # Gaya laporan ala Turnitin
    └── app.js           # Logik frontend (kiraan masa nyata, API, sejarah)
```

---

## 4. Ciri Utama

**Bahagian kiri (Input)**
- Textarea dengan kiraan perkataan / aksara masa nyata.
- Muat naik fail `.txt`.
- Butang **Analisis Teks** dan **Kosongkan**.

**Bahagian kanan (Laporan)**
- Bulatan skor peratusan AI keseluruhan + label keputusan.
- Metrik: purata panjang ayat, sisihan piawai, *burstiness*, kepelbagaian kosa
  kata, bilangan frasa transisi dan klise.
- Senarai ayat berpotensi tinggi dijana AI, dengan penanda warna
  (merah / jingga / hijau) dan penjelasan ringkas sebab ditandakan.

**Sejarah**
- Rekod disimpan dalam SQLite; klik **Buka** untuk memaparkan semula laporan
  lama, atau **Padam** untuk memadam rekod.

---

## 5. Endpoint API

| Kaedah | Laluan            | Keterangan                                  |
|--------|-------------------|---------------------------------------------|
| POST   | `/api/analyze`    | Analisis teks & simpan ke SQLite            |
| GET    | `/api/history`    | Senarai semakan terdahulu                   |
| GET    | `/api/scans/:id`  | Butiran penuh satu laporan                  |
| DELETE | `/api/scans/:id`  | Padam rekod                                 |

Contoh:

```powershell
$body = @{ text = "Teks anda di sini..." } | ConvertTo-Json
Invoke-RestMethod -Uri http://localhost:3000/api/analyze `
  -Method Post -ContentType "application/json" -Body $body
```

---

## 6. Menyambungkan ke Model / API AI Sebenar

Enjin dalam `analyzer.js` direka modular. Semua logik pemarkahan berada dalam
`analyzeText(rawText)` yang memulangkan kontrak tetap:

```js
{
  overall: { aiScore, verdict, flaggedCount, metrics },
  sentences: [ { index, text, score, flagged, reason } ]
}
```

Untuk meningkatkan ketepatan:

1. **Cipta modul baharu** (contohnya `ai-provider.js`) yang mengeksport fungsi
   `async function analyzeWithAI(text)` dan memulangkan kontrak yang sama.
2. **Gantikan panggilan** dalam `server.js`:

   ```js
   // sebelum
   const report = analyzeText(text);

   // selepas
   const report = await analyzeWithAI(text);
   ```

   (Jadikan pengendali `async` dan kekalkan `createScan(report, text)` —
   lapisan pangkalan data tidak perlu diubah.)
3. **Simpan kunci API** dalam pembolehubah alam, bukan dalam kod:

   ```powershell
   $env:AI_API_KEY = "kunci-anda"
   node server.js
   ```

4. **Padankan skor model** kepada skala 0–100 dan isi `reason` bagi setiap ayat
   (contohnya peratusan kebarangkalian model) supaya paparan laporan terus
   berfungsi tanpa perubahan frontend.

Pendekatan hibrid juga boleh digunakan: guna heuristik tempatan sebagai nilai
asas, kemudian campurkan skor model luaran (contohnya
`aiScore = 0.5 * heuristik + 0.5 * model`).

---

## 7. Deploy ke Cloudflare (Workers + D1)

Versi Cloudflare menggunakan **Workers** (serverless) dan **D1** (SQLite
serverless). Fail statik `public/` dihidang terus oleh Cloudflare.

Fail tambahan:

```
wrangler.toml   # konfigurasi Worker, assets + binding D1
schema.sql      # skema jadual untuk D1
src/index.js    # entry point Worker (routing API + assets)
src/db.js       # lapisan D1 (prepared statement)
```

### Langkah deploy

```powershell
# 1. Log masuk Cloudflare
npx wrangler login

# 2. Cipta pangkalan data D1
npx wrangler d1 create aidetector
# salin database_id daripada output

# 3. Tampal database_id ke wrangler.toml (gantikan GANTI_DENGAN_ID...)

# 4. Cipta jadual pada D1 (remote)
npx wrangler d1 execute aidetector --remote --file=schema.sql

# 5. Deploy
npx wrangler deploy
```

Selepas deploy, Cloudflare akan memaparkan URL, contohnya
`https://aidetector-muas.<subdomain>.workers.dev`.

### Ujian tempatan (emulasi Workers)

```powershell
npx wrangler dev
# buka http://localhost:8787
```

### Kemas kini selepas deploy

```powershell
git add -A; git commit -m "update"; git push
npx wrangler deploy
```

> Nota: `node:sqlite` (versi Express tempatan) tidak tersedia dalam Workers;
> itulah sebab `src/db.js` menggunakan binding D1. `analyzer.js` dikongsi oleh
> kedua-dua versi tanpa perubahan.