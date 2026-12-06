# Roadmap

# Vehicle faults found in the v2.39 review

The v2.39 reviewer, looking at renders made for the wheels, found these in parts that update did not touch. Each needs the vehicle rules in CLAUDE.md (renders before and after, close-ups, a second look).

- ~~**The Range Rover's boot spare strap** (`src/render/rangieGear.ts`) ends at the tyre's edges with nothing holding it: take it down to an eye on the floor and over the top to the side wall. The tyre's edge also meets the folded rear seat.~~ Fixed in v2.49.
- ~~**The box trailer's jockey wheel** (`src/render/trailerView.ts`) meets its post at the top of the tyre: give it a fork down to the hub.~~ Fixed in v2.48.
- ~~**The trailers' safety chains** stand out stiffly in mid-air from under the coupling: let them hang to the drawbar.~~ Fixed in v2.48.
- ~~**The Hilux's rack plank** passes over the top of the tub spare, its clamps showing below the plank.~~ Checked in v2.57: since v2.41 the boards ride on the roof rack and only straps cross the spare. No change.

# ~~Browser tests failing since before v2.40~~ (fixed in v2.50)

Run on their own (not alongside 4WD Simulator's, which shares the preview server's port), these eight fail on v2.39 and on v2.46 alike, so none came from the boards, the water or the test-mode jumps:

- `e2e/episode.spec.ts`: camps save the run (line 38, a list of two entries differs).
- `e2e/m4-tools.spec.ts`: the code-built 40 never floods on the Daintree's deep line (line 95, after v2.38 moved the FJ40's intake to its snorkel).
- `e2e/m6-audio.spec.ts`: the last bird heard is a magpie where a kookaburra is expected.
- `e2e/night.spec.ts`: the result card never opens (line 27).
- `e2e/sideTrips.spec.ts`: the journal lists four trips where three are expected.
- `e2e/touch.spec.ts`: on a phone the controls test times out (line 14), and pulling the stick back gives throttle 1 where 0 is expected (line 270).
- `e2e/uiSize.spec.ts`: on a 390 × 844 phone a prompt or note is not found (line 93).

# Vehicle faults found in the v2.41 review

Seen in renders made for the stowed boards, in parts that update did not touch:

