# Bharat IQ Live — Kahoot-Style Quiz (GitHub Pages + Firebase Spark)

A 100% free, zero-build, Kahoot-style live quiz app designed for **GitHub Pages** and **Firebase's no-cost Spark plan**.

## Key Features
- **Separate Host/Admin & Player Flows**
  - `admin.html` — Protected by **Firebase Authentication** (Email/Password). Upload multiple CSV quiz packs, pick themes (`midnight`, `saffron`, `emerald`, `light`), generate a **6-digit PIN + QR code**, and control the live game.
  - `index.html` — **No login required** for players. Players either scan the QR code (`index.html?pin=123456`) or enter the PIN directly on your GitHub Pages URL.
- **Locked `100dvh` Responsive Layout:** Fits questions, optional Question/Reveal images, options, and the distinct "Behind the Scenes" note card on one screen without scrolling.
- **Separate Question & Reveal Images:** Add optional `questionImage` and `revealImage` URL columns to your CSV (free external image URLs keep you well under Firebase Spark limits).

## Free Firebase Setup (Spark Plan)
1. In the **Firebase Console**, enable:
   - **Authentication** → Sign-in method → **Email/Password** (add your admin email/password in the Users tab).
   - **Realtime Database** → Create database (Spark plan supports 100 simultaneous connections, 1 GB stored, 10 GB/month downloaded).
2. Paste your Firebase config into `firebase-config.js` (and optionally list your email in `ALLOWED_ADMIN_EMAILS`).
3. In **Realtime Database → Rules**, paste the contents of `database.rules.json` and click **Publish**.
4. Push this folder to GitHub and enable **Settings → Pages** (`main` branch, `/ (root)`).
