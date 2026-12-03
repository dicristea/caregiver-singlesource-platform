# CareCircle: technical & backend handoff

For developers: how to run, test and extend CareCircle. The product overview is in the [README](README.md).

React + TypeScript + Vite, deployed on Vercel (Hobby). The whole demo runs in the browser plus one small Vercel Function for push. Working rules for people and AI assistants are in [CLAUDE.md](CLAUDE.md).

## Run it

```bash
npm install
npm run dev     # http://localhost:5173 (desktop shows an iPhone frame)
npm run build   # type-check + production build (must pass before every commit)
npm run lint
```

Reset the story in the app: **Settings → Reset demo**.

## Test on Vercel and an iPhone

1. Push a branch and open a PR into `main`. Vercel comments with a preview URL (`carecircle-caregiverplatform-git-<branch>-dicristea.vercel.app`).
2. On the iPhone, open the preview in Safari → Share → **Add to Home Screen**, and open it from the icon. iOS only allows web notifications for Home Screen apps.
3. **Scan:** + → Scan a document → one shutter tap per page → **Done**. Expect review cards with page numbers and the line "Read on this phone." A yellow note means the photo couldn't be read and the sample was shown instead.
4. **Remind:** keep a card, tap **Add reminder**, then **Done**. You land on Elena → Reminders. Tap **Remind now**, or **In 10 s** and lock the phone. Expect a real notification.
5. Merge to `main`. Production redeploys in about a minute.

### Environment variables (push only)

`api/push.ts` needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. Generate them with `npx web-push generate-vapid-keys` (no account needed) and keep a local copy in `.env.local` (git-ignored). Never commit them.

In Vercel: Project → **Settings → Environments** → click **Production** → **Environment Variables** → Add (you can paste the whole `.env.local` into the key field). Repeat for **Preview**, then redeploy. Without them the button falls back to a notification shown by the page, then to the in-app preview. Only the Vercel project owner (Diana) can add variables or see function logs.

## How it works

- **Reading** (`src/lib/ocr.ts`, `src/api/httpApi.ts`): each page is rotated, scaled to 2000 px, turned high-contrast grayscale and read by **Tesseract.js** (open source) in a Web Worker on the phone. The engine and English model (about 7 MB, cached after the first scan) are copied into `public/tesseract/` by `scripts/copy-tesseract.mjs` before `dev` and `build`, so the app serves them itself.
- **Understanding** (`src/lib/parseDocument.ts`): rules, not AI. It finds headings (ALL-CAPS or sentence case) and bullets, cleans OCR noise, and turns them into cards: medication, how to take, avoid, warning signs, ER signs, follow-up, plus suggested reminders. Card text is the document's own words. Tested on the sample handout and a real Epic after-visit summary.
- **Remind now** (`src/lib/push.ts` → `api/push.ts` → `public/sw.js`): the phone subscribes to Web Push, then sends its own subscription with the message. The function waits up to 15 s if asked, then sends the push. Nothing is stored.
- **State** (`src/state/AppStore.tsx`): saved on the device (localStorage). There are no accounts yet.

```
api/push.ts            Vercel Function: Web Push
scripts/               copies the OCR engine into public/tesseract
src/api/contract.ts    THE boundary between UI and backend (CareCircleApi)
src/api/httpApi.ts     what the app uses today (on-device OCR + storage + push)
src/api/mockApi.ts     sample data and on-device storage
src/lib/               ocr, parseDocument, push, notify
src/screens/           one file per screen (scan flow in screens/scan/)
src/components/        ui primitives, layout, domain components
public/sample/         synthetic 2-page pharmacy handout (watermarked)
```

## Backend handoff

The UI only talks to `CareCircleApi` in `src/api/contract.ts`. To add a server, implement it (for example in a new `httpApi`) and export it from `src/api/index.ts`. Screens don't change. If a shape must change, change the contract first, then the mock and the UI.

**Next, in order:**

1. **Accounts and sync.** Persist privacy settings, reviews and reminders, and enforce sharing on the server. Start from Zoe's prototype: [`bodyhealth-backend` PR #1](https://github.com/BodyHealth-Studio/bodyhealth-backend/pull/1) (FastAPI + SQLite: `/v1/care-data`, privacy, reviews, reminders) and her [frontend connection PR](https://github.com/BodyHealth-Studio/caregiver-singlesource-platform/pull/1). That needs a host with HTTPS and a persistent disk, and the demo data seeding has to match `src/data/demo.ts`.
2. **Scheduled reminders.** Store push subscriptions and send at each reminder's time; Zoe's backend has a one-minute scheduled-push prototype. Then add text and email.
3. **Experiment events on the server.** `logEvent` sends ids and booleans only. Zoe's backend already enforces an allowlist.
4. **Reading beyond the handout layouts.** Server OCR (Zoe's RapidOCR) or a vision model whose terms forbid training on our data.

Experiment events: `privacy_viewed`, `privacy_saved`, `upload_choice`, `document_captured`, `detail_kept`, `detail_edited`, `reminder_updated`, `reminder_marked_done`, `app_opened`. They're stored on the device under `cc-events-v1`.

## HIPAA and privacy

**Not HIPAA compliant. No real patient information**: not in code, fixtures, logs, screenshots or issues. Free tiers (Vercel Hobby, Supabase free, Twilio trial) don't sign BAAs.

The app keeps the promises tested in our privacy experiment, and any backend must too:

- Read photos and delete them right after, unless the caregiver chose "keep the photo".
- Never send document content to analytics or logs. Events are ids and booleans.
- Never use document content to train any model.
- Only people the caregiver allowed can see a person's documents.
