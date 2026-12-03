# CareCircle

**One place for everyone you care for.** CareCircle helps the adult who's caring for a parent (and often a kid too) turn hospital and pharmacy paperwork into what actually needs to happen. Snap the pages, approve the reminders and notes, and continue your care with at least one less thing to keep track of. Next, we're building toward one shared home for a family's care, where every prescription, bill, appointment and follow-up stays in sync for everyone who helps.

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
| ✅ | Scan → review → reminder flow: page sources, edit, add to notes, add or update reminders | Diana | Nothing is saved without the caregiver's approval |
| ✅ | Privacy controls | Diana | The version that won our privacy experiment |
| ✅ | Today, Circle, Elena's meds, reminders and documents, Settings | Diana | Demo data |
| ✅ | Behavior tracking for experiments | Diana | Records what people do (e.g. real vs. sample upload), ids and yes/no only, on the phone |
| ✅ | Backend prototype: saved data, sharing rules, server OCR, scheduled push | Zoe | Separate team repo; not connected to the app yet |
| ✅ | Task API prototype: people, tasks, draft-and-approve | Yu-Jye | Separate team repo; not connected to the app yet |
| ✅ | Real documents: multi-page scan read on the phone, reminders saved, "Remind now" push notification | Diana (lead), Zoe, Yu-Jye | Tested on the iPhone Home Screen app |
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
