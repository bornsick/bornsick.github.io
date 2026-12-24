# Sips

Water tracker that ties sips to things you already do, and alerts you when nothing is tied.

- **Sessions** (Gym, Study): tap per set or question, or type the total when you finish. Alerts pause meanwhile, then resume if you stop tapping (90 min gym, 60 min study).
- **One-tap habits** (Woke up, Meal, Bathroom, Left the house): each logs a set number of sips.
- **Alerts**: "Take 9 sips. 24 of 93 done, 4 missed." Skipped when you're on pace.

## How alerts work

`worker/` is a small private server on Cloudflare's free plan. The phone sends it the goal, habits, today's count and any
running session each time something changes. It works out the next alert, sets an alarm, and sends a Web Push that Sips shows.
Both sides run the same `worker/src/core.js`.

- iPhone needs iOS 16.4 or later and Sips opened from its Home Screen icon.
- The first phone to connect owns the server. Its secret stays on the phone and in backups. To move phones, restore the backup.
- Tapping an alert opens Sips and asks "Drank 5 sips?".
- Why not ntfy.sh: it blocks requests from github.io pages, and its free quota is shared by everyone on the same IP address.

Deploy: the button in Sips, or `cd sips/worker && npm install && npx wrangler deploy`.

## Knowing what you're doing

Nothing is scheduled. A session exists only because you started one, and hourly alerts pause until it ends.

- **Gym starts when Hevy opens.** Hevy's API only lists finished workouts, so an iPhone automation opens a link when the Hevy app opens.
- **Gym ends when the workout is saved.** The server asks Hevy every 4 minutes during a gym session, sends the set count, and Sips asks whether you drank them. Needs a Hevy Pro API key, which stays on your server.
- **Study starts and ends in the Claude chat**: `POST /s/KEY/start/study`, `/nudge/study?n=10`, `/stop/study`. That key can't read anything.
- If nobody says it ended, alerts come back 90 minutes (gym) or 60 minutes (study) after the last sign of life.

## Look

Each dot is a sip, and it's the dot of the *i* in the logo. Water is ice on cobalt, gym is tangerine, study is lemon. The bottom panel takes the flavour
of whatever is running. Hollow dots are due now, pink ones were missed. Type is Bagel Fat One and Gabarito.

## Pacing

`worker/src/core.js` holds all of it. The goal is split evenly over slots from 10 min after waking to 1 h before bed. Missed sips carry
forward, but one alert never asks for more than double its share or 700 ml an hour.

Tests: `node sips/tests.js`
