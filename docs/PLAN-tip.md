# Plan: The Tip (the Jardine ferry to the Tip)

The owner asked for the next episode (December 2026). This is Episode 7 in SPEC.md §2, to be built as the game's fourth. The design was settled with the owner one question at a time on 6 December 2026, from the sources in `docs/HISTORY.md` ("Episode 4: The Tip"). Where the design and the engine disagree, the engine wins: the nearest thing the engine can do is built, and the difference is recorded under **Differences from the design** and in the version's notes in `docs/DECISIONS.md`. Numbers are targets to tune by driving, not fixed values.

## Status

- **Planned (December 2026).**
- **Stage 1: in progress, in four updates** (the owner asked for smaller pieces of work). v2.59: the route drivable, with the sea at a fixed level. Next: the tide; then the inland track and the DC-3 side trip; then scripted drives and tuning. Stage 1 as a whole: the level playable end to end: the sea and the tide (new to the engine), the beach, the creek mouth, the inland sand track, the camp, the rainforest track, the DC-3 side trip, the mission, briefing, notes with sourced history, and tests.
- **Stage 2: not started.** The side trip to Somerset; a 4WD bogged on the beach with the tide coming in; a 4WD coming the other way on the rainforest track; a tree fallen across the rainforest track.
- **Stage 3: not started.** Polish from the owner's play test.

## The design

The CREB is climbs, the Telegraph Track is steep banks and the Telegraph Track North is water. This one is sand and the sea: soft sand, a beach to drive before the tide covers it, and a creek mouth that gets deeper as the tide comes in.

- Episode id `tip`, map id `tip`, number 4, title "The Tip", route "The Jardine ferry to the Tip".
- Mission (draft): "Get along the beach before the tide, then reach the Tip before dark". Goal POI: the car park at the end of the road, where the walk to the Tip starts.
- Available from the start, with no unlock.
- About 2 km of route on a map of about 1024 × 2048 m, south to north (the real drive is about 78 km). One camp, inland after the beach. A lean load, as on the Telegraph episodes.

### What makes it different from the other episodes

