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
- Tapping an alert opens Sips, where one button logs what it asked for.
- Why not ntfy.sh: it blocks requests from github.io pages, and its free quota is shared by everyone on the same IP address.

Deploy: the button in Sips, or `cd sips/worker && npm install && npx wrangler deploy`.

## Knowing what you're doing

Nothing is scheduled and there is nothing to start by hand. Hourly alerts pause while a session runs.

- **Gym starts when Hevy opens.** Hevy's API only lists finished workouts, so an iPhone automation opens a link when the Hevy app opens.
  Opened once and nothing since? That was probably just a look, so it ends by itself after 30 minutes.
- **Gym ends when the workout is saved.** The server asks Hevy every 4 minutes for up to 3 hours, and Sips asks whether you drank a sip per set.
  Needs a Hevy Pro API key, which stays on your server.
- **Study starts with the first question in the Claude chat**: `POST /s/KEY/start/study`, `/nudge/study?n=10`, `/stop/study`. That key can't read anything.
- If nobody says it ended, a session ends 90 minutes (gym) or 60 minutes (study) after the last sign of life.

## Look

A pool from above. Each float on the lane rope is a sip, and the rope is an S. Floats surface as you drink: white for plain water, coral for gym,
yellow for study. Short dark floats were missed, white hollow ones are due now. The deck turns the colour of the running session. The headline says
the one thing to do and the big button does it. Type is Archivo. `rope.js` draws the rope for the app and the icon.

Designed with [Impeccable](https://github.com/pbakaus/impeccable) and [Taste Skill](https://github.com/Leonxlnx/taste-skill).

## Pacing

`worker/src/core.js` holds all of it. The goal is split evenly over slots from 10 min after waking to 1 h before bed. Missed sips carry
forward, but one alert never asks for more than double its share or 700 ml an hour.

Tests: `node sips/tests.js`
