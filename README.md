# Sarge

**Other apps plan your day. Sarge makes sure you do it.**

A study accountability app for high school and college students. It schedules study sessions around deadlines, starts them on its own, logs every late start, learns how long work really takes, and makes quitting harder than finishing.

Built by Anghelo Araujo Lazaro and Milan Joby, Nashua High School South (DECA ICDC Start-Up Business Plan).

## What's in this version

| Feature | What it does here |
|---|---|
| Dynamic Scheduling | Add what's due. Sarge places study blocks (max 50 min, 10 min breaks, up to 3 hours a day) before each deadline, earliest deadline first. "Life changed? Re-plan" rebuilds it. |
| Automatic start | At the planned time the session opens on its own and a slip clock starts. Tapping "I'm on it" logs the real start. |
| Slip Tracker | Logs planned start, actual start, and what pulled you away (YouTube, Phone, Friends...). |
| Honest Estimates | Learns how much longer each subject takes than you plan and sizes future blocks to match. |
| Hard Commitment | Sign tomorrow's plan. Signed sessions can't be moved or deleted. |
| Escalation Ladder | Quitting climbs: a nudge, then friction (pick a reason, hold 5 seconds), then a Squad alert, then a 24-hour lockdown on quitting. |
| Slip Report | Weekly average start gap, on-time rate, minutes lost, start gap by day, top distractions. |
| Squad | Sample data in this version, clearly labeled. Real squads require online accounts. |
| Focus Timer | Its own tab. Pick a subject and 25, 50, 90 minutes or open-ended. Pause, resume, and a 10 minute break with a chime. Ending a timed block early gets a nudge. Leaving Sarge mid-block is logged ("Left Sarge 2 times · 3:10 away"). Planned sessions count toward focus time too. |
| Focus stats | Minutes today, day streak, minutes this week, a 7-day bar chart, and where the time went by subject. |
| Time-lapse | Prop the phone up and Sarge films your desk with the camera, one frame every few seconds. It sizes the gap so any block becomes a 15 to 30 second video (50 min = a frame every 3.5 s, about 105x). Open-ended blocks start at 1 frame a second and thin out as they grow. Works in free focus blocks and in planned sessions ("Record a time-lapse" after you check in). |
| Pair up | Join a sample study invite from Today to fill in Focus, or dismiss it and find it later in Squad. Start the timer manually. |
| Squad posts | Share study time, invite someone to pair up, or share a paired block. FLEX recognizes the Top Studier by focused minutes over the last seven days. Solo and paired minutes count equally and ties share the title. |
| Time-lapse video | Plays back in the app with Sarge's timer, logo and progress rail burned in, plus a closing card ("50 min · Calc · focused with Sarge"). "Make video file" exports an MP4 (WebM on browsers without MP4) to share or save. Quitting a session throws its time-lapse away: you only keep the ones you earned. |

### Honest limits (say these if a judge asks "what's built today?")

- It's an offline web app installed to the iPhone Home Screen, not an App Store app.
- The Escalation Ladder works inside Sarge. Locking other apps needs Apple's Screen Time tools, which only a native iPhone app can use.
- The Squad is sample data. Nothing is sent anywhere. Posts and pairing work on the phone against the sample squad, so you can show the flow, but a real partner requires online syncing. Pairing is on the honor system for now: Sarge can't yet check that your partner was actually studying.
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
| Opal (Apple Design Award 2025 finalist) | Full-screen sessions are always dark, with one big ring timer and a soft glow |
| Structured (App Store Editors' Choice) | Today and Plan show the day as a vertical timeline with connected nodes |
| Oura (2025 redesign) | Today leads with one card that changes color with your state: green waiting, bright green live, maroon when you're late |
| Gentler Streak | A mascot used lightly (the pixel Shiba on empty and finished screens) |

**Motion:** screens rise in with a stagger, the large title collapses into the top bar on scroll, charts grow in and numbers count up as they scroll into view, sheets slide up with a spring and can be dragged down to close, a finished block throws chevron confetti. Everything respects Reduce Motion.

**Settings:** theme (Auto, Light, Dark), motion (Auto, Full, Reduced), Sergeant voice (Gentle, Firm, Drill, which changes what Sarge says when you try to quit or start late), sounds, haptics, study hours, daily limit, default focus length, backup download, and erase all data.

**Laptop:** a side rail and two-column screens. **Presenter mode** (press **P**, or Settings) shows Sarge inside a phone frame next to the tagline, for projecting the demo at ICDC.

## Getting started

Choose **Create account** to save a profile and study plan in this browser. Clearing site data removes the profile. Uncheck **Show me around** to opt out, or choose **Skip tour** on any step. Replay it from **Settings → Take the tour**.

The demo keeps your personal plan saved. Use Settings to return to your plan. On Today, tap your FLEX rank to open the sample leaderboard. A crown marks each Top Studier. Personal plans show focus time instead because they have no connected squad.

## Demo for the pitch

The demo is Jordan's Tuesday from the pitch script. It runs on its own clock starting at **5:55 PM**, so:

- 3:30 Chem lab: on time
- 4:45 History: 12 minute slip
- 6:00 Calc: counting down from 5:00, then starts on its own
- Slip Report: 6 minute average start gap
- Honest Estimates: Bio runs 30% longer, so a 50 minute chapter gets 65

Restart it anytime from Settings (gear icon) → **Restart Jordan's demo**.

### Put it on the iPhone (once, with internet)

1. Open the GitHub Pages link in **Safari**: `https://h0n3st1y.github.io/Sarge-App/`
2. Tap **Share → Add to Home Screen**.
3. Open Sarge from the Home Screen once while online, so it saves itself for offline use.
4. Turn on airplane mode and open it again to check. It should load normally.

On pitch day: airplane mode, Do Not Disturb, brightness up, auto-lock off (from the script's prop rules). Open Sarge and tap **Try Jordan’s demo** right before you start, so the countdown lines up with slide 14.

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
img/shiba.png          mascot
js/core.js             scheduling, slips, honest estimates, ladder, report (pure logic, tested)
js/demo.js             Jordan's demo Tuesday
js/app.js              screens and interactions
js/ui.js               settings, theme, motion, scroll effects, haptics, confetti, presenter frame
sw.js                  offline support (network first, saved copy when offline)
manifest.webmanifest   Home Screen app settings
icons/                 app icons
test/core.test.js      tests
serve.js               local preview server
```

Everything is plain HTML, CSS and JavaScript. No build step, no dependencies. Data is stored on the device only.
