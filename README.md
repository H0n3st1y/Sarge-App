# Sarge

**Plan your study time and track your progress.**

A study accountability app for high school and college students. It schedules study sessions around deadlines, starts them on its own, logs every late start, learns how long work really takes, and makes quitting harder than finishing.

Built by Anghelo Araujo Lazaro and Milan Joby, Nashua High School South (DECA ICDC Start-Up Business Plan).

## What's in this version

| Feature | What it does here |
|---|---|
| Dynamic Scheduling | Add what's due. Sarge places study blocks (max 50 min, 10 min breaks, up to 3 hours a day) before each deadline, earliest deadline first. "Rebuild schedule" rebuilds it. |
| Automatic start | At the planned time the session opens on its own and a slip clock starts. Tapping "I'm on it" logs the real start. |
| Slip Tracker | Logs planned start, actual start, and what pulled you away (YouTube, Phone, Friends...). |
| Honest Estimates | Learns how much longer each subject takes than you plan and sizes future blocks to match. |
| Hard Commitment | Sign tomorrow's plan. Signed sessions can't be moved or deleted. |
| Escalation Ladder | Quitting climbs: a nudge, then friction (pick a reason, hold 5 seconds), then a final confirmation, then a 24-hour lockdown on quitting. |
| Progress | Weekly average start gap, on-time rate, minutes lost, start gap by day, top distractions. |
| Squad | Add study partners by name and use a shared timer on one device. |
| Focus Timer | Its own tab. Pick a subject and 25, 50, 90 minutes or open-ended. Pause, resume, and a 10 minute break with a chime. Ending a timed block early gets a nudge. Leaving Sarge mid-block is logged ("Left Sarge 2 times · 3:10 away"). Planned sessions count toward focus time too. |
| Focus stats | Minutes today, day streak, minutes this week, a 7-day bar chart, and where the time went by subject. |
| Time-lapse | Prop the phone up and Sarge films your desk with the camera, one frame every few seconds. It sizes the gap so any block becomes a 15 to 30 second video (50 min = a frame every 3.5 s, about 105x). Open-ended blocks start at 1 frame a second and thin out as they grow. Works in free focus blocks and in planned sessions ("Record a time-lapse" after you check in). |
| Pair up | Choose a partner in Focus or join a scheduled block on the same device. |
| Squad posts | Share study time, invite someone to pair up, or share a paired block. FLEX recognizes the Top Studier by focused minutes over the last seven days. Solo and paired minutes count equally and ties share the title. |
| Time-lapse video | Plays back in the app with Sarge's timer, logo and progress rail burned in, plus a closing card ("50 min · Calc · focused with Sarge"). "Make video file" exports an MP4 (WebM on browsers without MP4) to share or save. Quitting a session throws its time-lapse away: you only keep the ones you earned. |

### Platform limits

- It's an offline web app installed to the iPhone Home Screen, not an App Store app.
- The Escalation Ladder works inside Sarge. Locking other apps needs Apple's Screen Time tools, which only a native iPhone app can use.
- Squad posts and member names stay on this device. FLEX counts time recorded here. Sarge does not sync with another phone.
- Sessions start while Sarge is open. Background reminders need the native app.
- Scheduling is rule-based and runs on the phone (no internet needed). An AI planner can come later.
- Time-lapses need the camera, so they need HTTPS (GitHub Pages is fine) and camera permission. iPhone stops the camera when the screen locks or you switch apps, so Sarge keeps the screen awake while recording (iOS 16.4 or newer) and skips frames while you're away.
- Frames stay in memory until the block ends. Closing Sarge mid-block keeps the timer but loses that block's time-lapse.
- Making a video file runs in real time: a 30 second time-lapse takes about 30 seconds. Keep Sarge open while it works.
- Time-lapses are saved on the phone only (roughly 20 to 40 MB each, depending on the scene). Delete old ones from the Focus tab.

## Design ("Field Manual", December 2026)

The look matches the Sarge brand kit: Lexend, cream paper, deep field green, mint, maroon for slips, and the three-chevron mark. It borrows from real apps:

| From | What Sarge took |
|---|---|
| [Opal](https://screensdesign.com/apps/opal-screen-time-control/?vs=132825) ([Apple Design Awards 2025](https://developer.apple.com/design/awards/2025/) finalist) | Study blocks are always dark and the countdown is the biggest thing on screen. The ring with minute ticks around it is Sarge's own. |
| [Structured](https://apps.apple.com/app/structured-daily-planner/id1499198946) (App Store Editors' Choice) | Today and Plan show the day as a vertical timeline with connected nodes |
| [Oura](https://9to5google.com/2025/10/20/oura-app-redesign/) (2025 redesign) | Today leads with one card that changes color with your state: green waiting, bright green live, maroon when you're late |
| [Gentler Streak](https://developer.apple.com/news/?id=3m0ht22s) | A mascot used lightly: the pixel bear on Today, on empty screens and after a finished block |

**Motion:** screens rise in with a stagger, the large title collapses into the top bar on scroll, charts grow in and numbers count up as they scroll into view, sheets slide up with a spring and can be dragged down to close, a finished block throws chevron confetti. Everything respects Reduce Motion.

**Settings:** study hours, reminders, breathing pause, Hard Mode, daily limit, focus length, theme (Auto, Light, Dark), motion (Auto, Full, Reduced), Sergeant voice (Plain, Coach, Drill, which changes what Sarge says when you try to quit or start late), sounds, haptics, backup download and restore, and erase everything.

**Laptop:** a side rail and two-column screens. **Phone on its side:** the timer sits next to the controls. **Presenter mode** (press **P**, or Settings) shows Sarge inside a phone frame next to the tagline, for projecting at ICDC. It shows the plan saved in that browser, so add a few tasks before you present.

## Getting started

Enter your first name and tap **Get started**. Select **Give me a quick tour** for a walkthrough or open **Settings → Take the quick tour** later. Your plan is saved in the browser. Clearing site data removes it.

1. On **Today**, choose **Add a task** and enter the due date and time estimate.
2. **Plan** shows the next scheduled session. Use **Start now** to begin an unlocked session early.
3. For unscheduled work, use **Start a timer**. Review time and start delays in **Progress**.
4. Open **Squad** to add a study partner for in-person sessions.

### Install on iPhone

1. Open the GitHub Pages link in **Safari**: `https://h0n3st1y.github.io/Sarge-App/`
2. Tap **Share → Add to Home Screen**.
3. Open Sarge from the Home Screen once while online, so it saves itself for offline use.
4. Turn on airplane mode and open it again to check. It should load normally.

## Run it on a computer

No install needed. Node 18 or newer:

```bash
npm start
```

Then open http://localhost:5173.

```bash
npm test
```

## Files

```
index.html             app shell, iPhone meta tags
css/app.css            all styles (light, dark, laptop, presenter mode)
fonts/                 Lexend, self-hosted so it works offline
js/core.js             scheduling, slips, honest estimates, ladder, report (pure logic, tested)
js/study.js            rituals, streaks, entitlements and shared sessions
js/receipt.js          bear artwork and shareable receipts
js/unlock.js           printable QR codes and local scanning
js/app.js              screens and interactions
js/ui.js               settings, theme, motion, scroll effects, haptics, confetti, presenter frame
sw.js                  offline support (network first, saved copy when offline)
manifest.webmanifest   Home Screen app settings
icons/                 app icons
test/core.test.js      tests
serve.js               local preview server
```

Everything is plain HTML, CSS and JavaScript. No build step. QR dependencies and licenses are in js/vendor. Data is stored on the device only.