- **The deadline is the tide.** The run starts on a falling tide. Low water comes a little after a clean run would reach the beach, and then the sea comes back in. Dark (6:15 pm, with an hour's grace) is still the last deadline.
- **The beach drives like a real one.** Wet sand below the tide line is firm. Dry sand above it is soft and wants 18 psi. As the tide rises, the firm strip narrows and pushes the car up into the soft sand.
- **A choice when late.** The creek mouth at the far end of the beach gets deeper as the tide rises, as Nolans Brook does with the rain. A slower, harder inland sand track goes round it and crosses the creek higher up, where the tide does not reach. A late driver either risks the water or loses time on the track and risks the dark.
- **Fine weather.** No storm. The run's track-conditions roll sets how high the day's tide comes: lowest on a good day, highest on a bad one.

### The route, south to north (metres along the route, targets)

1. **The Jardine ferry landing (0).** Spawn camp on the north bank. The ferry ride is told in the briefing only. A sandy road north through heath and woodland.
2. **The DC-3 wreck (side track, about 200).** A short fork to the fenced wreck: tail, wings and engines laid out, with a plaque. Stop for a history note and one tyre plug, as at the falls on the northern track.
3. **Down to the coast (about 450).** The track turns west through low dunes onto the beach, modelled on Muttee Head. The inland track forks off here.
4. **The beach (about 500 to 950).** About 450 m along the shore with the sea on one side and dunes on the other. Firm wet sand below the tide line, soft dry sand above.
5. **The creek mouth (about 950).** A creek running out across the beach into the sea, over a sand bar. A wade on the bar at low water; deeper as the tide rises. Firm on the bar, soft off it.
6. **The inland track (the way round).** From the turn at the coast, back through the dunes and scrub to cross the creek above the tide, and back to the route past the creek mouth. Soft sand, whoops and a bog: about half as long again as the beach, and slower.
7. **The camp (about 1100).** Inland, past the creek. Name chosen in stage 1.
8. **The Lockerbie rainforest track (about 1200 to 1950).** Narrow red dirt with the forest closed in: two or three small creek crossings and washouts, low range in places.
9. **The Tip car park (about 2000).** The goal. The closing note tells of the walk over the headland to the Tip.

### The tide

- **What it is in the engine (new):** a sea along one side of the map, flat, whose level follows the clock on its own curve (as a creek's rise follows the rain), with waves drawn but not pushing the car. The beach's grip depends on whether a wheel is below the day's high-tide line (wet, firm) or above it (dry, soft). The creek mouth's water level is the sea's when the sea is higher than the creek. The existing water handling covers the rest: drag, lift, a flooded engine, a car carried off.
- **Heights (targets):** the real range at Bamaga is about 2.2 m on a typical day and 3.2 m at the extreme, mostly with one high and one low a day. The game uses one low water in the afternoon and a rise of about 1 to 1.5 m by dark, depending on the roll.
- **What it should do (targets):** a clean run reaches the creek mouth near low water and wades about 0.3 to 0.4 m on the bar. About 45 minutes of game time later, the Hilux (the lowest intake, 0.85 m) floods on the bar; earlier on a bad day, never on a good one. A snorkel buys time but does not make the creek mouth safe late on a bad day.

### Mission and conditions

- The diary is late November 1986; the player drives today. 1:30 pm start, dark at 6:15 pm, one hour's grace, `clockRate` about 7 (as on the northern track).
- Ghost car, section times, best score and best time per episode, as on the other episodes.

### History

State only what a source says, with each claim and source in `docs/HISTORY.md`.

- **Stage 1 notes:** the ferry and the old ford (briefing), the DC-3 wreck (side trip), Muttee Head (the beach), the Lockerbie Scrub (the rainforest), the walk to the Tip (closing note).
- **Stage 2:** Somerset.
- **Game choices:** the travellers cross on the ferry (no source says whether it ran in late November 1986). The beach and the creek mouth are modelled on Muttee Head and on the beach south of Ussher Point, and are not where either really is. The route leaves out Bamaga and the other towns. Ussher Point (55 to 68 km east of the road) is only named in a note.
- **The story's end:** the briefing opens with the grandparent's last diary entry. The closing note at the car park tells of them walking over the headland to stand at the Tip.

## As built (v2.59, the route drivable)

Measured on the generated map (`tests/tip.test.ts`).

- **Route:** 2,156 m: the ferry road 525 m, the beach 617 m (to the camp), the Lockerbie track 1,015 m. The camp is 53% of the way along.
- **The sea** is a still "creek" (`sea`) 280 m wide along the east edge, its water at height 0 to meet the horizon's sea, which carries on past the map and turns west round the Tip. Its bed shelves from the water's edge at x = 330: 0.4 m deep 10 m out, 1.15 m at 30 m, 2.25 m at 70 m. Above the water the beach rises at 1 in 20 to the plain (5 m) about 110 m inland, with 40 m of dry sand.
- **The beach track** keeps about 10 m above the water's edge (about 0.5 m above the sea) for over 380 m, dry but at the creek mouth.
- **The creek mouth** (`mouth-creek`) runs east to the sea at 0.4 m/s, so it pushes a car going north towards the sea. The track crosses it on a sand bar 0.35 m deep; 10 m either side it is 0.9 m, over a soft bed. A marked rock stands at the back of the beach 30 m either side of it.
- **The two rainforest creeks** are fords about 0.3 m deep, with a marked rock above each.
- **Not built yet:** the tide (the sea stands at the run's rolled level: 0.1 m lower on a good day, 0.15 m higher on a bad one), firm wet sand, the inland track, the DC-3 side trip.

## Differences from the design

- **The sea is on the east.** The plan modelled the beach on Muttee Head, on the west coast. The game's distant country can only draw a sea to the east of the map, so the beach is on the east coast, like the beach south of Ussher Point that the plan also names.
- **Grass on the beach.** The dry sand behind the water carries the same grass tufts as the plain. To look at again with the tide's wet sand (next update).
