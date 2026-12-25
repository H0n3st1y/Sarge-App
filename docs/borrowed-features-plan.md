# Sarge feature plan

Sarge is a static ES module PWA. js/app.js renders HTML, ticks the scheduled and manual focus timers, manages the quit ladder and saves a versioned localStorage snapshot. js/core.js holds pure scheduling, slip, estimate and focus streak functions. js/demo.js seeds a local squad. js/store.js uses IndexedDB only for videos. There is no billing, backend, blocking API or bear art.

## Approach

1. Extend saved state on load. Centralize tier policy, limits and the upgrade sheet. Use a local development switch.
2. Extend scheduled check-ins, the existing ladder and timer, and add a distraction pause, Hard Mode and typed exit. Extend the scheduler for missed blocks and morning drafts.
3. Add planned-day streaks, a pixel bear, receipt sharing, estimate history and timed rituals. Extend the sample squad with local shared sessions.
4. Keep pure models beside core in js/study.js, rendering in js/app.js and js/receipt.js, styles in css/app.css, cache additions in sw.js, tests in test/study.test.js. Run Node tests, syntax checks and browser flows. No linter is configured.

## Platform limits and TODO

The web app cannot intercept other apps, prevent closing a tab, or reliably run background timers. Use explicit in-session links and foreground reminders. Use generated pixel art and placeholder accessories. Use the existing scheduler behind a replaceable interface. No payment system. For real squads add authenticated membership and invites, server-side cap validation, atomic failure events, push delivery and offline reconciliation. Native blocking needs authorized OS integrations.
