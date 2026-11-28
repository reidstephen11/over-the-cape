# Play test brief: can a new player read the ground?

You are play testing a browser driving game, Over the Cape, as a player who has never seen it. Do not change any code. Your job is to drive four places, decide your line from what you can see, and report.

## The one rule: stay uncoached

You are standing in for a new player, so do not read anything that explains these places before you drive them:

- Do not open the repository's source, `docs/`, `README.md`, the tests or the commit history.
- Do not look at the debug overlay's map or teleport list to find out where the hazards are.
- In the game, read what a player would read: the briefing, signs, the hint line on screen and the trip journal. Note whenever you used one of these, because whether the words or the ground did the work is part of what we want to know.

If you read something you shouldn't have, say so in the report and carry on.

## Setup

- Game: https://reidstephen11.github.io/over-the-cape/ (desktop browser, a fresh profile with no saved progress).
- Vehicle: the FJ40, on Mild.
- Drive each place from far enough back that you arrive the way a player would. If getting there takes too long, you may open `?dev` (choose the episode, time of day and weather) or `?debug` (its +30 minutes button), but only to save driving time. Say in the report wherever you did.

## The four places

1. **Canal Creek** (Telegraph Track North, early in the episode). A deep creek crossing.
2. **The long drive's bog** (Telegraph Track North, later on). A soft stretch on the track.
3. **Nolans Brook** (the end of Telegraph Track North). A deep creek crossing that rises through the afternoon. Drive it twice: once around midday, and once arriving between 4 pm and 5 pm.
4. **The Daintree River** (the CREB Track, the first episode). A river crossing.

## At each place, do this in order

1. **Stop before you commit.** Stop where a careful driver would stop to look, before any wheel is in water or soft ground.
2. **Take screenshots** from the driver's seat and from the chase camera at that spot.
3. **Write down your line before you move.** Where you will put the wheels, where you will go out the far side, and which things you can see told you so: water colour, broken or smooth water, the ground under the water, wheel tracks, rocks, signs, the hint text, the journal. If you can't tell, say so. That's a valid result.
4. **Drive it.** Take the line you wrote down. Don't change your mind halfway unless a driver would.
5. **Record what happened:** made it cleanly, got a warning (flooding, being carried by the current), stuck, winched, rolled, or turned back. Also note how far your actual line was from the one you planned.

## What to report

Write one Markdown file with a section for each place (Nolans Brook gets two: midday and late). Each section has:

- **Before committing:** your written line and the clues you used, word for word as you wrote them at the stop.
- **Screenshots** from the stop (file names).
- **What happened**, and whether the plan held.
- **Too much, too little, or about right?** Did the ground give the line away so plainly that there was no decision to make, leave you guessing, or give enough to make an informed call? One or two sentences on why.
- **Words or ground?** Did you decide from what you saw, or from the hint, sign or journal?

End with a short list of anything else that got in the way of reading the ground: the camera angle, glare, the HUD covering the view, the light, the speed you had to arrive at. Don't suggest fixes in code. Describe what you saw.
