# CareCircle

**Overview** · [Technical & backend handoff](docs/TECHNICAL.md)

**One place for everyone you care for.** CareCircle helps the adult who's caring for a parent (and often a kid too) turn hospital and pharmacy paperwork into what actually needs to happen. Snap the pages, check what it read, and the reminders are set.

TECH 5900 Product Studio · Cornell Tech · Fall 2026 · Team 312

- **Live app:** [carecircle-caregiverplatform.vercel.app](https://carecircle-caregiverplatform.vercel.app). On iPhone, open it in Safari → Share → **Add to Home Screen** for full screen and notifications.
- **Demo story:** Ana (the caregiver), her mother Elena and her son Luca. All data is synthetic.
- **Design:** [CareCircle Figma](https://www.figma.com/design/UNy0iGfSEzyws5eKAVXxOD/CareCircle--iPhone-Mockup)

## How it works

1. **Scan.** Photograph a discharge sheet or pharmacy handout, one page at a time.
2. **Review.** The phone reads it and shows what matters (how to take a medicine, what to avoid, warning signs, follow-ups), each with the page it came from. Nothing is saved until the caregiver approves it.
3. **Remind.** Kept details become rules on the medication card and reminders that reach the phone.

Privacy comes first: the caregiver chooses who can see documents before the first scan, and the photo is read **on the phone** and never uploaded.

## Where it is (Demo Day, Dec 4, 2026)

**Built**

- Multi-page scanning, read on the device with open-source OCR
- Review screen with page sources, edits, add to notes, add or update reminders
- "Remind now": a real push notification to your phone (Home Screen app)
- Privacy controls (the variant that won our privacy experiment)
- Elena's meds, reminders and documents; experiment event logging on the device

**Next**

- Accounts and sync, so the whole family sees the same thing
- Reminders that fire on schedule, plus text and email
- Reading more kinds of documents (bills, insurance letters)
- A paid pilot with caregivers we don't already know

Not built (shown as "coming soon"): wearables, the Ask navigator, language settings.

## Team and credits

- **Diana Cristea** led product, research and design, and built this app: the scan → review → reminder flow, on-device reading and push notifications. Ran the privacy experiment.
- **Zoe Krishtul** built a backend prototype in the team's private repo ([`bodyhealth-backend`, branch `backend/care-circle-read`, PR #1](https://github.com/BodyHealth-Studio/bodyhealth-backend/pull/1)). It saves privacy settings and reviews, enforces sharing on the server, reads handouts with server-side OCR, stores experiment events and schedules push notifications. Her [frontend connection PR](https://github.com/BodyHealth-Studio/caregiver-singlesource-platform/pull/1) is the starting point for accounts and sync. Her reliability fixes are in this app (commit `297bf71`). Owned the willingness-to-pay experiment.
- **Yu-Jye Hu** wrote the first backend prototype, a task API with draft-and-approve (`bodyhealth-backend` main). Owned the AI-versus-manual-entry experiment.

Not for real patient information. This demo isn't HIPAA compliant; see [the technical page](docs/TECHNICAL.md#hipaa-and-privacy).
