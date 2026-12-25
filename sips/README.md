# Sips

Water tracker that ties sips to things you already do, and alerts you when nothing is tied.

- **Sessions** (Gym, Study): start and end by themselves. Hourly alerts pause meanwhile.
- **One-tap habits** (Woke up, Meal, Bathroom, Left the house): each logs a set number of sips.
- **Alerts**: "Take 12 sips. Then tap here to log them. 10 of 75 done, 22 missed." Tapping logs them. Skipped when you're ahead.
- **Scroll toll**: opening the apps you pick costs a sip. **Leaving home**: asks if you have your bottle.
- **The cactus talks** in the alerts, and learns which tone you answer.
- **The day starts when you wake up**, once your alarm is connected.
- **The cactus grows** a little every day you reach your goal, and never shrinks.

## How alerts work

`worker/` is a small private server on Cloudflare's free plan. The phone sends it the goal, habits, today's count and any
running session each time something changes. It works out the next alert, sets an alarm, and sends a Web Push that Sips shows.
Both sides run the same `worker/src/core.js`.

- iPhone needs iOS 16.4 or later and Sips opened from its Home Screen icon.
- The first phone to connect owns the server. Its secret stays on the phone and in backups. To move phones, restore the backup.
- Tapping an alert logs what it asked for and opens Sips, with an Undo. iPhone web apps can't have buttons on alerts, so the tap is the button.
  The service worker leaves the tap in a small cache (`sips-inbox`) and the app logs it once. Sips you already logged by hand since that alert are subtracted.
- Only one "Take N sips" sits on the lock screen. A new one replaces it, and opening Sips clears it. The toll and the bottle question don't replace it.
- Each alert reports back when it lands. If two in a row don't, Sips says so and offers Reconnect.
- If the push service is down, the same alert is retried every minute for 20 minutes, then dropped.
- After two ignored alerts it asks "Already drank?" instead of repeating itself. A sip or two left over waits for the next alert.
- Back in Hevy with no sip for 20 minutes? It says "Sip before the next set".
- Why not ntfy.sh: it blocks requests from github.io pages, and its free quota is shared by everyone on the same IP address.

Deploy: in Cloudflare create an application from this GitHub repository with root directory `sips/worker`. Every push to `main` then updates it.
By hand: `cd sips/worker && npm install && npx wrangler deploy`.

## The cactus's voice

`worker/src/voice.js` has the lines: three tones, plus plain, each getting louder the longer you ignore it. The server picks a tone by chance, weighted by how
often each one worked. Worked means at least half of what the alert asked for was logged within 30 minutes. Only the last few dozen alerts count, so it can
change its mind. The sip counts are in every alert whatever the tone. You can fix a tone under Settings, Alerts.

## Backup

Once alerts are on, the phone keeps a copy of everything on the alert server: one record per day, updated with each change. The restore code (server address
and key) brings it all back on a new phone or after the icon was deleted. Whoever has the code can open your Sips. The `/s/KEY` links can't read anything.

## Knowing what you're doing

Nothing is scheduled and there is nothing to start by hand. Hourly alerts pause while a session runs.

- **The day starts when the alarm is stopped** (`/s/KEY/wake`, from an iPhone automation). The goal is spread over what's left of the day, so sleeping in never means waking up behind.
  With several alarms, the last one before you're up counts. No alarm? Opening Sips after the usual time starts it, or 2 hours after that time.
- **It ends at bedtime**, or when Sleep Focus turns on if that automation exists (`/s/KEY/sleep`).

- **Gym starts when Hevy opens.** Hevy's API only lists finished workouts, so an iPhone automation opens a link when the Hevy app opens.
  Opened once and nothing since? That was probably just a look, so it ends by itself after 30 minutes.
- **Gym ends when the workout is saved.** The server asks Hevy every 4 minutes for up to 3 hours, and Sips asks whether you drank a sip per set.
  Needs a Hevy Pro API key, which stays on your server.
- **Study starts with the first question in the Claude chat**: `POST /s/KEY/start/study`, `/nudge/study?n=10`, `/stop/study`. That key can't read anything.
- **Scroll toll** (`/s/KEY/toll`, from an automation on the apps you pick): "1 sip first", at most every 20 minutes. Not at night, in the last hour before bed, during a
  session, right around an hourly alert, after a recent sip or once the goal is reached. Tolls you didn't tap are asked about once, next time you open Sips.
- **Leaving home** (`/s/KEY/leave`): "Got your bottle?", at most every 2 hours. iPhone notices only once you're out, so it also says to grab water on the way.
- If nobody says it ended, a session ends 90 minutes (gym) or 60 minutes (study) after the last sign of life.

## Look

A cactus on a windowsill. It droops and yellows as you fall behind, flexes at the gym, reads while you study, blooms when the day is done and sleeps
after bedtime. When you drink, water lands and it perks up. The wall changes colour with it. The headline says the one thing to do and the big button
does it; the bar shows sips done (green) and missed (striped). Type is M PLUS Rounded 1c.

`cactus.js` draws it for the app and the icon. Every pose is the same list of numbers, so any pose can move to any other. A new one needs an entry in
`POSE`, one in `FACE`, one in `ALT` and a wall colour in `index.html`.

Designed with [Impeccable](https://github.com/pbakaus/impeccable) and [Taste Skill](https://github.com/Leonxlnx/taste-skill).

Growth: `GIFT` in `cactus.js` says which goal day brings an arm, a pot or a baby cactus. Every other goal day brings a flower. The days live in `S.won` on the
phone and in backups.

## Pacing

`worker/src/core.js` holds all of it. The goal is split evenly over slots from 10 min after waking to 1 h before bed. Missed sips carry
forward, but one alert never asks for more than double its share or 700 ml an hour.

Tests: `node sips/tests.js` for the rules, and `node sips/day.js -v` to live whole days against the real server code with a fake clock and read every alert.
