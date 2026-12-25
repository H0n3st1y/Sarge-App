# Sarge feature plan

Sarge is a static ES module PWA. js/app.js renders HTML, ticks the scheduled and manual focus timers, manages the quit ladder and saves a versioned localStorage snapshot. js/core.js holds pure scheduling, slip, estimate and focus streak functions. js/demo.js seeds a local squad. js/store.js uses IndexedDB only for videos. There is no billing, backend, blocking API or bear art.

## Approach

1. Extend saved state on load. Centralize tier policy, limits and the upgrade sheet. Use a local development switch.
2. Extend scheduled check-ins, the existing ladder and timer, and add a distraction pause, Hard Mode and typed exit. Extend the scheduler for missed blocks and morning drafts.
3. Add planned-day streaks, a pixel bear, receipt sharing, estimate history and timed rituals. Extend the sample squad with local shared sessions.
4. Keep pure models beside core in js/study.js, rendering in js/app.js and js/receipt.js, styles in css/app.css, cache additions in sw.js, tests in test/study.test.js. Run Node tests, syntax checks and browser flows. No linter is configured.

## Platform limits and TODO

The web app cannot intercept other apps, prevent closing a tab, or reliably run background timers. Use explicit in-session links and foreground reminders. Use generated pixel art and placeholder accessories. Use the existing scheduler behind a replaceable interface. No payment system. For real squads add authenticated membership and invites, server-side cap validation, atomic failure events, push delivery and offline reconciliation. Native blocking needs authorized OS integrations.

## Implementation and testing

For local development, open [Sarge with developer controls](http://localhost:5173/?dev=1). Open **Settings → Developer options → Switch to Pro**. Use the same control to return to Free. It changes only the active local profile. The shared upgrade sheet displays $6.99/month. No checkout or subscription is created. A new profile starts on Free.

| Feature | Free | Pro |
| --- | --- | --- |
| Shared scheduled block, including you | 3 members | 12 members |
| Banked freezes | 1 | 2 |
| Honest Estimates under Progress | Today | All days |
| Tap the bear on Today | Classic | Beanie, scarf or crown |
| Slip Receipt | Forest | Also Sunrise and Midnight |
| Missed blocks | Marked missed | Auto-Replan when a slot fits |
| Morning plan | Confirm or edit | Also draft from tasks |
| Scheduled sessions | Breathing pause and existing quit ladder | Optional Hard Mode and effortful exit |

The entitlement and limit table live in js/study.js. Existing saves get default preferences and empty check-in and event logs on load. The next save persists them. Scheduled blocks retain their goal, estimate, Hard Mode choice and local group. Focus logs remain separate. The media database needs no schema change.

### Behavior changes

- Today shows planned-day streaks. Focus still tracks its original focus streak. Seven completed study days earn a freeze. A protected day keeps the streak intact without adding a study day. Settlement uses local calendar dates. Moving to Free clamps the bank to one.
- A planned start asks for a goal and optional estimate. A missing estimate uses the scheduled duration. A timed block that ends while the browser sleeps uses the planned endpoint. Dismissed outcomes remain available under Progress. The manual Focus timer also supports check-ins. Open blocks without estimates do not enter the per-tag mean of actual divided by estimated minutes.
- **Study settings** controls working hours, pause duration, missed threshold and two optional reminders. Today opens both rituals manually. Times are local. The missed threshold defaults to ten minutes or the block length if shorter. Auto-Replan preserves a missed record and checks five-minute slots over 14 days, avoiding signed days, other blocks and deadlines. If nothing fits, the block stays missed. Morning drafts use the existing deterministic scheduler through the planner adapter. They rebuild unsigned upcoming work across its scheduling horizon. No AI service is called.
- Open **Blocked sites in Sarge** during a scheduled session to test the five-second pause. Open anyway logs the site and timestamp. Hard Mode locks the block at its scheduled start. Turning it off affects new starts after 24 hours. To leave early, type the sentence exactly or save the printable PNG from Study settings and photograph it at exit. js/unlock.js uses bundled offline QR libraries under js/vendor. The local token is a friction tool, not an authentication credential.
- Add people by name in Squad and share one timer in person. Scheduled blocks support joining and leaving from the session screen. The first confirmed exit ends the group block. No remote user receives a message. Personal profiles use the current device clock. Prior sample sessions are excluded when restoring a personal plan.
- Slip Receipts count missed blocks, late starts beyond the existing two-minute grace period, and recorded site and exit slips. Longest focus uses logged blocks split at site slips or manual pauses. Older logs without segment data use total focus minutes. The placeholder pixel bear is proud at zero slips, okay through 25%, worried through 50% and disappointed above that. Empty days are okay. Three accessories and two extra card palettes are placeholders drawn locally in js/receipt.js.

### Platform boundaries and verification

- Desktop and mobile browsers can only pause the three links launched from inside Sarge. A different tab, external app, browser closure and local storage changes are outside its control. This also applies to installed web apps.
- Reminders use the app clock while running, with in-app sheets and permission-based notifications where supported. iOS notification availability depends on installation and permissions. Suspended or closed pages cannot guarantee delivery. Real push, multi-device sync and enforcement remain future work.
- Sharing uses the native file share sheet where supported and a PNG download otherwise. Actual OS notification delivery, camera capture and native share dialogs still need physical-device checks.
- Run `npm test`. All 40 tests passed. A temporary ESLint installation with recommended rules passed on first-party JS. No lint script was added. Isolated Chrome checks covered narrow and desktop layouts, both tiers, local profile and demo, offline reload, check-ins, morning edits, missed blocks, shared failures, wrong and valid QR images, typed exits, PNG export and history. External site requests were blocked in the simulated shared-exit test.
