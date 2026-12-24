# Sips

Water tracker that ties sips to things you already do, and alerts you when nothing is tied.

- **Sessions** (Gym, Study): tap per set or question, or type the total when you finish. Alerts pause meanwhile, then resume if you stop tapping (90 min gym, 60 min study).
- **One-tap habits** (Woke up, Meal, Bathroom, Left the house): each logs a set number of sips.
- **Alerts**: "Take 9 sips. 24 of 93 done, 4 missed." Skipped when you're on pace.

## How alerts work

GitHub Pages can't push, so the app schedules alerts up to 3 days ahead on [ntfy.sh](https://ntfy.sh) and replaces
the ones that changed whenever you log. The ntfy app shows them. No account or server of our own.

- Counts are as of the last time Sips synced. Tapping "Drank" inside an alert is picked up when Sips next opens; ntfy keeps those taps 12 hours.
- Don't open Sips for 3 days and the alerts run out.
- ntfy.sh allows 250 messages a day and short bursts of about 60 requests. The app stops at 230 and retries when throttled.
- The topic name is random and works as the password. It is generated on the phone and is not in this repo.

## Pacing

`core.js` holds all of it. The goal is split evenly over slots from 10 min after waking to 1 h before bed. Missed sips carry
forward, but one alert never asks for more than double its share or 700 ml an hour.

Tests: `node sips/tests.js`