- ~~The roof spare overlaps the rack's rear right corner on the MQ Patrol, the 60 Series and the Range Rover (a rack bar crosses its tread).~~ Fixed in v2.49.
- ~~The Unimog's rack feet stand on the canvas tilt; its side spare lies partly against the canvas; a step frame passes in front of a side box.~~ Fixed in v2.48 (the step frame was checked from above: it stands 0.35 m ahead of the box, clear of it).
- ~~The Troop Carrier's roof spare straps are square loops wider than the tyre.~~ Fixed in v2.49.
- ~~The LC79's spare clamp bar has no post at either end.~~ Fixed in v2.49.
- ~~The Perentie's rack has a lengthwise bar on the left only.~~ Checked in v2.49: it has one on each side (x ±0.54); from the rear quarter the right one is hidden beside the right pair of sand channels. No change.
- ~~From the v2.51 review (renders made before v2.49's roof-spare fixes): on the Troop Carrier and the LC79 the right-hand recovery boards overlapped the roof spare and its strap; the Camel's side ladders show a gap above the rack's lower rail, held only by the clamps; you can see the ground through the spoke gaps of the LC79's, 60 Series', MQ's and Unimog's wheels; the Perentie's rack posts meet its rolled side curtain; the 40 ute's tie-down cords stand off the bag.~~ Done in v2.57: the Camel's ladders stand on ledges; the brake drum behind every wheel, whose colour read as the ground through the gaps, is a cool grey; the 40 ute's ropes lie on the load, and on the right go over the drop side to hooks on its outside (they went through its top rail). Checked, no change: the Troop Carrier's and LC79's boards are clear of the spare and strap (since v2.49), and the Perentie's posts stand 1.9 cm clear of the curtain. The v2.57 review also found the Unimog's black hub cover reading as a hole in each wheel (fixed in v2.57: green with a bolt ring); the exhaust tips it saw on the Forty's, 60's and Sooty 80's right rear tyres and the Shortie's snorkel under its rack were checked in close-ups and are clear.

# Vehicle faults found in the v2.48 review

Seen in the v2.57 and v2.58 reviews, in parts those updates did not touch (check each in a close-up first; some may be the camera's angle):

- The Unimog's side spare: the top of its tyre looks to touch the roof rack's front upright and a short bar along the body's top rail (`set-unimog/side.png`, `front-left.png`, `top.png`), and a grey part touches the bottom rear of its tread.
- The Unimog's left jerry can may overlap the sloping rear end of the left rear mudguard (`set-unimog/side.png`).
- The Unimog's mirror arms on the snorkel side look to run through the snorkel pipe (seen from the front and from behind; v2.58 review).
- The Unimog's cockpit view: a broad green column at the right windscreen pillar with a rounded lump at its foot on the dash (perhaps the snorkel seen through the glass), a small black gap where that pillar meets the roof, and two small grey cylinders at the lower left that look to float (v2.58 review).
- The 40 ute: a grey cone stands on the front tyre's tread inside the arch with nothing holding it (`set-ute40/wheel-front.png`, `side.png`), and the snorkel ends in a blunt cylinder beside the wing without reaching into it.

Seen in renders made for the trailer and Unimog fixes, in parts that update did not touch:

- ~~The Unimog's right cab step sits close over the flat spare under the tray, and the left step's front edge is close to the front tyre.~~ Fixed in v2.55 (shallower rungs: about 10 cm from the front tyre and 7.5 cm from the flat spare).
- ~~The No. 5's prop leg passes through the drawbar with no clamp round it, and stands a little above its foot plate.~~ Fixed in v2.55.
- ~~The No. 5's spare's tread meets its bracket on the drawbar.~~ Fixed in v2.55 (on a post, 0.1 m higher). Its collision box in `src/data/trailers.ts` still stands where the old one did, lengthwise (0.2 m wide, 0.76 m long, centre 0.43 m up), while the drawn wheel stands across the drawbar with its centre 0.53 m up: turn the box to match, then check the hitched turning and tipping tests.
- ~~The Unimog's dropside stiffeners stand 6 mm into the canvas's skirt where it hangs over the dropside's top (v2.52 review).~~ Fixed in v2.55.
- ~~Both trailers' leaf springs float with nothing holding them, and run into the tyres' inner faces (v2.55 review).~~ Fixed in v2.55.

# Vehicle faults found in the v2.49 review

Seen in renders made for the roof spares, in parts that update did not touch (each to be checked close up first; some may be the camera's angle):

- ~~The LC79's door spare: the bottom of its tyre looks to touch the tray deck from behind.~~ Fixed in v2.56 (3 cm higher; it was 3.6 cm off the deck).
- ~~The MQ's rear spare looks to touch its right tail lamp from behind.~~ Checked in v2.56: the tyre's edge is 5 cm inside the lamp's. No change.
- ~~On the MQ's and the 60's racks the lower rail runs past the corner posts at the ends, like a stub.~~ Fixed in v2.56.
- ~~Stacked recovery boards show a gap between the two layers at their ends.~~ Fixed in v2.56 (the MaxTrax-style boards nest).
- ~~In the cockpit views, a deep dark panel hangs under the headlining across the top of the screen (MQ, Troop Carrier, and deepest on the Range Rover); the 60's cockpit view shows no headlining at all.~~ Fixed in v2.56 (the sun visors fold up against the headlining); the 60's headlining is above that camera's view.
- ~~In the Range Rover's load bay a trim board seems to stand off the side wall at an angle.~~ Fixed in v2.56 (one board, in line with the door trims).
- 4WD Simulator still needs v2.49's vehicle files (`rangieGear.ts`, `mqGear.ts`, `hj60Gear.ts`, `troopyBody.ts`, `lc79Body.ts`, `spares.ts`) carried across: attaching that repository was refused in the v2.49 session.

# The Telegraph Track (Episode 2)

The owner asked for a second level, shorter and harder than the CREB. It is built in three stages from `docs/PLAN-telegraph.md`: stage 1 (the level, playable end to end) in v1.96; stage 2 in v1.99; stage 3 (the Dulhunty gauging station side trip and thicker creek forest) in v2.00, built before the owner's play test, so polish from that test is still to come.

- ~~**Wheels that a hole can hold.**~~ Done in v2.01 for potholes: at a crawl, a tyre hanging in a hole whose floor is far below the edge ahead meets that edge as a wall, and a tyre in a pothole is walled at its sides too (`src/sim/vehicle/wheelContacts.ts`). Bertie's holes are now sheer-sided potholes and hold a car. Still open: Palm Creek's rut (0.5 m, too shallow to tell from a log) and Gunshot's Chute taken crooked (a landing, not a wall).

# The Telegraph Track North (Episode 3)

The owner asked to continue building new tracks (November 2026). The northern half of the Old Telegraph Track, from the Bamaga Road turn-off to Nolans Brook, is built in stages from `docs/PLAN-telegraph-north.md`: stage 1 (the level, playable end to end) in v2.17, built without a play test.

- **Stage 2 (v2.21): built** without a play test: the side tracks to Fruit Bat Falls and to Eliot and Twin Falls (one side trip, paying a tyre plug), a Patrol coming south between Sam Creek and Mistake Creek, a drowned HiLux in Nolans Brook paying a jerry can, and one dead tree a run on the long drive. To check in a play test: are the falls worth the time; can the drowned HiLux be winched from the shoal without being carried off it; does the Patrol get past.
- **A soft bed under water: built in v2.22** as a setting a creek asks for (`CreekDef.softBed`), used at Nolans Brook. Open: whether the southern episode's sand creeks (Ducie, Bertie) should ask for it too, which would need their scripted drives run again; and whether a soft bed should stop a car dead, which needs the wheels to dig in rather than only drag.
- **Stage 3:** polish from play tests. v2.19 acted on Codex's first one (Canal Creek's shelf marked, low range taught before the first water, the winch chooser's arrow and bar). It did not reach the long drive's bog or Nolans Brook; v2.20 checked both from the seat in a browser (the bog shows in time and now has two rocks to winch to; Nolans Brook's line is marked with a rock and two signs). v2.23 acted on Codex's second, a spot test of v2.22 (the starting load, the turn at Nolans Brook, the falls' cost said on the track); it did not clear the bog, cross Nolans Brook or recover the HiLux. v2.24 acted on its third, targeted drives and recoveries on v2.23 (the note makes way for a warning, a cue back to the line after a recovery, named boulders at the bog). Still open, for the owner's play test: is the rise at Nolans Brook too fast or too slow; do the marks at Canal Creek and Nolans Brook give too much away.

# The Tip (Episode 4)

The owner asked for the next episode (December 2026). Planned in `docs/PLAN-tip.md`, to be built in stages: stage 1 the level playable end to end (the sea and tide, the beach, the creek mouth and the inland track, the camp, the rainforest, the DC-3 side trip); stage 2 Somerset, a 4WD bogged on the beach, a 4WD coming the other way and a fallen tree; stage 3 polish from the owner's play test. Stage 1 is shipping in four updates: v2.59 the route drivable with the sea at a fixed level; next the tide; then the inland track and the DC-3 side trip; then scripted drives and tuning.

# Make the CREB the heart of the game

The owner found Episodes 2–4 boring and easy and wanted the game to focus on Episode 1, the CREB Track. v0.64 added a scored finish (medal, score out of 1000, best score and time). Build the rest one update at a time, in this order. Wildlife was considered and turned down.

1. ~~**Remove Episodes 2–4.**~~ Done in v0.73. The trailer code stays: the Army supply run (v1.06, a Start option on the welcome screen) tows one, and test mode can hitch one.
2. ~~**Section times.**~~ Done in v0.65.
3. ~~**Ghost car.**~~ Done in v1.00 (`src/sim/ghost.ts`): the quickest finish follows you as a pale car; the pause menu shows the gap. Still open: a live gap on the driving HUD and a setting to hide it.
4. ~~**Changing track conditions.**~~ Done: each run rolls dry, wet or just-reopened from the seed; bogs, creeks, current and grip scale with it, the briefing names it, and a camp restart keeps the roll. Clay churn and its visible ruts are also implemented.
5. ~~**Engine strain.**~~ Heat done in v0.67; the bow wave in deep crossings taken too fast in v0.70.
6. ~~**Tyre pressures.**~~ Done in v0.67; the timed compressor in v0.70.
7. **Other traffic.** ~~Oncoming 4WDs on narrow sections that you pull over for~~ (done in v0.69, `src/sim/traffic.ts`). Stranded drivers to winch out for fuel or plugs done in v0.71 (`src/sim/stranded.ts`).
8. ~~**Night finish.**~~ Done in v0.66.

# Sim-audience follow-ups

For players who like 4WD challenges and realistic driving. v1.35 added the manual gearbox (controller only). Its "Manual with clutch" option (○/B as the clutch) was shelved in v1.37, because a controller button is a poor clutch. The owner has permanently ruled out steering-wheel and pedal support and manual shift buttons on phones; do not put these back on the roadmap or plan to restore the clutch option. Next, one update at a time:

1. ~~**Transfer case.**~~ Done in v1.63: part-time 2H/4H/4L, manual/automatic hubs, full-time centre lock, wind-up, HUD and touch status, and camp persistence. Starts in 4H with hubs and centre locked, retaining the existing route tuning. The first scored gate course followed in v1.68.
2. ~~**Scored gate course on the CREB.**~~ First course done in v1.68: eight numbered gates on the knoll rock climb, a live score and timer, penalties for flags, skipped gates, reverses, knocks and winching, and saved personal bests per vehicle. More courses on other climbs can follow.
3. ~~**Tyre pressure in psi and more recovery gear.**~~ Done in v1.67: 18/24/36 psi settings, timed deflation/inflation, per-wheel readings and camp persistence; double-line winching through a snatch block; automatic tree protectors; rear recovery points on stranded vehicles; a timed shovel job with local relief that wheelspin wears away.
4. ~~**Mirrors and head motion** in the driver's seat.~~ Mirrors done in v1.70, including existing interior rear-view mirrors, quality-scaled updates and an on/off setting; removed in v2.54 at the owner's request (plain glass again, the setting gone). Subtle acceleration-driven cockpit head motion followed in v1.72, with a saved Off option.
5. **Solid-axle articulation.** First stage in v1.65: fixed-length axle geometry, shared tyre camber and moving spring/link attachments. The existing massless raycast suspension and low-range flex tuning remain; separate unsprung axle bodies and their suspension/handling retune are still open.

# Performance follow-ups

Left open by `docs/PLAN-efficiency.md` (Phases 1–7, v1.44–v1.59). Measure each first, with `?bench`, `?debug` and `window.__game.breakdown()` on the owner's phone and desktop, and ship it only if the numbers improve.

- **Tree tiles copy all 42 tree geometries each** (`src/render/vegetation.ts`); sharing them would save memory and upload time.
- **Nine footprint rays per wheel** (`src/sim/vehicle/wheelContacts.ts`); fewer may hold the same contact.
- **A traffic car's `VehicleModel` is built inside the physics step** (now in `src/core/trafficCars.ts`); building it ahead, or off the step, would remove a hitch when one appears.
- **Terrain generation in a Worker**, which is most of the 20 s between Drive and Ready on a 4-core machine.
- **The props mesh stays one mesh** (v1.49 measured at most about 2% of the triangles to gain for 5–15 more draw calls a pass); revisit only if a GPU trace says otherwise.
- **One shader program still compiles after Ready** (v1.46), made by something drawn only once driving starts; finding it needs a GPU trace. Dawn and a vehicle swap still recompile, where dusk no longer does.
- **Unit-test shards are uneven** (about 545, 600 and 225 s of test time, v1.45), because Vitest shards by a hash of the path; a sequencer balanced by duration would need timings kept between CI runs.

# Other follow-up work

- **Tyre marks and ruts, as 4WD Simulator has them** (a later idea, not asked for). That game's wheels leave tyre marks (its v0.25) which on soft ground are drawn as ruts that deepen with each pass (v0.30) and can be felt (v0.31): a wheel in a rut sits lower, drags and is held in it. The felt part is in this game's engine since v2.36, switched off (`EpisodeDef.feltRuts`, `VehicleEnv.ruts`, `src/data/rutFeel.ts`). Bringing it here needs the tyre mark store and its drawing carried across, and then every crossing and bog driven again, since their scripted drives were tuned without wheels that sink into their own tracks.

- **Vehicle audit (November 2026).** `docs/AUDIT-2026-11.md` lists the faults found in the FJ40 and the Perentie by comparing 24 large pictures of each (`scripts/studio-audit.ts`) with their reference photographs. v1.85 to v1.87 closed the FJ40's list; the Perentie's list is being done in three stages (v1.90: what holds the rack, cans, aerial and spare, and the rear panels; v1.91: the front; v1.92: wheel arches and roll bar; v1.93: the cab's width, windscreen and wing intake; v2.04: its wheels, which closed the list). The LC79 was done in v1.94 and v1.95 and the GQ Patrol in v2.04 and v2.05. The Troop Carrier was done in v2.08 (the cab and roof) and v2.11 (the grille, wheel openings, rear and side details). The 40 Series ute was done in v2.12 against the FJ40's photographs (the snorkel, winch, door glass and exhaust); its own folder still has no photograph, because Commons refused the six HJ47 and FJ45 ute files from the container (their names are in its `SOURCES.md`). The 80 Series was compared in v2.13 (the grille, winch and exhaust; its factory body still matches `side-left.jpg`). The 60 Series was compared in v2.14 (the lamp surrounds, grille, winch and exhaust). The MQ Patrol was checked in v2.15 against its renders only (the winch, dashboard, exhaust and battery box): its photographs are still not in the folder, because Commons refused them again. The Range Rover was checked the same way in v2.16 (the winch, exhaust, wheelhouses, dashboard and rear corners). The Hilux single cab was done in v2.09 (the waist and tub rail raised, a lower cab, the falling bonnet, the real width with flares, the black grille, the tailgate), and its bonnet line corrected in v2.10 from a lower photograph. A square-on side photograph of a 1979–83 4WD would still be worth having: none is in Commons' category. The Camel Trophy Ninety was done in v2.18 against the Land Rover 90 drawing in the Perentie's folder (the body 0.12 m further back on its wheels, the narrower cab, flat-topped wheel openings, the leaning windscreen, the snorkel, cage and exhaust); it still has no photograph of a 1986 car. Three vehicles are left: the earlier 40 Series (`forty`), the Hilux SR5 Xtra Cab (`xtracab`) and the Unimog (`unimog`). Review them the same way, one or two at a time (a review is about 260,000 tokens), starting with the ones the owner drives. v1.84 fixed the track and menu faults from the same audit.
- **Menus, still open after v1.84:** the journey page's vehicle chooser is a wrapping grid; Pause → Vehicle is a long list of paragraphs; Pause → Map → ○ closes the map and the pause menu together. Grass tufts, shrubs and rocks beyond the shadow map take no shade from the trees above them (the ground does since v1.84).

- **More side quests and interesting discoveries off the beaten track on the CREB.** First set in v1.66: the lost-logbook delivery, the last-pole survey with a new clearing beyond the linesman’s hut, and a three-stop falls/lookout scrapbook. Pause → Trip journal tracks directions, observations and camp-saved progress. Still open: more optional recoveries, hidden camps and abandoned equipment, with distinct tasks and worthwhile rewards.

- Telegraph Track South is the game's Episode 2 and Telegraph Track North its Episode 3 (both above).
- A later delivery mission towing another vehicle.
- The 80 Series stays a Sooty MkII-inspired draft, and **correcting it against the real car is blocked on licensing, not effort**: no photograph of Sooty exists under a licence that allows redistribution here (searched again November 2026 — it appears only in 4WD 24/7 videos, magazine features and retailer pages). v1.41 took what could be taken without pictures: MY4X4's written specification is now in `SOURCES.md`, with the three places the game's car disagrees with it (both diff locks, the snorkel, the rear bar and swing-away spare). The factory body underneath was re-checked against the black VX photographs at the calibrated side camera and matches within the deviations already recorded. To go further the owner would have to supply photographs he has the right to commit, or decide to drop the Sooty framing and call it a built-up 80.
- The Hilux SR5 Xtra Cab (v1.78): replace its eleven reference photographs with the Commons originals (the committed files are the scaled copies Wikimedia would serve; `reference/vehicles/hilux-sr5-xtracab-1985/manifest.json` has the URLs), find a square-on side view of an Xtracab, and check the fit-out against film stills (IMCDb refused the build container). `SOURCES.md` lists what is not confirmed: 31 or 33 inch tyres, lift or none, the roll bar's hoops, the rear bumper's shape, the hubs.
- Resolve the Army No. 5's documented width discrepancy and the estimated floor, prop-leg and spare-wheel details (`reference/vehicles/army-no5-trailer/SOURCES.md`).
- Download the original box-trailer reference photograph; the model was matched to the Commons preview (`reference/vehicles/box-trailer-6x4/SOURCES.md`).
- Vehicle triangle counts: done in v1.24 and v1.29 (every vehicle under 80,000; `npx vite-node scripts/tri-count.ts` prints the table). Still open if ever needed: fewer, larger blocks for the TOYOTA and NISSAN lettering, and the HJ60's script as one block a word.
- The browser tests (`npm run test:e2e`) have eight long-standing failures, found in v1.39 on the first run of the suite in a cloud container (v1.33 made it runnable there at all). They fail the same way on v1.32, so they predate this work and none is a regression: `devMode:4` (the car moves 2 m of the 8 m the test wants at half throttle, the same figure to five decimals on both versions), `episode:15`, `launch:147` (was `launch:144`), `m5-ui:35`, `night:4`, `touch:234` and `touch:280`. `episode:103` fails on v1.32 and passes on v1.39 after a 20-minute run, so it is flaky. `devMode:4` and `m5-ui:35` passed on the v1.46 run. `m4-tools:15` ("the car never stalls at the Daintree crossing") also fails, on v1.45 as well, so it predates the efficiency work. `vehicles:13` (changing to the Land Rover from the pause menu) is flaky: on the v1.52 full run, and alone on v1.51, it timed out waiting for the engine to catch after the swap, and alone on v1.52 it passed. A likely cause is a race in the test: `waitEngine` starts the engine as soon as the vehicle id changes, and `restartFromCamp` switches it off again when its fade ends. `m5-ui:35` passed on the v1.52 run. CI runs lint, the unit tests and the build, not these, which is why they went unnoticed. Work out for each whether the game or the test is wrong. `launch:40` passed on v1.95 (it now expects two episodes, v1.97). In a cloud container, run the suite with `CHROMIUM_PATH=/opt/pw-browsers/chromium`. The full run on v2.19 (65 tests, 1.3 hours) failed nine: `episode:15`, `m4-tools:15`, `night:4`, `touch:234` and `vehicles:13` from the list above, and four not on it. Of those four: `sideTrips:4` also fails on v2.16 (the journal lists four trips on the CREB and the test expects three, so the test is out of date); `toolMenu:4` is flaky (it passed on v2.16, and on v2.20's build passed twice and failed once in three runs alone: two tool labels' boxes overlap, so it probably measures before the menu has settled); `touch:82` (waiting for `.tool-ring`, 15 minutes) and `uiSize:71` (no `.prompt` or `.history-card` on the page when it measures) fail the same way on v2.16. So none of the four is new with v2.17 to v2.20, and each needs the same question as the rest of this list: is the game or the test wrong. `devMode:4`, `launch:174` (was `launch:145` until v2.23 added a test above it, and `launch:147` before that), `m5-ui:35` and `touch:276` (was `touch:280`) passed.
- Real-device checks in README.md ("What to test", the last ten versions) and docs/TESTED.md (older ones). An unchecked box records an unverified check, rather than a known game fault.
- Optional, not requested: Episode 2 supply side trips and diary entries for Episodes 1–2.
- CREB follow-up, shared code: append `map.bogs` to `features.mudHoles` so authored bogs get winch trees and puddles without a hand-placed boulder. A per-track crown rut would save episodes from authoring erosion coordinates by hand.

Episode 4 (the Frenchmans diesel delivery with a trailer) was removed in v0.73. The trailers, hitching, HUD, sound, the arrival check (`src/sim/supplyRun.ts`, v1.51), water forces, spilled drums, trailer punctures and cargo checkpoint state remain in the code, used by the Army supply run (v1.06) and by test mode. The `delivery` episode field went in v1.51.

- Roll torque with the true steered axle: `addRollTorque` still uses the mirrored axle direction for steered wheels (about half the physical roll torque at full lock) because `rollTorqueScale` and the §6.2 roll checks were tuned with it; switching to `steeredAxle` rolled the car in a full-lock turn while towing (v1.25). Retune the roll per vehicle with the true axle, then re-check the trailer tests.
- Pothole pinching on the paddock road: since the footprint rays sample along the wheel's true rolling direction (v1.19) neither vehicle cuts a tyre at 47 km/h over the clear stretches, and the "pinches tyres on the paddock road taken fast" test fails. Decide from a play test whether the potholes should pinch more often, then tune `damageTuning.tyre` and the test together.

- **Body clearance through full suspension travel.** v1.65 removes the ute crossmember, MQ inner trim and Range Rover load-floor/seat intersections at moderate articulation, with tyre-volume regression checks. Before adding unsprung axle bodies, check every vehicle’s full-bump and full-steering envelope and tune body clearance and travel together; shortening the ute’s travel alone stopped its knoll rock climb. v1.78 measured one case with rays through the tyres: at full lock the front tyres meet the shared suspension's drawn front dampers and their mount struts (`chassis-suspension-mounts`, `damper-0/1` in `src/render/vehicleSuspension.ts`) on the Hilux, the HJ60 and the SR5 Xtra Cab alike. The Xtra Cab's own body is clear at full bump and full lock (`tests/xtracab.test.ts`); the dampers' place is shared by every leaf-sprung vehicle.

- **Washout wear, follow-ups (v2.42, v2.45, v2.47).** (1) The boards' preview shows the ramp to come since v2.51. (2) The smaller washouts in `rough: { washouts }` are dips in the ground with no sheer edge, so they do not wear. (3) The wear is kept through restarts from camp but not in the save: a reload starts the washouts square. (4) Once dug, the floor in the gap is drawn plain, without the ground's texture, and the old puddle at the sand washout still draws at its own level.
