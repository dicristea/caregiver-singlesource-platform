# CareCircle

**One place for everyone you care for.** CareCircle helps the adult who's caring for a parent (and often a kid too) turn hospital and pharmacy paperwork into what actually needs to happen. Snap the pages, check what it read, and the reminders are set.

TECH 5900 Product Studio · Cornell Tech · Fall 2026 · Team 312

- **Live app:** [carecircle-caregiverplatform.vercel.app](https://carecircle-caregiverplatform.vercel.app). On iPhone, open it in Safari → Share → **Add to Home Screen** for full screen and notifications.
- **Demo story:** Ana (the caregiver), her mother Elena and her son Luca. All data is synthetic.
- **Design:** [CareCircle Figma](https://www.figma.com/design/UNy0iGfSEzyws5eKAVXxOD/CareCircle--iPhone-Mockup)
- **Developers:** see the **Contributing** tab ([CONTRIBUTING.md](CONTRIBUTING.md)) for setup, testing and the backend handoff.

## How it works

1. **Scan.** Photograph a discharge sheet or pharmacy handout, one page at a time.
2. **Review.** The phone reads it and shows what matters (how to take a medicine, what to avoid, warning signs, follow-ups), each with the page it came from. Nothing is saved until the caregiver approves it.
3. **Remind.** Kept details become rules on the medication card and reminders that reach the phone.

Privacy comes first: the caregiver chooses who can see documents before the first scan, and the photo is read **on the phone** and never uploaded.

## Current Status

✅ Built · 🟡 Next · ⛔ Not planned yet

| Status | Feature | Owner | Notes |
| --- | --- | --- | --- |
| ✅ | Multi-page scan, read on the phone | Diana | Open-source OCR; the photo is never uploaded |
| ✅ | Review: page sources, edit, add to notes, add or update reminders | Diana | Nothing is saved without the caregiver's approval |
| ✅ | "Remind now" push notification | Diana | Real notification on the phone (Home Screen app) |
| ✅ | Privacy controls | Diana | The version that won our privacy experiment |
| ✅ | Today, Circle, Elena's meds, reminders and documents, Settings | Diana | Demo data |
| ✅ | Experiment event logging | Diana | On the device; ids and yes/no values only |
| 🟡 | Accounts and sync across the family | TBD | Start from Zoe's backend prototype |
| 🟡 | Reminders that fire on schedule, plus text and email | TBD | Needs the server |
| 🟡 | Reading more document types (bills, insurance letters) | TBD |  |
| 🟡 | Paid pilot with new caregivers | TBD | Our next experiment |
| ⛔ | Wearables, the Ask navigator, language settings | — | Shown as "coming soon" |

## Team

- **Diana Cristea:** product, research and design; built the app.
- **Zoe Krishtul:** backend prototype (saved data, sharing rules, scheduled push), a reference for the next phase.
- **Yu-Jye Hu:** early task API prototype.

Not for real patient information. This demo isn't HIPAA compliant; see [privacy rules](CONTRIBUTING.md#hipaa-and-privacy).
