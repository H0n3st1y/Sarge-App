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
| Focus Guard | During a session Sarge keeps the screen on. Every time you leave the app, the time away is logged and added back onto the end, so 50 minutes means 50 focused minutes. Coming back shows how long you were gone and asks what pulled you away. Honest Estimates learn from focused minutes only. |
| Study time-lapse | Tap "Record a time-lapse" in a session. The front camera saves one small frame every few seconds (a 50 min session plays back in about 20 seconds) with your focused time stamped on it. Watch it when the session ends, or "Save video" to Photos. Frames stay on the phone. |
| Squad | Sample data in this version, clearly labeled. Real squads need accounts. |

### Honest limits (say these if a judge asks "what's built today?")

- It's an offline web app installed to the iPhone Home Screen, not an App Store app.
- The Escalation Ladder works inside Sarge. Locking other apps needs Apple's Screen Time tools, which only a native iPhone app can use.
- The Squad is sample data. Nothing is sent anywhere.
- Sessions start while Sarge is open. Background reminders need the native app.
- Focus Guard can't tell locking the phone from switching apps (a web app only sees "Sarge is hidden"), so both count as leaving. The native app can tell them apart.
- Time-lapses only film while Sarge is open and on screen. If iOS cuts the camera while you're away, the session shows "Resume time-lapse".
- Scheduling is rule-based and runs on the phone (no internet needed). An AI planner can come later.

## Demo for the pitch

The demo is Jordan's Tuesday from the pitch script. It runs on its own clock starting at **5:55 PM**, so:

- 3:30 Chem lab: on time
- 4:45 History: 12 minute slip
- 6:00 Calc: counting down from 5:00, then starts on its own
- Slip Report: 6 minute average start gap, plus a Focus Guard panel (96% focused this week)
- Time-lapse: in the demo it grabs a frame every second, so a short check-in still makes a watchable clip
- Honest Estimates: Bio runs 30% longer, so a 50 minute chapter gets 65

Restart it anytime from Settings (gear icon) → **Restart Jordan's demo**.

### Put it on the iPhone (once, with internet)

1. Open the GitHub Pages link in **Safari**: `https://h0n3st1y.github.io/Sarge-App/`
2. Tap **Share → Add to Home Screen**.
3. Open Sarge from the Home Screen once while online, so it saves itself for offline use.
4. Turn on airplane mode and open it again to check. It should load normally.

On pitch day: airplane mode, Do Not Disturb, brightness up, auto-lock off (from the script's prop rules). Open Sarge and tap **See Jordan's Tuesday** right before you start, so the countdown lines up with slide 14.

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
css/app.css            all styles (light and dark)
js/core.js             scheduling, slips, honest estimates, ladder, report, focus guard (pure logic, tested)
js/lapse.js            study time-lapse: camera, frame storage (IndexedDB), playback, video export
js/demo.js             Jordan's demo Tuesday
js/app.js              screens and interactions
sw.js                  offline support (network first, saved copy when offline)
manifest.webmanifest   Home Screen app settings
icons/                 app icons
test/core.test.js      tests
serve.js               local preview server
```

Everything is plain HTML, CSS and JavaScript. No build step, no dependencies. Data is stored on the device only.
