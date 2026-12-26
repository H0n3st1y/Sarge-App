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
| Jordan's demo | A sample student's Tuesday with a made-up squad, on its own clock. It has its own storage, so your plan is never touched. See [Jordan's demo](#jordans-demo). |
| Focus Timer | Its own tab. Pick a subject and 25, 50, 90 minutes or open-ended. Pause, resume, and a 10 minute break with a chime. Ending a timed block early gets a nudge. Leaving Sarge mid-block is logged ("Left Sarge 2 times · 3:10 away"). Planned sessions count toward focus time too. |
| Focus stats | Minutes today, day streak, minutes this week, a 7-day bar chart, and where the time went by subject. |
| Time-lapse | Prop the phone up and Sarge films your desk with the camera, one frame every few seconds. It sizes the gap so any block becomes a 15 to 30 second video (50 min = a frame every 3.5 s, about 105x). Open-ended blocks start at 1 frame a second and thin out as they grow. Works in free focus blocks and in planned sessions ("Time-lapse" after you check in). |
| Pair up | Choose a partner in Focus or join a scheduled block on the same device. |
| Squad posts | Share study time, invite someone to pair up, or share a paired block. FLEX recognizes the Top Studier by focused minutes over the last seven days. Solo and paired minutes count equally and ties share the title. |
| Time-lapse video | Plays back in the app with Sarge's timer, logo and progress rail burned in, plus a closing card ("50 min · Calc · focused with Sarge"). "Make video file" exports an MP4 (WebM on browsers without MP4) to share or save. Quitting a session throws its time-lapse away: you only keep the ones you earned. |

### Platform limits

- It's an offline web app installed to the iPhone Home Screen, not an App Store app.
- The Escalation Ladder works inside Sarge. Locking other apps needs Apple's Screen Time tools, which only a native iPhone app can use.
- Squad posts and member names stay on this device. FLEX counts time recorded here. Sarge does not sync with another phone.
- The squad in Jordan's demo is made up, and the app says so. Squad alerts and start gaps for friends only exist there, because real ones need online accounts.
- Sessions start while Sarge is open. Background reminders need the native app.
- Scheduling is rule-based and runs on the phone (no internet needed). An AI planner can come later.
- Time-lapses need the camera, so they need HTTPS (GitHub Pages is fine) and camera permission. iPhone stops the camera when the screen locks or you switch apps, so Sarge keeps the screen awake while recording (iOS 16.4 or newer) and skips frames while you're away.
- Frames stay in memory until the block ends. Closing Sarge mid-block keeps the timer but loses that block's time-lapse.
- Making a video file runs in real time: a 30 second time-lapse takes about 30 seconds. Keep Sarge open while it works.
- Time-lapses are saved on the phone only (roughly 20 to 40 MB each, depending on the scene). Delete old ones from the Focus tab.

## Design ("Field Manual", December 2026)

Every tab opens on a real landscape painting that moves: lakes ripple, clouds drift, waterfalls fall, the northern lights sway. A study block covers the screen and slowly fills with water while the bear rides up in its boat. The rest matches the Sarge brand kit: Lexend, cream paper, deep green, mint, and the three-chevron mark. It borrows from real apps:

| From | What Sarge took |
|---|---|
| [Opal](https://screensdesign.com/apps/opal-screen-time-control/?vs=132825) ([Apple Design Awards 2025](https://developer.apple.com/design/awards/2025/) finalist) | Study blocks are dark, the countdown is the biggest thing on screen, and quitting takes a long press |
| [Tide Guide](https://apple.com/ca/newsroom/2026/06/apple-reveals-winners-of-the-2026-apple-design-awards) (Apple Design Award 2026, Visuals and Graphics) | [Colors that follow the sky](https://apps.apple.com/us/iphone/story/id1896567319): Today shows a sunrise, a lake, a dusk or the northern lights, depending on the hour and the season |
| [Calm](https://screensdesign.com/showcase/calm) and [Portal](https://apps.apple.com/ch/app/id1436994560?l=de) | The whole background is a scene, and you can pick your own |
| [DropTimer](https://apps.apple.com/app/id6761607401) | Water that rises as the session goes on |
| [Structured](https://apps.apple.com/app/structured-daily-planner/id1499198946) (App Store Editors' Choice) | Today and Plan show the day as a vertical timeline with connected nodes |
| [Oura](https://9to5google.com/2025/10/20/oura-app-redesign/) (2025 redesign) | Today leads with the one thing that matters now, and the scene shows your state: a storm when you're late, a summit when the day is done |
| [Gentler Streak](https://developer.apple.com/news/?id=3m0ht22s) | A mascot used lightly: the pixel bear in its boat, on empty screens and after a finished block |

**The first screen** never stands still. While you put in your name, a day goes by behind the form, from sunrise to moonlight in eight paintings, and the bear sails past them on a lake that mirrors each one. It opens on the painting that matches the sky outside. Every letter you type lands in the water like a drop, and your name turns up on the side of the boat. Tap the painting for the next one.

**The story** is for showing Sarge to someone, like a judge: **Settings → Play the story**. It tells Jordan's Tuesday evening in six paintings. It counts down the last seconds to 6:00 PM, then a storm floods in and Calc starts by itself. Keep scrolling and the water rises through the 50 minutes, YouTube has to wait for one slow breath, the Slip Receipt comes up under the northern lights, and the sun rises on "Your turn." Swipe, scroll, tap the painting or press the arrow keys (a presenter's clicker works too). Leave it alone and it plays by itself, with a pause button at the top.

**The paintings.** All ten are in the public domain, shared by the two museums as open access. Settings has a page about them.

| In the app | Painting | Where it hangs |
|---|---|---|
| Lake (Today, by day) | John Frederick Kensett, *Lake George*, 1869 | [The Met](https://www.metmuseum.org/art/collection/search/11311) |
| Sunrise (early morning, a finished day) | Albert Bierstadt, *Sunrise on the Matterhorn*, after 1875 | [The Met](https://www.metmuseum.org/art/collection/search/10158) |
| Dusk (evening) | Sanford Robinson Gifford, *Whiteface Mountain from Lake Placid*, 1866 | [Smithsonian American Art Museum](https://americanart.si.edu/collections/search/artwork/?id=9005) |
| Aurora (night) | Frederic Edwin Church, *Aurora Borealis*, 1865 | [Smithsonian American Art Museum](https://americanart.si.edu/collections/search/artwork/?id=4806) |
| Sierra (study blocks) | Albert Bierstadt, *Among the Sierra Nevada, California*, 1868 | [Smithsonian American Art Museum](https://americanart.si.edu/collections/search/artwork/?id=2059) |
| Storm (late) | Martin Johnson Heade, *Approaching Thunder Storm*, 1859 | [The Met](https://www.metmuseum.org/art/collection/search/11050) |
| Pond (breaks and pauses) | Abbott Handerson Thayer, *Dublin Pond, New Hampshire*, 1894 | [Smithsonian American Art Museum](https://americanart.si.edu/collections/search/artwork/?id=23930) |
| River bend (Plan) | Thomas Cole, *The Oxbow*, 1836 | [The Met](https://www.metmuseum.org/art/collection/search/10497) |
| Yosemite (Focus) | Albert Bierstadt, *Merced River, Yosemite Valley*, 1866 | [The Met](https://www.metmuseum.org/art/collection/search/10150) |
| Moon (Squad) | Caspar David Friedrich, *Two Men Contemplating the Moon*, about 1825 to 1830 | [The Met](https://www.metmuseum.org/art/collection/search/438417) |

**Motion:** taps leave rings on the water, and the next painting spreads from your finger like ink. Screens rise in, the large title collapses into the top bar on scroll, charts grow and numbers count up as they come into view, popups slide up with a spring and can be dragged down to close. On an iPhone the strip behind the clock takes the color of the painting's sky, so the two look like one picture. Everything respects Reduce Motion, which shows still pictures instead.

**Speed:** the scenery is one shader on one canvas. It draws 30 frames a second when nothing happens, stops when you scroll past it or leave the app, and lowers its own resolution if a phone can't keep up. Without WebGL 2 the same paintings stand still.

**Settings:** the story and Jordan's demo, study hours, reminders, breathing pause, Hard Mode, daily limit, focus length, theme (Auto, Light, Dark), scenery (Auto or any painting), motion (Auto, Full, Reduced), Sergeant voice (Plain, Coach, Drill, which changes what Sarge says when you try to quit or start late), sounds, haptics, backup download and restore, and erase everything.

**Laptop:** a side rail and two-column screens. **Phone on its side:** the timer sits next to the controls. **Presenter mode** (press **P**, or Settings) shows Sarge inside a phone frame next to the tagline, for projecting at ICDC. It shows whatever is open in that browser: open Jordan's demo first, or add a few tasks of your own.

## Getting started

Enter your first name and tap **Get started**. Select **Give me a quick tour** first for a walkthrough or open **Settings → Take the quick tour** later. Your plan is saved in the browser. Clearing site data removes it.

1. On **Today**, choose **Add a task** and enter the due date and time estimate.
2. **Plan** shows the next scheduled session. Use **Start now** to begin an unlocked session early.
3. For unscheduled work, use **Start a timer**. Review time and start delays in **Progress**.
4. Open **Squad** to add a study partner for in-person sessions.

### Install on iPhone

1. Open the GitHub Pages link in **Safari**: `https://h0n3st1y.github.io/Sarge-App/`
2. Tap **Share → Add to Home Screen**.
3. Open Sarge from the Home Screen once while online, so it saves itself for offline use.
4. Turn on airplane mode and open it again to check. It should load normally.

## Jordan's demo

Tap **Try Jordan’s demo** on the first screen, or in **Settings → Show Sarge to someone** if you already have a plan. Your plan stays where it is. The demo has its own save, and a **Demo** button sits at the top until you leave.

It's Jordan's Tuesday from the pitch script, on its own clock starting at **5:55 PM**:

- 3:30 Chem lab: on time
- 4:45 History: 12 minute slip
- 6:00 Calc: counting down from 5:00, then it starts on its own
- Progress: 6 minute average start gap
- Honest Estimates: Bio runs 30% longer, so a 50 minute chapter gets 65
- Squad: Jordan is second behind Maya. Quit Calc and the third step shows the alert the squad would get

Tap **Demo** to start over at 5:55 or to go back to your own plan. Come back more than three hours later and Sarge opens your own plan again, or a fresh demo if you don't have one.

On pitch day: airplane mode, Do Not Disturb, brightness up, auto-lock off. Calc starts itself five minutes after the demo opens, so tap **Demo → Start over** about a minute before you hold up the phone, not before the talk.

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
js/demo.js             Jordan's demo Tuesday
js/start.js            the first screen, a day going by behind the form
js/story.js            the story in Settings, told by scrolling
js/study.js            rituals, streaks, entitlements and shared sessions
js/receipt.js          bear artwork and shareable receipts
js/unlock.js           printable QR codes and local scanning
js/app.js              screens and interactions
js/ui.js               settings, theme, motion, scroll effects, haptics, confetti, presenter frame
js/scene.js            the paintings and the water behind every screen
art/                   ten paintings, a small motion map for each (red and green: drift, blue: water), and thumbs.webp for buttons
sw.js                  offline support (network first, saved copy when offline; paintings are downloaded once)
manifest.webmanifest   Home Screen app settings
icons/                 app icons
test/                  tests
serve.js               local preview server
```

Everything is plain HTML, CSS and JavaScript. No build step. QR dependencies and licenses are in js/vendor. Data is stored on the device only.
