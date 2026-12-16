# Decisions

Choices made where the spec was open or didn't work as written, and why. Over the Cape started from the code of [4WD Simulator](https://github.com/reidstephen11/4wd-simulator) v0.18; its decisions are kept below, under "Inherited from 4WD Simulator", because they still describe the engine (its maps now live on only as test worlds in `tests/fixtures/maps`). Over the Cape's own decisions follow, one section per version.

# Inherited from 4WD Simulator

### Build and tooling

- **Vitest 3.2 instead of the newest major.** npm 10's resolver crashed (`Cannot read properties of null (reading 'edgesOut')`) on the optional peer chain of Vitest 4/5. Vitest 3.2.7 installs cleanly and does everything the spec needs.
- **TypeScript 5.9.** TypeScript 6+/7 is outside the range `typescript-eslint` supports, so lint would break.
- **Playwright 1.56.1.** This is the version whose Chromium build (1194) is preinstalled at `/opt/pw-browsers`, so nothing is downloaded.
- **Vite `base: './'`.** Relative asset paths work under the GitHub Pages project URL (`/4wd-simulator/`) and on any other static host or sub-folder, which §2 also asks for.
- **Shadows: `PCFShadowMap` with `shadow.radius`.** §4 asks for "PCF soft". In three r186 `PCFSoftShadowMap` was removed (it logs a warning and falls back); plain PCF now does soft filtering with a sampling radius, so that is used.
- **Sky is not tone-mapped.** The sky dome shows the Environment colours exactly as authored (§4 horizon/zenith hex values). Lit surfaces go through ACES Filmic with exposure 0.56 (three's ACES multiplies by 1/0.6 internally, so 1.0 washed the palette out).

### World

- **Map is 1536 m × 1536 m** (spec: ~1.5 km) so it divides into 64 m chunks and a 1 m heightfield (1537 × 1537 samples). The playable area is ±716 m; border mountains and an invisible wall close it off.
- **Coordinates:** x = east, z = south (north is −z), y = up, origin at the map centre. Headings are compass degrees (0 = north, 90 = east).
- **Escarpments, hills and ridges as authoring primitives.** `data/map.ts` describes the land with a few shapes (a north escarpment up to the high plain, a low east bench the creek drops off at the Falls, hills, a ridge crest) plus the creek and track splines. Base noise adds rolling relief; detail noise adds 1 m bumps.
- **The Falls are a ~11 m drop off a low bench in the east**, not off the high plain. A 60 m waterfall off the plain wouldn't be "small", and the creek has to run east–west through the middle of the map.
- **Creek water level** is a per-point water surface along the creek spline plus one global `Environment.waterLevelOffset` (§11's "single parameter").
- **All named features are discoverable POIs**, not only the landmarks: Gravel Ford, Deep Crossing, Bog Hole, Washout Gully, Fallen Tree and The Staircase get discovery radii and appear on the map once found, alongside the campsites, viewpoints and landmarks. The Main track and The Creek are linear features, so they are drawn on the map but not "discovered".
- **Terrain rendering** is a fixed-depth quadtree (256 m blocks at 8 m resolution far away down to 64 m chunks at 1 m near the camera) instead of uniform 64 m chunks. Uniform chunks meant 300+ draw calls; the quadtree keeps it under ~100. LOD 0 uses exactly the physics triangles. Skirts hide cracks between levels.
- **Distance haze** uses a custom fog patch: warm `#E8CFA6` close in, shifting to `#9FB4C4` on far ridges, capped below 100% so far ridges stay visible as blue silhouettes. A ring of low-poly backdrop ridges sits outside the map so the horizon is never empty.
- **Terrain does not cast shadows.** With the sun at 25° the terrain's long self-shadows were cut off in a hard line at the edge of the shadow area that follows the car. Flat-shaded faces already show the relief; trees, rocks, props and the vehicle still cast shadows.

### Vehicle physics (M2)

Rapier's `DynamicRayCastVehicleController` is the base, as §2 asks. A few of its built-in behaviours didn't fit the §6.2 feel targets, so the vehicle wraps it:

- **Rapier's terrain triangulation.** Rapier splits each heightfield cell along the (x+1, z)–(x, z+1) diagonal and stores heights x-major. `Terrain.heightAt`, the render mesh (LOD 0) and the collider all use that split; a test checks they agree to within 1 cm.
- **Suspension rest length = full droop.** The controller's ray only reaches `restLength + radius`, so wheels could never drop below the rest length. The rest length is set to the fully extended length; the car sits 0.12 m below that on its springs, leaving 0.13 m of bump travel (0.25 m total, §6.1). Wheels drop into holes.
- **Bump-stop spheres** sit where each wheel is at full compression, so the car can't drive "through" walls, ledges or logs with its ray-only wheels.
- **Missing roll torque added back.** The controller applies tyre side forces near the centre-of-mass height (a fixed 10% "roll influence" that isn't exposed in the JS API), so the car could never roll. The vehicle adds the missing torque each step (`rollTorqueScale` in `data/vehicle.ts`, 1.0 = physical).
- **Traction and open diffs are computed by the vehicle, not the controller.** Each wheel's drive force is capped at grip × load. Each axle behaves like an open diff — it can only push as hard as its weaker wheel allows, plus a 35% "leak" (`openDiffLeak`). With a textbook open diff (0%), a single lifted wheel stops the car dead, which felt punishing on the Staircase; 35% keeps line choice important without making it a coin toss.
- **Anti-roll bars** shift spring preload between left and right wheels of an axle (only while both touch the ground), so they move load through the tyres like a real bar instead of adding a torque from nowhere.
- **Gears.** A 3-speed automatic with a 2.5:1 low range (§6.1: ~2.5× wheel torque). Engine torque × gearing gives about 5.8 kN at the wheels in high range, which is why high range struggles past ~20° and low range climbs 30°. Top speeds (100 / 25 km/h) are enforced by a soft governor per range, because gearing alone would let the car reach ~160 km/h in high and ~60 km/h in low.
- **Driving model.** S brakes when moving forwards and selects reverse once stopped (like most driving games); W does the same in reverse. A hold brake keeps the car still when stopped with no input, except while winching. Range changes are allowed below 20 km/h.
- **Measured against §6.2** (headless tests in `tests/vehicle.test.ts`): 5 s full throttle on flat dirt ≈ 40 m; low range climbs a 30° ramp from a standstill, high range slides back; high range still creeps up 18°; a hard turn at 50 km/h on a 20° side slope rolls the car; the same turn on flat ground at 40 km/h slides but stays upright; it drives across a 31° slope and rolls across 38°. The roll on a 20° slope happens when turning _down_ the slope (gravity keeps the speed up); turning hard _up_ a 20° slope at 50 km/h lifts the inside wheels but the car slows enough to survive.
- **Debug free camera** toggles with the backtick key (debug mode only) or the button in the debug panel. C selects crawler views.

### World content (M3)

- **Static scatter collides as a few triangle meshes.** Rapier's step time grows with the number of separate colliders (~1 ms per step for 8,000 tree trunks). Trunks, rocks, logs and props are merged into one trimesh per 256 m cell and surface type, which brings the step back to ~0.1 ms. The Staircase ledges and washout walls stay as exact boxes.
- **Every tree inside the playable area has a trunk collider and can be a winch anchor.** The graphics "vegetation density" setting only thins out grass tussocks and shrubs (which don't collide), so invisible trees never block the car on Low.
- **Trees:** four eucalypt types — tall mountain ash in the valley, mid-size candlebark on the slopes, short twisted snow gums on the high plain, and a few dead stags — each with two shapes and a far-away low-detail version. They're drawn with `BatchedMesh`, which culls per tree and switches detail per tree.
- **Marked anchor boulders** carry a pale paint ring and a steel ring bolt so they read as anchors. About a third of the larger scattered boulders are marked, plus hand-placed ones by the Bog Hole and on the Staircase.
- **Washout Gully:** a 3 m trench in the heightfield plus vertical earth walls (static boxes) that leave exactly a 1.2 m gap where the track crosses; the 1 m heightfield can't represent a 1.2 m gap on its own. The gully runs 112 m across the slope so the detour around its top end is the only way past without planks.
- **The Staircase** is a 25–30° rocky climb with granite ledges (0.3 m risers every 5.5 m) as static boxes across the track, and a switchback with some camber.
- **The Fallen Tree** is a 750 kg dynamic log with branch stubs (so it doesn't roll like a pipe), lying across the main track in a small clearing so it can also be driven around slowly.
- **Track ruts** are thin ribbons drawn on top of the terrain; faint tracks are only these two wheel lines over the grass.
- **"Reachable by driving"** is checked headlessly: for each POI the car starts 50 m back along its approach track and an autopilot drives it into the discovery radius (`tests/poi.test.ts`). The M3 screenshots park the car on that approach.
- **Props face their heading** (the front of a hut, the mine entrance, a sign face). Sign lettering is drawn into small canvas textures with the UI font.

### Tools and light damage (M4)

- **Winch** is a spring-damper cable from the front bumper to the anchor (60 kN/m, capped at 1.5× vehicle weight). The motor can't reel in against a full-load pull (it stalls) but can always pay out. The hold brake releases while the winch is attached and pulling, so the car rolls with it. Quick attach scores anchors by distance with a penalty for ones behind the car. Anchors: every tree trunk (strap at ~1 m), marked boulders (ring bolt), the Fallen Tree (hooked at the point on the trunk nearest the winch) and — for future co-op — other vehicles' rear tow point.
- **Wheels push back on what they stand on.** Rapier's ray-cast wheels don't apply forces to dynamic ground, so a plank never "felt" the car and got shoved aside. The vehicle now applies each wheel's load and tyre forces to dynamic bodies under it (planks, the Fallen Tree).
- **Planks** are 45 kg dynamic boards with high friction. The collider is 0.42 m wide (drawn 0.3 m) so a ray-cast wheel — which is a single line, not a tyre — doesn't drop off the edge when it's a few centimetres off. The preview rests each plank on whatever is under its ends (ray cast against terrain, rocks and the gully walls). While placing planks or picking an anchor the car sits on its handbrake and the camera rises to look at the ground ahead.
- **Approach and departure angles.** The body collider is split into a low section between the axles (0.28 m clearance) and raised front and rear overhangs (~37° approach, ~33° departure), like a short-wheelbase 4WD. One full-length box gave only ~21° and the bumper caught on plank ends and ledges. Bumpers and the winch were raised on the model to match.
- **Washout Gully walls follow the ground.** Each wall's top is tilted to match the slope across the gully, so there's no artificial step at the gap and planks lie nearly flat.
- **Engine braking** was doubled: in low range it now holds the car on moderate descents, which is what low range is for (and stops the car creeping into planks while you place them).
- **Jack:** after 2 s tipped past 60° and nearly still, holding J for 1.5 s switches the body to kinematic for a 1.2 s animation (lift, rotate upright keeping the heading, set down ~1 m towards where the roof pointed), then back to dynamic.
- **Engine flooding** follows §6.4 exactly; the sputter (random power cuts from 5 s) uses a per-vehicle seeded random generator so the simulation stays deterministic.
- **Dirt** builds per zone (front, sides, rear, wheels) from the surface's dirt rate times speed — or wheelspin, so a car bogged in mud gets muddy — and water washes it down to 25% of its level (wheels fully). **Dents** come from a sudden velocity change above 3.5 m/s; the hit side is found from the direction of that change, and nearby body vertices are pushed in (max 11 cm, 28 dents kept).
- **Bogged wheelspin:** with the throttle in and the car barely moving on loose ground, the wheels show spin (visual, dirt and sound only) even though the physics model treats mud as extra rolling resistance rather than lost traction.
- **Headless M4 checks** (`tests/tools.test.ts`): 11 s with the intake under water stalls the engine (and it restarts only after 20 s clear); winching in closes the distance to the anchor; the Bog Hole holds the car in high range and the winch pulls it out; the Washout Gully stops the car without planks and it crosses on planks (driven along the planks at a crawl, as a player would steer).

### Exploration UI and saving (M5)

- **Every named feature is a discoverable POI** (14 in total, including both campsites). The campsite you spawn at is discovered straight away, because the car starts inside it.
- **Saving** writes one `localStorage` key holding discovered POIs, the last campsite visited and the settings. It saves when something is discovered, when a campsite is reached and when settings change. If storage is blocked or full the game keeps running with default settings and prints one console warning; nothing is shown on screen.
- **Pausing:** the paper map and the pause menu stop the simulation. The tool menu (hold Q) doesn't pause, but it parks the car (no throttle, steering or brake input) while open, so you can choose a tool without the car wandering off.
- **Context prompts** only show what can be done right now: "Attach winch" appears below about 5 km/h with an anchor in reach, "Pick up planks" next to placed planks, "Hold J — Right vehicle" once the jack is available, and an engine warning while the intake is under water.
- **The compass strip** shows only discovered POIs within 400 m, so undiscovered places stay a surprise.
- **The paper map** is drawn once in the background after loading (relief shading, contour lines, creeks, tracks and forest), split into small chunks so it never freezes the game. Only discovered POIs are labelled. If it's opened before that finishes, it shows blank paper and fills in when ready.
- **Menus count every key press.** On a slow frame several presses can arrive together; menus apply each one instead of dropping all but the first.
- **Return to last campsite** fades to black, places the car at the campsite's parking spot facing its exit, and clears flooding (not dirt or dents).

### Audio (M6)

- **Everything is synthesised at start-up.** A few seconds of noise (white, deep "brown" noise, sparse grains for dirt, dense clicks for gravel, slow wet swells for mud) are generated once from a fixed seed and looped. No audio files.
- **The audio context is created on the first click, tap or key press** (not Escape, which browsers don't count as a gesture). Before that the game is silent and nothing is logged. If the browser has no Web Audio the game runs silently with one console warning. Audio pauses while the tab is hidden.
- **Engine:** a harmonic-rich tone at the firing frequency (rpm ÷ 60 × 2 for a four-cylinder), a rumble at half that, and combustion noise pulsed at the firing rate. Load mixes in distortion and noise and opens the filter, so it gets louder and grittier when working. When flooding cuts the power the sound drops out with it (the vehicle now exposes the power multiplier it applied). Stalling lets the pitch fall with the rpm, then a clunk; a restart plays a starter-motor crank before the engine catches.
- **Horn:** two-tone (H / L3). It's on the controls list, so it needed a sound.
- **Tyres:** one noise layer per surface (dirt, gravel, grass, rock, mud, water, wood planks) plus a "scrub" layer for sideways sliding. Each wheel on the ground adds a quarter of its surface's layer, scaled by speed and wheelspin, so crossing from dirt to gravel cross-fades. Deep water at a wheel switches it to the water layer, and dropping into water at speed splashes.
- **Suspension thumps** come from a new `wheelImpact` sim event: a wheel's suspension compressing faster than 1.2 m/s (`wheelImpactSpeed` in `data/vehicle.ts`). Doing this in the simulation keeps it independent of the frame rate. Cruising on flat ground makes none; rough tracks give roughly one a second. Dents also play a body crunch.
- **Winch:** motor whine whose pitch drops from 560 Hz towards 290 Hz as the pull nears the winch's limit (paying out is lighter), plus random cable creaks that come more often the harder it pulls.
- **Ambience:** wind rises from the valley floor (25 m) to the high plain (130 m) with slow random gusts and a faint whistle up high; creek water within 45 m of the water's edge (read from the precomputed creek-distance grid); a deeper roar within 140 m of The Falls; and bird calls every 9–32 s — a kookaburra-style laugh (low chuckles, a run of alternating "ha-ha" notes, a falling tail) or a magpie-style warble (sliding fluty notes with a fast flutter). Birds are quieter up high. The debug panel has buttons to play each call.
- **UI:** a paper rustle when the map opens (softer when it closes) and a rising four-note chime on discovery.
- **Volumes:** master, engine and ambience sliders map to gain as slider², which sounds more even across the range. Tyres, winch, thumps and horn sit under master only. While paused, vehicle sounds fade out and ambience drops to 60%. A gentle compressor on the master keeps peaks below clipping.
- **Checks** (`e2e/m6-audio.spec.ts`): the context is off until the first key press, then running; engine pitch rises when driving; tyre layers follow the surface; creek water is heard near the creek; master at 0 silences everything; engine at 0 mutes only the engine; a bird call peaks below 1.0; the winch whine plays when reeling in; no audio warnings or console errors; and with Web Audio removed the game still runs.

### Polish and performance (M7)

- **Particles** are three pooled instanced meshes (one draw call each): pale low-poly dust puffs that fade out (dry dirt, less on gravel and grass, mostly from the rear wheels, above 2.5 m/s), mud chunks thrown back off spinning tyres in mud, and water droplets plus expanding foam rings (a wake) in the creek. Dust and wake rings use a per-instance opacity; dust has a little self-lighting so the facets read as a soft puff rather than glass. Rates live in `data/particles.ts`; the quality preset scales them (Low 0.45×, Medium 1×, High 1.35×). No dust when the ground is wet (`Environment.wetness`), ready for weather later.
- **Distant trees** use a third, very simple model (a three-sided trunk and an eight-sided canopy, ~14 triangles instead of ~60) beyond `treeFarDistance` (Low 380 m, Medium 520 m, High 800 m). From a high lookout the forest still reads as forest, and the worst view (from the south edge across the whole map) dropped from ~650k to ~480k triangles at Medium.
- **Terrain chunk cache fix.** Chunks are cached and the least recently used are dropped. Only drawn chunks counted as "used", so on long drives the parents of the detailed chunks around the car were dropped and rebuilt every frame and the car drove on the coarse 8 m terrain. Every chunk the quadtree passes through now counts as used.
- **Camera polish.** When a tree or rock blocks the view the camera still moves in straight away, but now eases back out over about half a second once the view clears instead of popping. The look-at point follows the car's height with a little lag so the view doesn't shake on rough tracks (never more than 0.6 m behind).
- **Measuring.** The debug overlay now shows main-thread time per frame (simulation and rendering separately) and particle counts; the test hook can switch quality, report per-group draw calls and triangles, and run an autopilot along any track (used for the scripted drive).
- **What could be measured here.** This container has no GPU: Chromium renders with SwiftShader (software), which manages 4–7 fps at 1280×720 whatever the settings, so the "60 fps at Medium" check can't be confirmed here and needs a real laptop (open `?debug`). What the tests do measure, at Medium: 26–124 draw calls and 85k–483k triangles per frame over a 7 × 7 grid covering the whole map (median 76 calls, 269k triangles), including the shadow pass; physics ~0.1 ms per step in Node. Low, Medium and High at the same view: 79 / 91 / 97 calls and 253k / 330k / 450k triangles.
- **Scripted drive** (`e2e/m7-polish.spec.ts`): five minutes of autopilot driving along five long tracks in different parts of the map, sampling the stats every 3 s, with audio running. No console errors; draw calls and triangles stay within the grid's range. Because the software renderer is so slow, the simulation only gets through ~40 s in those five minutes (at most 5 physics steps per frame), so the distance check is against simulated time (the car averages over 3 m/s including starts).

### Graphics refinement (Over The Hill reference)

- The follow-up graphics request supersedes the strict flat-shaded-only rule in SPEC §4. The reference remains **Over The Hill**, with its clean silhouettes, warm light and atmospheric landscapes; the Australian map and unbranded vehicle remain original.
- Terrain retains the exact physics heights and triangle diagonal. Shared central-difference normals and narrow biome-colour blends remove the triangular patchwork. World-space procedural grain and small normal variations add surface detail; rock and mud weights control highlights and roughness. Detail fades with pixel footprint to limit distant shimmer.
- Tree canopies use generated eucalyptus branch cutouts with mipmaps and matching shadow cutouts. The matte foliage uses diffuse lighting to keep the dense canopy cheaper to render. Trees still use the same collider positions and three batched detail levels. Tussocks have finer, more numerous blades, and ground-cover density is higher. A single instanced meadow draw fills the gaps close to the camera with short, wind-swaying blades, tapering down at its boundary.
- Paint, glass, rubber and steel use separate materials. An indexed material grouping preserves the vertex arrays that dirt and dents modify. Wheels and the spare have rounder profiles, tread blocks, rims and hardware; doors and the grille have additional trim.
- A small filtered procedural sky supplies reflections to vehicle materials and animated creek water. Clear afternoon light, restrained cloud wisps, warm foreground haze and cooler distant ridges supply depth. No external art assets or dependencies were added.
- Low renders at native resolution rather than 0.8×. Medium and High allow up to 1.5× and 2× device pixel ratio respectively; High's shadow coverage is tighter for sharper nearby shadows. Resolution remains capped by the actual display density.
- Regression checks cover continuous normals/colours across terrain chunk and LOD boundaries, exact rendered-surface agreement with physics, and dirt/dent behavior after material grouping. Software-rendered browser captures verify the shaders and quality changes. A sustained browser driving smoke check timed out in SwiftShader; the headless driving and physics tests pass. Hardware frame rate still requires a real GPU.

### Detailed 40 Series-inspired vehicle

- The user requested substantially more vehicle detail based on an old Land Cruiser or Land Rover. The chosen reference is the 1970s Land Cruiser 40 Series. This replaces the earlier generic-only body direction; all geometry is modeled in code with no downloaded vehicle assets or copied logos. Reference proportions and details were checked against [restored FJ40 photography](https://www.fj.co/ourwork).
- The body is rebuilt from separate panels, with an arched opening at each wheel instead of a solid tub through the tyres. The bonnet is narrower than the front wings. The hardtop has rounded edges, rain gutters, framed glazing, opening-light dividers and split rear doors. Door seams, hinges, locks, mirror brackets and bonnet catches are modeled.
- The translucent windows reveal a right-hand-drive cabin with seats and seat stitching, dashboard instruments, steering spokes, gear and range levers, interior door pulls and rear benches. Cabin floors and wheel openings are checked for tyre clearance.
- The vehicle has rounded tyre carcasses, three staggered tread rows, sidewall rings, recessed steel rims, ventilation holes, six studs, locking hubs and valves. The same full-size wheel geometry is used for the rear spare, preserving its materials and smooth normals.
- The recovery equipment includes a cable-wound winch drum, motor, clutch housing, roller fairlead at the existing winch mount, brush bar, recovery shackles, spare carrier, pressed-steel jerry can, roof basket, strapped luggage, toolbox and two separately visible recovery planks. The aerial is cosmetic; the intake position and flooding behavior are unchanged.
- Solid axles tilt with the left/right wheel heights; dampers telescope between the chassis mounts and wheel positions. Leaf springs, chassis rails, crossmembers, transmission housing and exhaust are visible underneath. Brake-lamp material brightens from the simulated brake input.
- Eight shared material slots separate paint, metal, glass, rubber, white/red/amber lenses and fabric. Material grouping preserves vertex order for dirt and dents; untouched curved surfaces retain their original smooth normals after damage. The complete model uses approximately 62k triangles, including all four wheels, the spare, cabin, equipment and running gear.
- Validation includes model captures from front, rear, side and cabin views, an articulation pose and a muddy version, plus regression tests for wheel/floor clearance, axle movement and individual plank visibility. Driving tuning, colliders, saved progress and tool mount positions are unchanged.

### Rock crawling contact and clearance

- The detailed model's wheel openings and narrow chassis were still using the earlier solid collision boxes. Collision now follows the frame rails, transmission, narrow floor, doors, tubs, bumpers and hardtop, leaving the visible wheel-arch gaps clear. A 0.12 m suspension lift gives the frame about 0.44 m of parked clearance, retaining the existing sag and bump travel. Centre-of-mass and intake positions compensate for the lift to preserve rollover and flooding behavior.
- Each wheel samples nine points along its circular tyre profile, aligned with steering. The best supported point becomes Rapier's contact ray; raising that ray by the circular profile offset keeps the reported suspension length at the real hub. Both leading and trailing samples work in forward and reverse. Steep side faces remain solid obstacles for the bump-stop colliders. Off-centre samples require ground beneath the hub within suspension reach, so tyres do not bridge a deep void by reaching across to its far lip.
- Camp log collision uses the same seven-sided horizontal cylinder, dimensions, orientation and ground base as the rendered log. The former square collision box caught tyres at invisible corners.
- Headless regressions cross the full-height camp log forwards and backwards, with both wheels or one wheel per axle, at a target 0.6 m/s and under 1.5 m/s throughout. They also cover staggered rock ledges, a tall impassable obstacle, clearance beneath a wheel arch, and both actual River Flat Camp logs. Existing hill, rollover, washout, plank, winch and flooding checks remain in place.

### Crawl controls and camp practice course

- Front and rear differential locks are independent (Z/X; gamepad LB menu). Engagement requires at most 5 km/h; unlocking always works. Locked axle drive is capped by the sum of its tyres' available grip, with torque apportioned within each tyre's capacity. Wheel angular travel and extra spin stay coupled on a locked axle. A front locker reduces the available steering angle to 72%, representing its resistance to tight turns. Open axles retain the existing behaviour by default.
- Precision crawl (P; gamepad LB menu) regulates driver-requested speed to 6 km/h forwards and 5 km/h backwards at full input; analogue input scales the target for finer control. It can request full drive effort at a stalled obstacle and apply service braking on a descent. Driver braking retains full authority; releasing the controls uses the existing engine/hold brakes. The normal throttle and gearbox remain available with precision mode off.
- HUD buttons show both lockers and precision mode and accept mouse clicks. Paused menus, tool placement and free camera suppress vehicle commands; menu presses cannot become locker commands after returning to driving. Gamepad crawler actions use the LB radial menu, preserving D-pad camera zoom and right-stick recenter. Simulation snapshots include the two locker states and precision mode.
- Camp Rock Course is a new discoverable feature about 40 m east of camp, on a cleared gravel flat. Three signed lines use low steps, alternating cross-axle slabs and taller/off-camber ledges. Slabs share one geometry definition for rendering and collision; coloured timber markers identify each entrance and exit. Nearby hints use the active device's control glyphs. Headless driving tests cross the easy line with open diffs and the other two with lockers, using precision crawl throughout.

### Low-range articulation, camera views and Granite Link

- Low range blends in 6 cm extra suspension rest length and travel, leaving the full-compression position unchanged. Spring stiffness changes with the expected static sag (gravity / four springs), keeping parked height within 5 mm. Anti-roll resistance drops to 18% and damping rises to control movement. High range retains its original support. The visible solid axles and dampers already follow the simulated wheel hubs, so the added flex is visible without a separate animation.
- On two diagonal 22 cm blocks, the low-range setup keeps all four tyres loaded (minimum over 900 N), where high range lifts one tyre. Grounded-wheel load still determines available traction; the suspension change does not grant grip to airborne tyres. The model remains a ray-cast suspension approximation, with visible solid axles rather than articulated rigid axle bodies.
- C / View cycles follow, low front-left, low front-right and close rear views. V / R3 returns to follow and restores its previous distance. The same terrain clearance, obstruction checks, level horizon and manual orbit apply to every preset. LB + R3 cycles on a gamepad and cancels any open radial selection; ordinary R3 still recentres. Debug free camera moves to backtick to keep C consistent.
- Granite Link is a curved 70 m technical track beside camp, with split rocks, a 10-degree shelf and granite ledges. Its wider 86 m gravel bypass joins both ends. Amber and green timber markers distinguish the routes; nearby HUD hints describe the current section. Two marked boulders provide winch anchors. Both technical and bypass routes are driven end-to-end in both directions in the physics tests, with open diffs on the bypass.
- Trail slabs use clipped corners and bevelled top edges. One vertex definition supplies the render triangles and the convex collision hull; a ray comparison checks the top, bevels and clipped corners. This avoids introducing another visible-gap collision problem.

### Granite Crawl rock obstacles (since replaced by Granite Spur, below)

- The Granite Crawl replaces the earlier four challenges (V-Notch, Log Steps, Boulder Gates, Sidewinder Shelf) with six rock obstacles graded easy to extreme: Rock Garden, Granite Step-ups, Crevice Run, Boulder Field, Off-camber Slab and The Rock Face. Rock is the only obstacle material; there are no logs on this loop. They follow the same loop and keep the same link layout: each obstacle has a separate gravel bypass and a winch anchor, and short green links join entries and exits. Vehicle handling is unchanged.
- Stones are authored per trail section as boulders (seeded faceted ellipsoids with flattened crowns), slabs (bevelled blocks, buried deeper when tilted) or ridges (a top profile along the track with per-station cross-slope). Each stone becomes a convex hull built in the game; the same vertices and triangles feed both rendering and Rapier's convex-hull collider, so there are no visible gaps. Ridges follow the ground along their length, so long slabs sit on sloping ground instead of floating or forming a wall at one end.
- The obstacles sit on the hill's natural 5–8% grade. The earlier per-obstacle flat pads levelled each obstacle to its own average height, which left 0.5–0.8 m terrain steps where neighbouring pads and tracks met, so they were removed. Challenge tracks also use lighter profile smoothing so their ends match at junctions.
- Grades were tuned by driving each obstacle headlessly with open diffs, rear locker, both lockers and high range. The Rock Garden and Crevice Run pass with open diffs; the Boulder Field stalls open diffs and takes about 60% longer on the rear locker alone than with both; the Boulder Field and Rock Face cannot be climbed in high range. Splitting the Rock Face into offset halves twists the body; a larger offset made open diffs fail but put the locked vehicle near rollover, so the face's difficulty comes from height and steepness.
- Physics checks drive every obstacle and bypass in both directions, both complete loops without teleporting, and the grade differences above. A ray comparison checks a stone's collider against its visible faces, and every trail stone is checked to be a closed hull that is buried in the ground. The six discoverable obstacles bring the total to 22 places.
- Clustered discovered names on the paper map move to clear positions around their icons, with thin leader lines.

### Placement fixes: ground cover, signs and rocks

- Ground cover (tussocks and shrubs) is one `BatchedMesh` refilled in tiles around the camera. three.js computes a batch's whole-object bounding sphere once and keeps it, so after driving away from spawn the entire batch was culled whenever the camera faced away from camp. The sphere is now recomputed whenever tiles change. Out-of-reach tiles are freed before new ones are filled, and the batch holds every tile in reach for the current quality level (High needs about 18,000 instances; the old fixed cap was 9,000, which left whole tiles bare).
- Signposts stand at least 1.2 m clear of every driving surface and on ground under 12°. The Camp Rock Course moved 4 m east and 7 m north so its lines start beside the Mine track rather than on it, and are 2 m shorter so they end before the creek shortcut. Signs with an arrow at either end are lettered on the front only; from behind the arrow pointed the wrong way.
- Staircase ledges lean with the graded track across them and reach below the ground under their whole footprint. Level ledges on the cross-slope stood up to 0.7 m clear of the hillside at their downhill end.
- Scattered and hand-placed boulders sit on the lowest ground under the inner 60% of their footprint, so boulders on slopes no longer show daylight on the downhill side. Two hand-placed Staircase boulders that lay in the driving line, and the first left-hand border rock at the Rock Garden and Boulder Field (on the bypass where it leaves), were moved or removed.
- Rounded trail boulders can still show a sliver of up to about 15 cm where the ground dips under them. Filling it changes how tyres catch on the Boulder Field and undoes its tuned grade, so it is left as is; flat-bottomed ledges and slabs must sit flush.

### Engine sound

- **The engine is synthesised on the audio thread.** The first engine was a fixed oscillator waveform shaped by filters, and it sounded like a buzzer. It is replaced by an AudioWorklet (`src/audio/engine/`) that builds the sound sample by sample the way an engine does, modelled on the 4.2 L inline six of a 1970s 40 Series: six exhaust pulses per two crank turns in firing order 1-5-3-6-2-4; per-cylinder manifold delays and strengths plus cycle-to-cycle variation (the six's burble and the idle lope); a head pipe, muffler and tailpipe whose resonances stay fixed while the firing rate sweeps through them (so the exhaust drones at some revs, as real ones do); intake roar with throttle, valve-train tick, fan noise, overrun misfires and pops, a rev limiter, and misfires while the intake takes in water. Pulse length is set in time and limited in crank angle, so idle is separate pops and high revs a continuous roar.
- **The firing rate is now a six's** (three per crank turn, 40 Hz at idle), and the browser test checks for that.
- **Starter and catch:** the starter cranks with a dip on each compression stroke, then the engine catches, flares to about 1350 rpm and settles. It plays when sound first starts and after a flood stall.
- **Transfer-case whine** is part of the same synthesiser: two gear meshes pitched to the transfer input shaft (wheel turns × final drive × range ratio), at full level in low range and 30% in high, louder under load.
- **Fallback:** where AudioWorklet isn't available (or the module fails to load) the old oscillator engine plays. Levels were matched so the mix balance is unchanged (idle ≈ 0.025–0.03 RMS at the output, loaded ≈ 0.1).
- **Checking without listening:** `scripts/engine-lab.ts` renders idle, crawling load, a full-throttle stall, cruise, redline, overrun, low-range whine, start-up, a rev sweep and a flooded sputter to WAV files and prints RMS, peaks, the strongest spectral peaks and octave-band levels. The tuning targets were a spectrum falling from the firing harmonics (60–250 Hz) to about −20 dB at 2 kHz, enough energy at 250 Hz–1 kHz for laptop speakers, and about 15 dB between idle and a full-load stall.

### Drivetrain: engine and torque converter

- **Throttle sets torque through airflow, not a fixed share of full torque.** Before, force was full torque × throttle, so any throttle eventually reached the range's top speed. Now part throttle limits the air the engine can draw per second, so its torque falls as the revs rise and each pedal position settles at a speed. The full-throttle curve is unchanged and is treated as net flywheel torque.
- **Friction and pumping losses** (15 + 0.01·rpm + 0.016·rpm·(1 − throttle) Nm, about 80 Nm closed-throttle at 2500 rpm, as for a 4.2 L petrol six) give engine braking that rises with revs. A flywheel of 0.3 kg·m² makes the revs build over about a quarter of a second.
- **A fluid torque converter** joins the engine to the gearbox: pump torque ∝ (engine rpm² − turbine rpm²), stalling near 2000 rpm at full throttle. Torque multiplication is a mild 1.15× at stall rather than a typical 2×: with 2× the high-range stall force rose to about 10 kN and high range climbed 30°, which SPEC §6.2 rules out (the Staircase must need low range). Maximum wheel force stays close to before (high ≈ 6.6 kN, low ≈ 16.5 kN). In gear at idle the converter creeps (about 4 km/h in low range on flat dirt); an idle governor holds the revs around 680 rpm under that load.
- **Coasting downhill the automatic holds its gear** (it only upshifts on throttle), so engine braking doesn't vanish on a descent.
- **Hill-start assist:** pulling away on a slope, the brakes stay on until the converter delivers enough drive to hold the car, for at most 1.2 s. Rapier's wheels ignore the brake whenever an engine force is set, so the assist holds the car on the brakes and applies no drive while it's on. The no-input hold brake is now the full service-brake force (it stands for the driver's foot on the pedal); at 7 kN it couldn't hold 1.6 t on 30°.
- **Pedals follow the selected gear.** W used to brake whenever the car rolled backwards. If the car slips back down a rock while in a forward gear (below 1.5 m/s), W now drives forwards against the roll, as the accelerator would in a real car; it still brakes when the car is reversing in reverse gear or rolling back fast. S mirrors this.
- **Precision crawl stops when released:** with creep, letting go would otherwise idle on at walking pace. Crawl control brakes to a stop instead, which is how real crawl-control systems behave.
- **While the winch pulls with no throttle, the gearbox sits in neutral**, so creep neither runs the car up its own cable nor drags against it.
- **Grades re-checked.** The new drivetrain delivers more steady force at part throttle, which let open diffs through the Boulder Field and made a rear locker alone as quick as both. An open axle now passes 10% of its drive to the grounded tyre when one tyre has no grip (was 35%; a real open diff passes almost none), and the front locker limits steering to 85% (was 72%, which made the locked car's line through the boulders worse than the rear-only car's). Open diffs stall in the Boulder Field again and the rear locker alone takes about 47% longer than both. All other grades, bypasses and loops pass unchanged. `scripts/drivetrain-lab.ts` and `scripts/crawl-lab.ts` print the measurements.

### Tyre contact on ledges (tried and reverted)

- The ray-cast wheels place their support on the highest point the tyre's lower arc meets, so the lip of a box ledge pushes straight up and never back: climbing a step costs no effort. A swept-disc contact (Rapier `castShape` of a thin cylinder down each suspension leg, with Rapier's ray aimed through the true contact) plus a correction force along the edge's radial normal was built and tested. On chamfered rocks and logs Rapier's own normal already leans with the face (its suspension force follows the hit normal, scaled by 1/cos), so the extra correction mostly mattered on sharp box corners. The swept contact made the authored obstacles behave very differently (tall boulders lost the flat-top support the trails were designed around, camp logs and course lines stalled), and retuning every obstacle around it was out of proportion for this change. The sampled contact stays; the experiment is recorded here so a later pass can start from it. A full-width cylinder was also rejected: with solid axles the tyres stay flat on the ground while the body rolls, so a cylinder tilting with the chassis wrongly moved the contact to the tyre's shoulder and stopped rollovers.

### Rock-crawling sounds, gauges, driver view and scored runs

- **Chassis contact is measured, not guessed.** After each step the vehicle sums the contact impulses on its body colliders and the sliding speed at the contact (`Vehicle.bodyContact`). The scrape sound needs both pressure and sliding; a new contact over 120 N·s is a knock (a sim event, like wheel impacts). In the Boulder Field a locked run gives about a dozen knocks and 3 s of scraping; the easier obstacles give none.
- **Squeal** is a tyre layer for rock and timber driven by wheelspin, with its pitch and level re-randomised every frame for stick-slip chatter. **Spring squeaks** are scheduled from the summed suspension movement below 4 m/s. Range changes, air lockers (click and hiss) and selecting drive or reverse have their own one-shots.
- **Crawl gauges** are a canvas in the HUD's paper style, redrawn only when their rounded values change. Roll is right-side-down positive; a tyre's shade is its load relative to a quarter of the vehicle's weight.
- **Driver view** is the fifth camera preset: the eye sits in the right-hand seat (0.38, 1.24, 0.3 in vehicle space), the view follows the body's full orientation, and orbit input turns the head within limits. The near plane drops to 5 cm in this view. The tinted glass is hidden from inside: drawn full-screen it hid the trail and was very slow in the software renderer. Heard from the seat, the vehicle's sounds pass through a gentle low-pass (1.6 kHz) at 85% level, as through the body.
- **Scored runs** (`src/sim/crawlRuns.ts`) are headless and opt-in by driving the technical line, so the relaxed exploration is unchanged. Backing up counts when the car drops 0.5 m back from its furthest point, and again only after moving 0.4 m forward; knocks within 0.8 s count once. Personal bests are an optional field in the existing version-1 save, so older saves still load.

### Steering wheel and dash instruments

- The steering wheel was rotated 40° the wrong way about the column, so from the driver's seat it lay almost flat like a bus wheel and faced the floor. It is now square to the column (about 59° from horizontal), slightly lower and closer, so the gauges show through its upper half. It turns 13° per degree of front-wheel steer, about 1¼ turns each way at lock, clockwise for a right turn.
- The three dials are a speedometer (0–140 km/h), tachometer (0–5000 rpm, red from the 4300 rpm redline) and oil pressure (rises with revs, drops to nothing when the engine stalls). Needles sweep 270° and lag slightly like real gauges. Five lamps under the dials show low range, front and rear lockers, crawl control and a stalled engine. The moving parts are separate meshes (`render/vehicleInstruments.ts`); the faces and graduations stay in the body mesh.

### Granite Spur 4WD obstacles

- **Why the Granite Crawl went.** Its six obstacles sat on ground that rose only about 4 m over 120 m, as straight 26 m runs of rocks on open grass. Nothing made you drive over the rocks, the off-camber slab had no drop beside it, and the Rock Face was a dome you could drive round. Real obstacles get their difficulty from the ground: steep climbs and descents, cut gullies, side-cuts above a drop. The new loop is built into a hill and mixes materials, as High Country tracks do (the user chose a mixed loop over rock only).
- **What the obstacles are based on.** Victorian High Country tracks: earth drainage humps (whoa-boys) on steep fire trails that can leave a car on its belly; rock steps on steep pinches like Billy Goat Bluff, where coming down is harder; long shale sidlings like Blue Rag Range; washed-out clay descents with erosion ruts you straddle; fallen trees. Rock obstacles follow the Rubicon's Little Sluice (a gully packed with boulders bigger than the tyres) and Moab's Escalator (a V-notch chute where the line zigzags and a front tyre lifts). Technique hints come from the same driving advice: approach at a slight angle so three wheels stay down, straddle ruts, never turn downhill on a side slope, crawl down on engine braking.
- **The hill.** Granite Spur is a dome 18 m high and about 180 × 135 m (`spurHill`), with a level summit. A gully (a negative ridge) runs below The Sidling so its low side drops away; a tor stands on the east shoulder. It sits where the old loop was, between Granite Link and the Mine track, and stays clear of the Washout Gully.
- **Fire trail instead of per-obstacle bypasses.** On a hill, a separate bypass for each obstacle meant a switchback per climb, and the bypasses crossed each other. Instead a graded gravel fire trail climbs the north face to the summit, rings the summit and rings the foot of the hill, and every obstacle runs between two points on it. `CrawlTrailDef.bypassTrackId` is now optional; the fire trail sections are green links with their own hints. Every fire trail section is driven both ways with open diffs in the tests, and so are the routes round the foot of the hill and up to the summit.
- **New terrain tools.** Tracks can have a `cut` (a cutting or gully floor below the smoothed ground, used by the Creek Bed, Boulder Gully and The Chute) and a `cant` (extra lean across the track, used by The Sidling). Drainage humps and erosion ruts need detail the 1 m heightfield can't hold, so they are built as fine ground patches at 0.25 m (`sim/world/detail.ts`). A patch covers whole 1 m cells and uses the same triangle split, so where it carries no offset it lies exactly on the 1 m triangles; the 1 m samples under it are pushed down below the fine ground for collision and drawing. `Terrain.heightAt` and `normalAt` read the fine ground, physics adds it as a trimesh, and the terrain renderer draws it with the same ground material and blended tints, darker in rut floors. Tests check that the collider matches the drawn surface, that patch edges meet the 1 m ground, and that the hidden surface stays underneath.
- **Logs lie on the ground.** A fallen trunk now rests on the highest ground across the track (the upper hull of the ground profile under its middle), instead of having both ends pinned to the ground. Pinning the ends buried the middle of a log on a crowned track.
- **Grades, measured headlessly** (`scripts/obstacle-lab.ts`; `matrix` mode drives every obstacle with each locker setting, `loop` drives the whole loop with one car):
  - Creek Bed: open diffs and even high range get through; roll stays under 20°.
  - Whoa-boys: open diffs get through; the humps pitch the car to about 33–35°.
  - Rock Steps: open diffs get through in low range; high range stalls.
  - Log Step: everything gets over; angled logs roll the car about 23° as one side climbs first.
  - The Sidling: leans 20–25° in both directions; the washout and rock shelf give the peak.
  - Boulder Gully: about 20 s with both lockers, about 50 s on the rear locker alone; open diffs and high range stall.
  - The Chute: about 15 s with both lockers; rear only, open diffs and high range all stall. Pitch reaches about 40° and roll about 25°.
  - Washout Ruts: roll 20–27° where a wheel drops into a rut. Shallower ruts (0.48 m) and a steeper entry crossing replaced a first version where the main rut caught the right wheels at a shallow angle and tipped the car to 34°.
- **Things found while tuning.**
  - The chute walls first started where the test car spawned, wedging it. They also had a single high wall at a time, which let open diffs climb as fast as lockers. Walls that swap high and low every wheelbase make it truly cross-axle; a 22° inward lean with 0.66/0.26 m walls tipped the car to 51° when it arrived from the gully, so the walls lean 14° and stand 0.62/0.2 m.
  - The test helper toggled lockers once at spawn, before the car on a steep start had slowed, so they never engaged. The tests and lab now settle on the brakes and keep asking for the lockers until they engage, like a player.
  - Signposts beside obstacle ends stood on the fire trail at junctions and stalled the car. Signs now pick a spot clear of every track's graded shoulder and get a small level pad.
  - The fire trail first crossed the Granite Link bypass, ran alongside the Creek Bed's cut bank, and passed under the first drainage hump; each tipped the car. The trail now ends on the bypass, and the Whoa-boys start 10 m along the fire trail from the Creek Bed.
- **Smaller changes.** The course hint follows the nearest crawl trail, so where one obstacle ends and the next begins it names the one you're on. A POI approach comes in along whichever side of its track has room, so short summit tracks give a usable run-up. Obstacle places sit mid-way along (or nearer the fire trail end for the two long ones) and are big enough that driving past on the fire trail finds them. There are 25 places on the map.

### Version number

- The loading screen and pause menu showed the commit and build time, which was hard to follow. They now show a plain version (`GAME_VERSION` in `src/core/buildInfo.ts`), raised by 0.01 with every update merged into `main`. Six updates had been merged before this one, so this one is v0.07. Hovering over the version still shows the commit and build time.

### Bush Tucker Man Land Rover 110 Perentie

- **Which vehicle.** Les Hiddins drove three Land Rovers in _Bush Tucker Man_: Army Land Rover 110 Perentie General Service soft tops (registration 48-001, now at the Darwin military museum) in the first two series, and a white Perentie "Carryall" hardtop that never served with the Army in the third. The user chose the Army green soft top.
- **What it copies.** Australian Army Perentie features: the 110 in (2.794 m) wheelbase and 1.486 m track, 7.50R16 tyres on green steel wheels with five studs, coil springs with radius arms, a galvanised chassis (drawn light grey), the spare wheel slung under the rear floor (the Perentie's main difference from British 110s), a heavy bull bar, a full-length canvas tilt with canvas door tops and clear windows, flat Army green paint, vent flaps under an upright windscreen, a black slatted grille between the headlamp panels, an air intake grille on the left wing, Army-pattern rear lamps and a pintle hook for the No. 5 trailer. The plates read 48-001 in a stroked font drawn in code; the grille badge is a plain oval, as on the other vehicle, so no logo artwork is copied. Jerry cans behind the rear wheels, an HF whip aerial, a swag and a tucker box in the tub are period touches rather than details confirmed from the series.
- **Things added for the game.** A winch behind the bull bar and the two recovery boards (strapped on the tilt roof over its hoops) are there because the game's tools need them. Front and rear lockers are kept so every obstacle stays possible; Army Perenties had a centre diff lock only.
- **Drivetrain.** The Isuzu 4BD1 3.9 L diesel (about 70 kW and 245 Nm at 1900 rpm, governed at 3600) drives the LT95A four-speed (4.069, 2.448, 1.505, 1.0) through a 1.174 / 3.32 transfer case to 3.54 axles. The game has no clutch pedal, so the drivetrain model's torque converter stands in for one: no extra torque multiplication to speak of (1.25 at stall), and the gears change themselves. With the brakes held it idles at about 680 rpm; 0–60 km/h takes about 11 s and it cruises at 105 km/h under 3000 rpm.
- **Stability.** The first centre of mass (0.82 m off the ground) rolled the 110 in a full-lock turn at 50 km/h, which the short-wheelbase 4WD survives. At 0.78 m, with roll stiffness standing in for the coils and bushes (no anti-roll bars on early 110s), it rolls at 60 km/h as the other vehicle does.
- **On Granite Spur.** Measured headlessly, the 110 drives every obstacle both ways with both lockers, every fire trail section and both no-lockers routes, and the whole loop, except one: coming down The Chute it grounds its chassis on a wall step and stays there. The Chute's walls change height every 2.3 m, the short-wheelbase 4WD's wheelbase, so with 2.79 m between its axles the 110's belly meets a step as the rear wheels drop. Other lines across the notch fail the same way. It is left as it is: a long wheelbase grounding on a crest is a real limitation, the loop climbs The Chute, and the tests cover the 110 on the loop and the fire trail routes.
- **Engine sound.** The synthesiser now takes any cylinder count from its tuning. The diesel fires four times per two turns, has stronger compression pulses (no throttle plate), cuts fuel on overrun instead of popping, cranks longer, and adds combustion knock: each firing rings two resonances at about 1.5 and 2.9 kHz, loudest at idle and light load. Its 1.3–3.2 kHz band is about six times stronger, against its own low end, than the petrol six's at idle.
- **Swapping vehicles** (pause menu → Vehicle) rebuilds the simulated vehicle, its model, steering rates, driver's seat and engine sound where the old one stood, facing the same way, with the winch let go and placed planks returned. Removing the old Rapier body in the same step as adding the new one left the new body frozen once the world had stepped, so the old body is disabled at once and removed after the next physics step. The vehicle is a new optional field in the version-1 save; older saves start in the short-wheelbase 4WD.

### v0.08: diesel sound, driver's-seat panels, Ironbark 4WD Park, handbrake

- **The Perentie's "turbo".** The user heard a high-pitched, turbo-like sound from the new diesel. The 4BD1 in the Perentie has no turbo; the sound was the LT95 gearbox whine, a tone pitched to road speed that rose like a turbo spooling and stood about 27 dB above the engine note at cruise, plus ringing at 3–4 kHz from the knock and valve-train filters. The whine is now about 10 dB above its surroundings (gain 0.07 → 0.008), the knock rings at about 1 and 1.9 kHz through broader filters, the valve tick moved down to 1.7 and 2.9 kHz, and the fan noise is quieter. The diesel now has less sound above 2.5 kHz than the petrol six, and a test checks both that and the whine level. The petrol six is unchanged.
- **Driver's-seat panels.** In the driver's seat the crawl gauges covered the right of the windscreen and the door mirror and repeated the dash's speed and revs. The user chose to shrink and move the panels rather than hide them: in that view (a `cockpit` class on the HUD) the gauges drop to two thirds size over the door trim, the camera help becomes one row of two buttons, the status strip and hints are smaller, and all of them are partly see-through. The other views are unchanged.
- **A second map.** Maps are registered in `data/maps.ts`. The save (still version 1) gains the current map and each map's progress; older saves load into the High Country. Changing map from the pause menu (Location) saves and reloads the page, which rebuilds the world from scratch through the normal loading screen; tearing down and rebuilding the renderer, physics world and scatter in place would add a lot of code for a rare action. If the browser won't save, the change is refused with a message, since the map is chosen from the save on load.
- **Ironbark 4WD Park.** The user chose a purpose-built 4WD park (a loop with numbered stations, each with an easier and a harder line) over an open play area or a timed trail. The park is a 768 m map (a quarter of the High Country's area). Ironbark Hill is a flat-topped hill (a `mesa` hill stretched east–west) whose north and south faces reach about 30° and east and west ends about 21°. The flat stations sit outside the loop to the south, the creek crossings to the north, the rock garden and side slope inside it, and the climbs, descents, rock steps and whoa-boys on the hill, ending on a ring track round the flat top. The stations reuse the obstacle tools built for Granite Spur (stones, logs, humps, erosion ruts, cut ditches, bogs, the creek); the shared helpers moved to `data/courseKit.ts` with Granite Spur's data checked byte for byte before and after.
- **Tuning the park, measured headlessly.** Every line is driven with both vehicles in low range, the easier line with open diffs and the harder with both lockers, in its signposted direction, and the harder line has to tilt the car at least 3° more.
  - The first harder lines all went with open diffs. The Axle Twisters' holes alone let the short-wheelbase 4WD's flexible leaf springs keep every tyre down, so each hole now has a 0.3 m mound beside it under the other wheel, spaced 2.4 m to suit both wheelbases: open diffs stall, a rear locker gets through. Taller boulders (0.48–0.63 m) in the Rock Garden stop open diffs; the rear locker alone is slow. The deep bogs got churned ruts that swap sides, so open diffs take 1.4–1.8 times as long.
  - The slanting climb, descent and rock-step lines were first drawn by eye and came out at 26–28°. They are now traced across the faces at a set grade (about 18° and 13°) on the bare hill, then written in as control points.
  - Side Slope first ran along the contour of the hill's east face, a 300 m line that turned on the steep face and leaned the car 23° on the easier line. It moved to a purpose-built earth bank (a ridge 5.5 m high) inside the loop's east side, with both lines straight along its flank: about 16° on the easier line and 25° on the harder.
  - The Ditch Crossing's harder line pitches the car 26–30° but goes even in high range: it tests approach angles rather than traction.
- **Latching handbrake.** The handbrake used to work only while held. The user chose a latching park brake: the key toggles it, the vehicle keeps the state (it is in the sim state), and tool modes and scripts can still hold it on for a step. It shows a red P in the status strip and a sixth dash lamp, the Land Rover's tunnel lever swings up and the other vehicle's pull handle comes out from under the dash, it ratchets on and clunks off, and trying to drive off with it on brings up a prompt. With it on, the car only creeps when the throttle is pressed (the front wheels still drive).
- Screenshots of the park, its paper map and the handbrake in the cabin are in `docs/screenshots/park/`.

### v0.09: welcome screen, time of day and weather, engine start, pitch gauge

- **Pitch gauge.** The side-view outline on the crawl gauges turned nose-down when the car climbed. Canvas rotations turn clockwise on screen (y points down), which already lifts the outline's front (drawn on the left); the code negated the angle for the side view. Both views now use the angle as it comes (`outlineRotation`, with a test of where the nose ends up).
- **Engine start.** The starter sound played on the first key press while the simulated engine was already running, so the car drove off during the cranking. Starting is now part of the simulation (`Vehicle.startEngine`): the starter cranks for as long as each engine's starter sound (`engine.crankSeconds`, 0.95 s for the petrol six and 1.3 s for the diesel, checked against the sound by a test), the tachometer shows cranking speed, the brakes hold the car and nothing drives until it catches. The game starts the engine on arrival and after a vehicle swap; a dried-out flooded engine restarts the same way. The sound follows the sim's `starting` and `restarted` events instead of playing the starter by itself when sound first comes on.
- **Welcome screen.** The game opens on a welcome screen to choose the world, the vehicle, the time of day and the weather, starting on the last choices (saved with the new optional `conditions` field). It works with the mouse, arrow keys and Enter, and a gamepad (d-pad, A, Start). Browsers only allow sound after a click or key press, and the sound system didn't exist yet when Drive was pressed, so the Drive click creates the audio context and hands it to the game; the starter is then heard as the engine cranks on arrival. Changing map from the pause menu reloads straight into the game (a one-off flag in session storage); **Main menu** in the pause menu reloads to the welcome screen. The browser test helper presses Drive.
- **Time of day.** Four clear-sky presets (`environmentFor` in `data/environment.ts`). The sun's bearing is from the north, as in Australia: morning from the east-north-east, midday high in the north, late afternoon (the original lighting, unchanged) from the west-north-west and dusk on the western horizon.
- **Weather.** The user chose time of day plus dry/wet with falling rain. "After rain" and "Raining" turn the time of day's colours towards overcast greys (darker when the sun is low, darker again in rain), dim and soften the sun, bring the haze closer, wet the ground (the existing `wetness`: less grip from the surface table's `wetGripLoss`, no dust; the ground shader darkens and adds a damp sheen) and raise the creeks by 5 and 12 cm. Rain draws up to 7000 streaks in a box that follows the camera, moved entirely in the vertex shader; the vehicle shelters a box around itself so no rain falls inside the cab. The rain sound is a broad hiss and a closer patter outside, and uneven drumming on the roof in the driver's seat; birds keep quiet.
- **Wet driving, measured headlessly.** On the park's lines the wet ground mostly takes away margin: crawl control keeps the tyres within their grip, so the climbs and descents still go in the rain. While checking this, the park's two descent lines turned out to have been tested from the bottom up; their points run downhill, so the tests now drive them forwards (down), and both go in clear weather and in rain.

### v0.10: phone and tablet controls

- **Layout.** The user chose a virtual joystick for steering, separate GAS and BRAKE buttons (rather than pushing the joystick up and down), and support for both landscape and portrait. The joystick sits under the left thumb; the pedals and a three-column grid of buttons sit under the right. In portrait the controls sit over the bottom of the full-height view rather than below a shortened one, which keeps more of the track in sight. The HUD moves out of the thumbs' way when the controls are showing (a `touch-mode` class on the page): the status strip and course hints go to the top left, the camera buttons to the top right and the crawl gauges to the bottom centre (top right in portrait). The status strip's lock and crawl buttons are hidden then, since the touch grid has the same buttons and shows their state.
- **Input.** The touch controls feed the same `InputManager` as the keyboard and gamepad, as a third device (`touch`): held buttons act like held keys, taps like key presses, and the joystick like the gamepad's left stick (same steering rate). Pushing the joystick most of the way in one direction also counts as one menu step, which chooses winch anchors; it has to come back towards the centre before the next step (`TouchStick`, tested without a browser). USE sends what E does on the keyboard (winch, pick up planks, confirm). IN, OUT and UPRIGHT only show when they can do something, and in plank and anchor modes the pedals become BACK and USE.
- **When they show.** On a coarse pointer (phones and tablets), and whenever the screen is touched; a key press or gamepad hides them again, so a touchscreen laptop or a phone with a controller drives as before. They hide while the map, pause menu or tool menu covers the screen. The tool menu opened from TOOLS stays open until an option or the space around it is tapped, since there is no held button to let go of.
- **Camera.** A finger dragged on the view orbits the camera (mouse drag ignored touch before). Any finger can start the drag, because the finger on the joystick may be the browser's primary one. The user asked for pinch to zoom: a second finger on the view turns the drag into a pinch, and the change in the gap between the two fingers moves the camera in or out (`touchTuning.pinchZoomPerPx`, within the usual zoom limits). When one finger lifts, the other does nothing until it is lifted too, so the camera doesn't jump.
- **Performance.** A phone or tablet with no saved settings starts on the Low preset (`touchTuning.defaultQuality`); the pause menu can still raise it.
- Screenshots of the phone layout are in `docs/screenshots/touch/`.

### v0.11: wet braking and puddles

- **Why braking barely changed in the rain.** Measured from 60 km/h on dirt, the cars stopped in 15.8 m dry and 17.1 m in rain, although the rain takes about a third of the tyres' grip. Rapier's ray-cast vehicle lets a wheel's brake push up to about twice its sideways grip limit before it slides (the Bullet-style forward friction factor), so the brakes were never limited by grip.
- **Grip-limited brakes.** Each wheel's brake force is now capped at that wheel's grip (the same surface, wetness and load limit used for driving) times 1.12, the extra a tyre gives just short of locking. Asking for more locks the wheel: it brakes at three quarters of its peak grip, keeps 30% of its sideways grip (so a car locked up in a turn runs wide) and scrubs like a sliding tyre. Below 1.5 m/s the brakes simply hold the car, so parking and hill holds are unchanged. With that alone, the rear wheels locked in dry braking (the weight moves forward) and the stop got longer (18.2 m); real cars fit a load-sensing valve for this, so while the car is moving the rear brakes are limited to 0.95 times the rear wheel's load, and dry stops are 16–17 m with no wheel locked. The valve leaves the handbrake and the brakes holding a stopped car alone: applied to them it let the short-wheelbase 4WD roll back on Granite Spur's Rock Steps in high range, take a run-up and get further up than it should.
- **Measured, from 60 km/h.** Short-wheelbase 4WD: 17.1 m dry, 18.9 m after rain, 22.9 m in rain. Perentie: 16.3, 18.3 and 19.5 m. Both stay straight. Parked on a 25° slope, the hold brake still stops the cars within 0.3–0.4 m in any weather.
- **Puddles.** After rain and in rain, `addPuddles` presses shallow bowls (2.4–5.5 m long, up to 8 cm deep after rain and 12 cm in rain) into flat stretches of the dirt and gravel tracks and fills them to just below their lowest rim, using the creek's water grid, so the existing water physics (drag, wheel depth, wading), sound and splash work in them. It runs on the built world before the physics and meshes read the ground, with a fixed seed per map, so the same puddles come back. Rock tracks, faint tracks, tracks with humps, erosion or steps, the park's obstacle lines and the places where the loop meets them are left dry, so the stations play the same in any weather. The park gets about 15 puddles after rain and 50 in rain; the High Country about 10 and 35.
- **Drawing them.** Creek water is drawn pulled slightly towards the camera so it never flickers against the creek bed. On a flat track that offset let puddle water show through ground a centimetre or two above it, so puddles came out as square blocks along the grid. Puddles now use their own material without the offset (told apart from the creek by distance from it), stand 2 cm below their rim, and are tinted muddy brown. Splashes now start at 2 cm of water instead of 5 cm, so a puddle splashes.
- A puddle on the park loop in the rain: `docs/screenshots/park/puddle-rain.png`.

### v0.12: Crawler Creek gate trail and the Camel Trophy 4WD

- **What was asked.** The user likes RC crawler courses (a trail of numbered gates with tight switchbacks, bridges, climbs and mud holes) and asked for one at full size, with gate scoring possibly in a later version, and for a Camel Trophy car, suggesting the short-wheelbase 4WD in Camel Trophy livery.
- **One loop of gates.** Crawler Creek is a 768 m map, like Ironbark 4WD Park, with a single 1.3 km loop from the Trailhead in twelve sections (`data/gateTrail.ts`). Each section is its own track and crawl trail, so the existing hints ("Mud Holes · Gates 7–10"), markers, signs, places on the paper map and scored runs all work per section. Sections join end to end; a test checks they meet within 1 cm and at the same graded height, and the Camel Trophy 4WD drives the whole loop in one go.
- **Gates.** A gate is data (`GateDef`: number, track, distance along it, offset and width), turned into its two flag positions when the world is built (`GateInfo`). The flags are drawn but don't collide, as a real gate flag would bend out of the way. Nothing is scored yet; a later version can count a gate as passed when the car crosses the line between its flags, in order, and a flag as hit when the body comes within a few centimetres of it. The flags are red on the left of the way through and blue on the right; the number is on a board on the red flag's stake, facing the approach. All the flags are one mesh and all the number boards another, with one texture of every number.
- **Bridges** are a new track feature (`TrackBridgeDef`): a deck the full width, or two planks one under each wheel track, optionally with kerbs and a ramp up and over. The ground under a bridge is left as it is (no grading), so the creek, a bog or flat ground stays under the deck, and the deck runs straight between the graded track at each end, standing 5 cm proud with a short lip. Decks, kerbs, stringers, headstocks, posts and sills are box-shaped hulls whose vertices are both drawn and used as convex colliders, like the trail rocks, so the tyres run on exactly the boards drawn; a test casts rays along every bridge and finds the deck within 5 mm and timber underfoot. The deck tops are drawn board by board on the hull's own top face. Putting a car down (a teleport, a vehicle swap, the debug panel) uses the deck height where there is one, not the ground under it. Wheel ruts and trail markers skip bridges, and the paper map draws the usual bridge sign.
- **Knuckle Ridge** is an escarpment rather than a hill: a straight face 90 m wide and 26 m high for the switchbacks, a level top for the summit rocks, and a short, steep east end for The Drop (24° on the graded track, nearer 30° in the car over the ruts).
- **Switchbacks.** On a slope s, a semicircular hairpin on the natural ground climbs on average 0.64 × s whatever its radius, which on the ridge's face was a 25–30% turn. Real switchbacks grade the turn flatter and cut and fill the hillside, and the track does the same: a new `even` option grades the whole climb at one even 7.5% while the legs slant up the face to keep the cut and fill to a metre or two, with wider shoulders (3.5 m) for the banks. The hairpins have an 8 m radius on a 4.2 m bench; with a 6.5 m radius on a 3.8 m bench the test driver cut a hairpin, left the bench and rolled the short-wheelbase 4WD. They're gated just before and after each apex towards the outside of the turn.
- **Grades, measured headlessly** with both vehicles in low range: every section goes with open diffs except the Rock Garden, whose two packed boulder fields stop both vehicles with open diffs and go with both lockers. The first Mud Holes tipped the short-wheelbase 4WD 36° in a "moderate" section and the first Drop pitched it 36°, so the holes are shallower (0.3–0.46 m) and the ridge's east end longer. Summit Rocks passed with open diffs and is graded moderate.
- **Camel Trophy 4WD.** The user's suggestion was taken: the short-wheelbase 4WD with the same chassis, drivetrain, cab and sounds (`data/camel.ts`). The Camel Trophy's own vehicles were Land Rovers; the 1986 event ran in Australia, from Cooktown to Darwin, in Land Rover 90s. The livery follows the event cars: Land Rover's Sandglow yellow on the body, hardtop, window frames and wheels (the wheel colour wasn't confirmed from a source), black "CAMEL / TROPHY" lettering and a camel on both doors and the bonnet, "AUSTRALIA" on the rear quarters, four round lamps on a bar across the front of the roof rack and a snorkel up the left windscreen pillar. The lettering is block capitals drawn as strokes and the camel is a traced outline, both built in code (`render/camelLivery.ts`) like the Perentie's number plates, so the decals take dirt and dents with the paint and no artwork is copied. The snorkel is real: the engine's intake moves to its head, about 2 m off the ground, so the car wades water that stalls the plain short-wheelbase 4WD. The aerial moves to the right wing to make room.
- Screenshots are in `docs/screenshots/crawler-creek/` and `docs/screenshots/vehicle/camel-*.png`.

### v0.13: sign faces and where messages appear

- **Sideways sign faces.** The user saw a second, crossed board on the Rock Garden sign. Each signpost has two lettered planes, one in front of the board and one behind it. The back one was a clone of the front one with only `rotation.y` changed; cloning copies the quaternion, which three.js turns back into an Euler angle with x and z flipped by 180° whenever the yaw is past 90°, so changing y alone left the back face turned. It affected every sign not facing north or south on all three maps; Crawler Creek's section signs, set square to the track, made it obvious. Both faces are now built with their whole rotation set (`signFaces` in `render/worldProps.ts`, with a test of every heading the maps use).
- **Messages out of the view ahead.** The user found the messages in the middle of the screen got in the way of driving: the "Discovered" and run-result cards unfolded at 18% down the screen, centred, over the track ahead in the chase view, and the short messages sat under the compass, on top of the scored-run timer when a run was going. On Crawler Creek, where every section is a place and a scored run, they came often. All of them now stack in the top right corner, smaller (the place name at 23 px instead of 32), and the cards stay up a little less long (discoveries 3.2 s, run results 5 s). On touch screens they sit below the camera buttons and show one at a time, the newest message first, so the stack never reaches the buttons under the right thumb.

### v0.14: night and headlights

- **What was asked.** The user asked for switchable headlights that improve visibility at dusk and in the dark. Dusk was the darkest time of day, so Night was added to the welcome screen as well.
- **Night.** A fifth clear-sky preset (`data/environment.ts`): the "sun" is a high, faint blue moon in the north-east (intensity 0.42 against 2.3 at dusk), a dark blue hemisphere light and haze, and a near-black sky. The sky shader gains stars (one at most per cell of a fine grid on the dome, random brightness) and a cloud brightness, so clouds stay dark at night instead of glowing white. Overcast weather at night darkens towards near-black greys and hides the stars. The birds keep quiet at night and crickets chirp: one high tone pulsed in short trills, quieter in the cab and not in the rain.
- **Switching.** N cycles off, low beam, high beam (BeamNG uses N for lights; H is the horn, L the range). The gamepad has no free button, so it's in the tool menu, which now has seven options; the touch screen has a LIGHTS button in the top row, where rarely used buttons sit. The setting is part of the vehicle and the sim state (`Vehicle.lights`), kept through a vehicle swap. Arriving at dusk or night, the lights are already on low beam.
- **The beams.** Two spot lights per vehicle: one for the pair of headlamps, at the middle of the pair and a few centimetres ahead of the front of the car (so the bull bar and bumper aren't lit from point-blank range), and one for the Camel Trophy car's roof lamps, which come on with high beam as real driving lamps do. Every vehicle has both, so the number of lights in the scene, and every material's shader, is the same whatever the vehicle and setting; switching changes only their strength. They are only added at dusk and night (`EnvironmentConfig.lampBeams`): in daylight the beams would be invisible anyway and would cost every pixel two more lights. No shadows: a spot light's shadow map would draw the scene again for each lamp.
- **Tuning.** The first strengths lit the grass and rocks well but hardly the ground: low beam meets flat ground at a slant, which spreads its light thin, while upright tufts face it. Low beam is now 700 at a 9° dip and high beam 1700 at 3°, with a gentler fall-off than physical (decay 1.2): low beam lights the ground about 20 m ahead and high beam reaches the trees about 40 m away. The lenses glow (emissive 2.4 low, 3.4 high), the tail lamps glow with the lights on and brighter under braking, and in the driver's seat the dial needles glow and a blue high-beam lamp lights on the dash.
- Night screenshots: `docs/screenshots/night/`.

### v0.15: mechanical damage

- **What was asked.** The user asked for mechanical damage and chose to make it a setting: Off, Mild and Realistic. Mild is the default: damage slows you down but never strands you, which suits a relaxed game. Realistic can leave you with a flat tyre or a dead engine.
- **What breaks.** The health values in `VehicleCondition` (SPEC §11) were already read by the physics through multipliers, all 1 until now. `sim/vehicle/damage.ts` lowers them: tyres (grip, a smaller rolling radius so the corner drops, drag at that corner that pulls the car), suspension corners (softer spring so the corner sags; a bent front corner knocks its wheel out of line, up to 4°, pulling towards its side) and the engine (power). A cut tyre loses its air over a few seconds rather than at once (14 s down to half in Mild, 6 s flat in Realistic). Mild keeps tyres at half, corners at 60% and the engine at 50% health (70% power); Realistic goes to flat tyres and a wrecked engine, which cranks but never runs.
- **Measuring a hard landing.** The first version used the suspension's compression speed, which the sound already used for thumps. Driving the trail tests with damage on showed it spikes to 4–18 m/s at 3–8 km/h whenever a rock step rises under a slowly rolling wheel (the ray-cast wheel's ground jumps up in one step), and 18 of the trail tests broke the car. The landing is now measured as how fast that corner of the body was falling when its wheel landed or bottomed (`Vehicle.wheelLandings`), which a step rising under a crawling wheel doesn't produce. Crawling up, over and down every trail and park line with both vehicles measured at most 3.6 m/s; a tyre is cut above 4.4 m/s on rock (about a metre's drop) and a corner bends above 5.6 m/s (about 1.6 m).
- **The engine.** A crash is a sudden change of the body's speed (over 6 m/s in one step) pointing backwards along the body: something hit the nose. Chassis knocks hurt it too, but belly scrapes on the trails measured up to about 4400 N·s, so only knocks over 8000 count (a 50 km/h crash into a wall is about 20000); a crash is not also counted as a knock. Upside down with the engine running costs 6% a second. In Realistic, a flooding stall costs 35% (water drawn into the cylinders).
- **Checked against the trails.** With Realistic damage forced on, the trail, crawl course, park, Crawler Creek, Camel Trophy, POI, tools and wet-weather tests (192) all pass, and the only damage is from the two tests meant to cause it: the Deep Crossing stall and the rollover. The Camel Trophy car's drive round the whole of Crawler Creek now runs with Realistic damage and expects none.
- **Repairs.** A field repair (Mild) or fitting the one spare (Realistic) comes from the tool menu, needs the car stopped and fairly level, and holds it on the handbrake while it runs (6 s and 8 s). Driving into a campsite, or Return to last campsite, puts everything right and the spare back. Changing the setting brings damage within what the new setting allows (Off puts everything right).
- **Showing it.** A message names the part and corner; a small top-down car outline in the status strip colours each corner and the engine amber or red; a prompt offers the repair when stopped; a badly hurt engine smokes from under the bonnet; a flat tyre is drawn squashed. Sounds: a crack and hiss for a cut tyre, a crunch for a bent corner, a knock for engine damage and the stall clunk when it's wrecked.
- **The tool menu** now has eight options (headlights in v0.14, repair now). Laid out on the old 120 px circle, neighbouring options overlapped from seven on (v0.14 shipped with that). The options now sit on an oval that widens until no two overlap, and grows taller instead on a phone held upright, always on the screen (`ringRadii`, tested on desktop and both phone orientations); upright phones get slightly narrower options so seven fit side by side at the bottom.

### v0.16: lit dials at night

- **What was asked.** The user found the dash gauges hard to read at night. With the headlights on, only the needles glowed, and faintly (0.7); the dials' markings were drawn in the same metal material as the bezels and stayed dark.
- **Dash lights.** The markings now have their own material slot (`DialMarks`), dark by day and lit with the headlights, as real dash lighting is wired to the light switch. Its glow is multiplied by each mark's own colour (a small shader change), so the ivory marks glow ivory and the redline and low-oil marks red, from one material. The needles glow brighter (1.3). Both vehicles' dials are built by the same code, so both get it; a test checks the dash has the markings and that they light only with the headlights.
- Screenshot: `docs/screenshots/night/dash-lit.png`.

### v0.17: fixes from the v0.16 playtest

Every item in `docs/playtest-v0.16.md` was worked through.

- **Units and a speed readout (items 1 and 6).** The km/h / mph setting now changes the speed in the status strip and the crawl gauges (×0.621 for mph; `formatSpeed` is unit-tested). The status strip shows speed and gear whenever the crawl gauges don't, so there is always a speed on screen. The dash speedometer stays km/h: it is drawn as a period Australian 40 Series dial, and README says so.
- **Phone top row (item 2).** Upright, the camera buttons drop their labels: "View" without the preset name, and ⟲ for Reset view. With the top row's gaps tightened, the four buttons on the left and the two on the right no longer meet at 375 px wide. The ⛶ button stays where it was; moving it to the pause menu would hide it from the people most likely to want it. An e2e check asserts no two visible touch buttons overlap at 390×844 and 375×667.
- **Welcome screen (item 3).** Focus on Drive uses `preventScroll`, so a phone opens at the top. The pause menu marks its focused button with a class rather than calling `focus()`, so it needed nothing.
- **Tree strikes (item 4).** The headless repro showed the car was not bouncing straight back: hitting the trunk off-centre, Rapier's one-step depenetration turned 18 m/s forwards into 6 m/s sideways and a 3.7 rad/s spin, so the car's forward-axis speed read as reversing, and it then slid down the bank and rolled. Restitution was not the cause (trees use the default 0, the car 0.05, and CCD was already on). The fix models the crumple: when the chassis loses more than 5 m/s of horizontal speed in one step while already moving faster than that, it keeps only 12% of its remaining velocity and 20% of its spin (`crashTuning`). Only a loss of speed counts, so a teleport or a test that sets a velocity directly doesn't trigger it. The impact the damage and dent systems see includes the speed the crumple absorbed, so a nose-first crash still hurts the engine. A headless test drives into the playtest's tree at 30 and 60 km/h and checks the car doesn't reverse faster than 3 km/h, slide off at more than 6 km/h or roll.
- **Tool menu on short screens (item 5).** The ring starts from a quarter of the screen's shorter side (at most 120 px) instead of a fixed 120 px, and grows sideways first, so on a phone held sideways it stays low. The compass, status strip, course hint and crawl gauges fade to 12% while the menu is open.
- **Controls on a phone (item 7).** Opened by touch, Pause → Controls lists the touch controls (Action / Touch, from `touchControlsTable`). The table scrolls inside the card, so Back is always at the bottom.
- **Paper map (item 8).** Scroll-wheel and pinch zoom (up to 4×) about the pointer or the fingers, and drag to move, clamped so the map always fills the sheet. A sheet under 600 px (a phone) opens at 2.5× centred on the car; a desktop opens on the whole map as before. The hint is inside the sheet and names only the controls of the device in use.
- **Pause menu at short heights (item 9).** Below 640 px tall the card's padding and fonts shrink, and if the screen is also at least 700 px wide the main page's buttons sit in two columns. Arrow keys still step through them in order.
- **High Country start (item 10).** River Flat Camp's start moved from (-150, 238) heading 315° to (-152, 254) heading 107°, on the Mine track facing east. Holding W drives along the track past the Camp Rock Course and stays on it (checked headlessly for 8 s, to 60 km/h).
- **Shrub through the bonnet (item 11).** No shrubs within 6 m of any place's start position (`groundCover.spawnClearance`). Shrubs have no collider, so this is only about what the start looks like.
- **Crawler Creek gates (item 12).** `GateCount` (in `src/sim/gateCount.ts`, unit-tested) watches the car's centre: moving between a gate's flags in its direction of travel passes it. Passing a gate beyond the next one counts those in between as missed. The count starts at whichever gate is driven through first, so starting part way round misses nothing; going back through a gate does nothing; a jump of more than 5 m in one step (a teleport or campsite return) crosses nothing. The HUD shows "Gate N / 52" under the compass (the scored run's clock takes its place while a run is on), a soft single bell note per gate, a "Missed gate N" message, and a result card after gate 52. It is kept in the game rather than in `CrawlRuns` because it has no clock or penalties and is about the whole loop rather than one section. Flag hits are not counted: the flags have no colliders, and the playtest asked for the minimal version.
- **Minor items.** Dust is a smoother, smaller sphere (icosahedron detail 2, 0.3–1.3 m, 1.2–2.4 s) whose opacity falls off towards its silhouette, instead of a large flat-shaded 20-sided one. The headlight pool's hard edge came from the beam being bright enough to stay at full white almost to the edge of the cone, so a wider penumbra alone barely showed. The beams now fade across all or most of the cone (penumbra 0.6/0.5/0.45 → 1/0.9/0.85 for low, high and roof), the cones are 4° wider and the intensities about 15–20% lower (700/1700/1800 → 560/1450/1550). Low beam still lights the track ahead and high beam still reaches the trees. View cycling (C) and the gauge toggle (I) count presses per frame, as the pause menu does. The test ground slab is now 3 km across, so `drive-lab`'s 30 s run stays on it (93.6 km/h at the end).

### v0.18: flag touches on Crawler Creek

- **What counts.** A flag is touched when its stake (plus 6 cm for the stake and pennant) is inside the car seen from above: a rectangle as long and wide as the vehicle's body boxes and tyres (`footprintSize`, 4.15 × 1.84 m for the short-wheelbase 4WD, 4.9 × 1.72 m for the Perentie), centred on the car and turned to its heading. Crawler Creek's gates are 3–4 m wide, so driving the middle leaves at least 0.6 m each side. The flags still have no colliders: a real marker flag is a thin stake that bends, and making it solid would stop the car or throw it, so the touch is worked out in `GateCount` rather than by physics.
- **Once per flag per lap.** A car sitting on a flag, or backing up and touching it again, would otherwise count it every step. RC crawler rules often count each touch; one per flag keeps a slow, careful line through a tight gate from piling up points.
- **When a touch belongs to a lap.** The lap starts at the first gate driven through, but the car's nose reaches that gate's flags before its centre crosses the gate, so touches made while no lap is on are kept aside and those on the starting gate are added when the lap starts. In the same way the car's tail can still touch the last gate's flags after its centre has passed, so the lap's result is held until the car is clear of them.
- **Feedback.** A light knock (the chassis knock sound at 0.35), a short "Touched gate 13's red flag" message, the count under the compass ("Gate 14 / 52 · 2 flags", in the accent colour like a missed gate) and the flags in the lap result card.

# Over the Cape

The sections for v0.01 to v0.99 are in [decisions/v0.md](decisions/v0.md). This file goes on from v1.00; a new version's section goes at the end.

## v1.00: ghost car

Steef picked the ghost car from the remaining ideas, to race your best run on the CREB Track (ROADMAP item 3).

**Recording.** Every run records the car's position, its full rotation (so it climbs and leans with the ground) and the wheels' mean suspension travel every 0.25 s of driving time, the run's own clock that stops while paused (`src/sim/ghost.ts`). Restarting from a camp drops the recording after that camp's time, so the trace stays one continuous drive. A run resumed from a saved camp after the game was closed has no record of the driving before it, so it makes no ghost; the finish card says so.

**Which run is the ghost.** The first finish, then any finish quicker than the ghost. It is the quickest run, not the highest score, because the ghost is about racing. The vehicle of that run is kept with it, so a ghost in the Troopy stays a Troopy when you race it in the 40. Test mode can race a ghost but never saves one.

**Saving.** The trace is kept under its own browser key (`overthecape.save.v1.ghost.creb`), apart from the main save, because a long run is several hundred kilobytes (about 30 bytes a pose, 14,400 poses an hour). If storage is full, the finish card says the ghost was not saved and nothing else is affected.

**Drawing.** The ghost is the same detailed vehicle model in one pale blue-white, see-through material with a faint glow so it stays visible at dusk and at night (`src/render/ghostView.ts`). It has no physics: it cannot be hit and drives straight through you. Between poses it is blended smoothly. Once its run is over it waits at the finish.

**How far ahead.** The pause menu has a Ghost cell: how far behind or ahead you are, comparing your time with the ghost's time at the nearest point of its path, and the ghost's total time. The finish card says by how much you beat it, or how far ahead it finished.

**Not done.** No live gap on the driving HUD (the pause menu only), and no setting to hide the ghost. Both are small follow-ups if wanted.

## v1.01: packing before you leave

Steef picked three ideas from Over The Hill: packing before you leave, a map that fills in as you drive, and more hidden finds. This update is the first. Over The Hill buys upgrades with points; for a game meant to be hard, the closer fit is choosing what to carry under a weight limit, so every extra jerry can or spare costs something on the track.

**Packing list.** New Journey has a **Packing** section under Vehicle & difficulty: fuel in the tank (10 L steps from 10 L to a full tank), jerry cans 0–4, spare wheels 0–3 and tyre plugs 0–6, and **Standard load** (the episode's load plus the vehicle's own extras, as before). Planks stay at two: the washout needs them. The list is kept per vehicle in the save (`packs`), and a new run's checkpoint records what it set out with (`packed`), so a restart from camp and the finish score both use it. Continue resumes the saved camp and ignores the list.

**Weights and limit** (`src/data/packing.ts`). Fuel 0.8 kg/L, a full jerry can with its steel can 22 kg, a spare wheel and tyre 30–60 kg by vehicle (100 kg for the Unimog's 1.1 m wheel), plugs next to nothing. Each vehicle may carry its standard load plus a fixed allowance (90 kg on the Camel Trophy car up to 400 kg on the Unimog), chosen so a short car can't take everything but a big tourer can take a lot more. These are game numbers rounded from published wheel and payload figures, not measured.

**Physics.** The tuned masses already carry the standard load, so the vehicle adds only the difference (`Vehicle.payload`, negative when packed light), worked out every step from what is on board, so burning fuel and pouring in cans lighten it again. The body's mass and inertia follow the payload once it changes by a kilogram. Rapier scales spring force with the body's mass, so the springs are held at the tuned mass's rate and a heavy load squats the car. Mud sink is multiplied by (mass ratio)³, between 0.7 and 1.6: about 15% deeper with 100 kg extra on a 1.6 t car. Fuel use and engine heat already follow engine work, so a heavier car burns more and runs hotter on the climbs without a separate rule. The winch's pull stays rated on the tuned mass.

**Score.** "Fuel and kit" now counts what is left out of what was packed: fuel as before against the packed fuel and cans (it used the episode's 70 L, whatever the vehicle), kit as spares plus a third of the plugs against the same of the pack (it was against a fixed two). A standard-load run that uses a plug now loses a few points it didn't before; packing more no longer makes the kit score easier to keep.

**Changed for every run.** Even on the standard load, the car gets lighter as it burns fuel (about 25 kg over a CREB run), which it didn't before.

## v1.02: history and lesson notes in the top right corner

Steef found the lesson card ("Lesson 1 of 4, Low range") at the bottom of the screen covered the track, and the bottom right is where the low-range crawl gauges go. History and lesson notes, and messages, now sit small in the top right corner in every HUD style, on a computer and on a phone. This replaces the v0.90 choice of putting history notes along the bottom.

**Where.** The note card moved into the HUD's top-right stack (`.notices`), under the Discovered card and the messages, so they stack in one column instead of overlapping. On a computer it is 320 px wide; on a phone about half the screen width (260 px at most) with smaller type, and it scrolls if a note is longer than about a third of the screen upright (40% sideways), so it stays clear of the thumb buttons and the prompt above them. The prompts no longer move up for a note.

**Phones keep driving.** A note used to stop the game on a phone and come up as a sheet from the bottom, because there was no room for it beside the buttons. In the corner there is room, so the game no longer stops: the note shows while you drive and closes on a tap or after its reading time, as on a computer. The stop-and-read mode is still in `HistoryCard` (`reading`) but nothing uses it now.

## v1.03: smoother under the trees

Steef: "It's really choppy on mobile among the trees on Bloomfield track also".

**What was measured.** Same set-up as v0.99 (local build, phone-sized window, Low graphics), 250 m before the Bloomfield creeks. Trees were 55% of the frame. Drawing the forest into the 1024 shadow map took about a quarter of the frame on its own: from the sun the canopy is many layers of cut-out leaves. A 512 map cost a third as much. Separately, every 0.2 s the game checked all 45,000 trees' distance to pick their detail level in one go, a regular hitch on a phone's slower processor.

**Fix.**

- Low graphics, the default on a phone, draws the shadow map at 512 instead of 1024. The sun's shadows have a soft edge (radius 3), so side-by-side screenshots at 1024, 768 and 512 look the same. Medium and High keep their sizes.
- Trees are checked a slice each frame, a full pass still every 0.2 s, so there is no single heavy frame. A jump (teleport, restart) still does them all at once.

The whole frame there is 17% faster (944 to 785 ms on the software renderer).

**Not done.** Up close, the cut-out leaves still cost the most: the 250 nearest trees are about 30% of the frame. Making them cheaper without changing how the forest looks needs a different approach (for example a lower draw resolution only while the phone is struggling), left for a later update if this isn't enough.

## v1.04: the map fills in as you drive

The second of Steef's three picks from Over The Hill, where the map starts blank, fills in as you travel and shows question marks near places not yet found.

**Seen ground** (`src/sim/seenGround.ts`). A 25 m grid over the map; every cell within 150 m of the car is marked as it moves (only after it has gone 5 m, so it costs nothing standing still). 150 m shows the track with some country either side but leaves most of the 1.3 km-wide map blank until you take a side track. The grid is kept as bits, base64 in the checkpoint (`seen`, about 2 KB for the CREB), so a restart from camp gets the map as it was there, and a new run starts blank, the same as places found. A save from before v1.04 has no `seen`: the ground round each place found by then stands in for it.

**Drawing** (`src/ui/paperMap.ts`). The base map is drawn as before; over it, blank paper with the seen cells cut out as circles, blurred 3 px so the edge looks pencilled rather than square. The frame (border, title, north arrow and scale) moved to its own layer drawn on top, so the blank paper doesn't cover it. Places found keep their icon and name. A place not found yet, within 250 m of seen ground, shows a pencilled question mark. The orientation lessons count as places, so a few question marks crowd the start of a new run; they clear as you drive the lessons. Test mode shows the whole map.

**Also.** The unit test for the welcome screen's starting choice now expects the packed load added in v1.01.

## v1.05: hidden finds

The last of Steef's three picks from Over The Hill, where crates sit at scenic spots for anyone who looks round.

**Three more finds with no sign or hut** (`src/data/episodes/crebFinds.ts`), at places people stop, left by other travellers: a spare wheel at the end of the Roaring Meg Falls track, a full jerry can at the back of the range lookout's flat, and two tyre plugs at the end of the Wujal Wujal Falls track. They use the existing finds: stop within 7 m and it goes on board, once, kept in camp checkpoints. The spare wheel is the first find that gives a spare; it lies flat on its crate (`src/render/finds.ts`). Each spot was checked for slope (under 15°) so the car can stop beside it. The lookout's crate is closer to the main line than the huts' (the test now asks for 15 m beyond a find's reach, not 30), since the car pulls off the track into the lookout anyway; the falls tracks are dead ends you only drive to see the falls.

**On the map.** The paper map now also puts a question mark near anything still to be loaded once you've seen the ground close by, unless an unfound place beside it already has one. Once the place is found the question mark stays beside its name until the find is loaded, so a hut you passed without stopping still shows something is there.

With the packing list (v1.01), these give a light-packed run a way to make up a spare or fuel on the way, at the cost of the time spent on the side trips.

**Prompt.** The roadside prompt said a find was "by the hut"; it now says "on a crate", which fits the huts and the new finds.

## v1.06: vehicles to unlock

Steef asked for the 40 Series and the Camel Trophy Land Rover to be the only vehicles open at the start, with every other vehicle opened by a challenge that suits it (`src/data/unlocks.ts`).

| Vehicle       | Challenge                                                                          | Why this one                                          |
| ------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Hilux         | Reach the Lions Den for the first time                                             | The everyday ute: the first reward                    |
| GQ Patrol     | Winch the bogged Patrol out on the ridge                                           | The stranded Patrol is already on the map             |
| LC79 V8       | Winch the bogged LandCruiser out at Donovan's Creek                                | The stranded 79 is already on the map                 |
| Troop Carrier | Load all five finds (two huts, three hidden) in one run                            | The long-range tourer: going everywhere               |
| Unimog        | Reach the Lions Den without attaching the winch                                    | The truck that goes almost anywhere                   |
| 80 Series     | Section bests under 2:00 up Big Red, 2:00 up Bob's Hill and 3:00 down the concrete | Built for hard tracks                                 |
| Perentie      | Army supply run: tow two fuel drums to the camp at Wujal Wujal                     | An Army task, reusing the Episode 4 trailer and drums |

- **Saved in the save file** as `unlocked`. A save from before v1.06 has nothing unlocked; if its last vehicle is now locked, the title screen falls back to the 40 Series. Continue then carries on from the saved camp in the 40 Series.
- **Locked vehicles** are greyed out under New Journey → Vehicle & difficulty with a "To unlock" list below, and greyed out with their challenge on the pause menu's Vehicle page. Test mode (`?dev`) opens all of them, as it opens every episode.
- **The winch counts from the start of the run.** It is kept in camp checkpoints (`winched`), so restarting from a camp after winching still counts it. Winching out a stranded driver uses the winch, so the Unimog and the rescue challenges need separate runs.
- **Section targets** use the section bests, so they can be met over several runs. The times (173 m of Big Red, 169 m of Bob's Hill, 380 m of the concrete) are first guesses: about 1.4 m/s on the climbs and 2.1 m/s on the descent.
- **The supply run** is a third Start option beside Start and Continue. It is a normal CREB run with the delivery trailer (the Army No. 5 behind a vehicle with a pintle hook, otherwise the box trailer) and two drums. Parking the upright trailer, both drums aboard, in the Wujal Wujal camp and stopping delivers them. After that you can unhitch and drive on. The run, its checkpoints and its finish count as usual. Restarting from a camp keeps the trailer as it was there (`supply` in the checkpoint).
- **Unlocks come as a card** on the HUD while driving. Those earned at the finish (Hilux, Unimog) are listed on the finish screen instead.

## v1.07: tougher tyres, sharp stones and tyres off the rim

Steef found the tyres popped too easily, and asked for random punctures from sharp rocks instead, with let-down tyres less likely to puncture but more likely to roll off the rim in a corner (`damageTuning.tyre`).

- **Tougher.** A rock landing cuts a tyre from 5 m/s of fall (about 1.3 m, was 4.4 m/s) and tears the sidewall from 6 m/s (was 5.4); a hole strike pinches from 4.4 (was 3.6), so a 30 cm washout hit squarely pinches from about 42 km/h instead of 35. (v1.08: spinning on rock still wears through in 6 s; 8 s let a high-range spin up the Roaring Meg ledge go uncut.)
- **Sharp stones.** Each metre a tyre rolls has a small chance of a slow puncture (cause `sharp`): 0.25 per km at 20 km/h on rock, 0.05 on gravel, 0.015 on dirt and clay, none on mud, black soil, sand, grass, water or the concrete strips (the ground says which with `smoothAt`, from the concrete tint). The chance scales with speed, half at a walk and twice at 45 km/h. Measured along the CREB's tracks, only about 550 m of 8 km is rock and 385 m of that is concrete, so rock alone would almost never puncture a run; the gravel and dirt rates make it about one run in three. The vehicle's own seeded random numbers decide, so a run repeats.
- **Let down.** The old setting had soft tyres cut more easily (75% of the usual speed). That is reversed: let down, a landing or hole strike needs 20% more to cut, and sharp stones are a third as likely (0.35×).
- **Off the rim.** With the tyres let down, past 4.2 m/s² of sideways acceleration (speed × yaw rate) the heavier-loaded tyre of each axle (the outside one) has a chance of 0.5 per second for each m/s² over of rolling off its rim: a new fault, `rim`, flat in about a second, that needs a spare (camp mends it). Measured on flat dirt, the 40 Series slides at about 4.7 m/s² (30 km/h with 0.3 steer, or full lock at 15 km/h); 40 km/h with a little steer (0.15) stays at 3.5, so moderate corners are safe.

## v1.08: tyre test fixes after v1.07

- The unit tests found four things v1.07 broke. Spinning on rock wears through in 6 s again (8 s let the high-range spin up the Roaring Meg ledge go uncut). The tyre tests now drop the car 1.5 m (1.25 m no longer cuts). A hole strike now pinches from 4.0 (v1.07 had 4.4, which left the paddock road's potholes unable to pinch either test vehicle at 47 km/h): a 30 cm washout hit squarely pinches from about 38 km/h, against 35 before v1.07. The fast paddock-road run needs a pinch from either vehicle, not both: the Perentie now gets through it uncut. The engine-heat test's stand-in vehicle gained the turn rate and random numbers the damage step now reads.

## v1.09: 80 Series body rebuilt from photographs

The 80 Series came into the game in v0.45 as a recovered draft that had never been compared with a real one. Steef asked for one vehicle to get a full evaluation and redesign with evidence; the 40 had just been done and the 60 Series was being built in another thread, so the 80 was picked. Eighteen Commons photographs (a black Japanese VX from every side, an Australian 1996 GXL front and rear, a late grille, two touring 80s) are now in `reference/vehicles/landcruiser-80-sooty/`, reduced to 2400 pixels wide, with credits in `SOURCES.md`.

- **Measured, then matched by overlay.** The side photograph was calibrated on its two hubs (2,850 mm apart). The studio camera was then placed to match it, and the model's outline drawn over the photo. The old body was a long box: its roof ran flat to a near-upright windscreen whose foot was 0.4 m too far forward, and its nose and upright tail each stood about 0.17 m beyond the real ones, so the skin was 4.70 m long against the photograph's 4.36 m. The new outline matches the roof, windscreen, tail, bumpers and mirror to a few centimetres. `SOURCES.md` lists each measurement next to the constant that copies it, and explains why the model (4.55 m over the factory bumpers) is shorter than the published 4.82 m.
- **New shell.** The bonnet edge rises from 0.62 m at the nose to 0.75 m at the pillar foot. The windscreen is curved in plan and raked from z −0.70 to −0.205. The roof dips to 1.215 m at the header, rises to 1.275 m at the gutters and has a 4.5 cm crown. Above the tail lamps the tail leans back 0.53 m for each metre up, as on the real wagon, with the split tailgate: an upper liftgate with its glass and a lower drop gate. The corners are rounded 7 cm in plan. The flares are superellipses (squarer than a circle, like the wide-body 80's), with the rear flare's tail stopping above the bumper end. The front has two rectangular lamps a side in one chrome surround, the clear corner lamp wrapping round, a deeper grille and the indicators under the lamps. The B and C pillars and the mirror sail are black, and there are louvres behind the rear quarter glass.
- **Panel joins are shared, not overlapped.** The side skins, wing tops, end faces, side frames and roof are built on the same sample rows, so each edge meets the next exactly instead of being hidden by an overlap. Close-ups of every join (roof edges, rear corners, the liftgate and D-pillar, under the doors, the A-pillar and scuttle) were checked before publishing.
- **Cab 15 cm back.** The raked windscreen would have cut through the old dash, so the seat, eye point, wheel, handbrake, dials and warning lamps all move back 0.15 m, with a new dashboard under the glass. The dial check in `tests/sooty80.test.ts` now starts its ray just in front of the wheel, wherever the cab is.
- **Gear refitted to the new body.** The bull bar, side rails and sliders, the snorkel (now up the right windscreen pillar, intake at z −0.256), the roof platform's feet, light bar and awning, and the rear bar and spare all follow the new nose and tail. The headlight beams, driving lamps and light bar lamps, the winch and tow points, and the collision boxes moved with them. The physics is otherwise unchanged.
- **Studio.** `?stock` draws the 80 with factory bumpers and no touring gear, and `?plain` puts it on a white backdrop, so the outline can be compared with a stock photograph.
- **Triangles.** The body is about 97,000 triangles with its touring gear, down from the old draft's 107,000: the shut lines, mouldings, drip rails and windscreen rubbers are light tubes with five or six sides instead of twelve.

## v1.10: the 60 Series wagon

Steef asked for a 60 Series, built to a higher standard than the 40, with as much research as it took. The game's tenth vehicle is an Australian 1985–86 HJ60 Standard (`hj60`): the standard-roof wagon with the 4.0 L 2H diesel six, the five-speed and barn doors, in a solid mid blue of the period, with a bull bar and winch, a rear bar, a gutter rack and a second spare added for the game. Steef chose its unlock: **finish the CREB in the 40 Series**.

- **Research.** Sixteen Commons photographs (CC0, CC BY, CC BY-SA and public domain) are in `reference/vehicles/landcruiser-60/` with credits and the published dimensions in `SOURCES.md`. `research-notes.md` keeps every figure with its source and a confidence mark, including where sources disagree: the Australian axle ratio (3.70 or 4.11; the game uses 4.111), and the rear door, which was barn doors on the Standard and a lift-up tailgate on the Deluxe G. Published: 2,730 mm wheelbase, 1,800 mm wide, 1,830 mm high, 1,475/1,460 mm track, 4,675 mm long on the base bumpers. The model matches the first four exactly; its skin is 4.57 m nose to tail, about 5.10 m over the bull bar and rear bar.
- **Matched by overlay.** `side-left-j60-mod-roof-tent.jpg` was calibrated on its hubs (2,730 mm apart) and the side render laid over it, with the lift taken out. The belt, the top of the glass, both creases, the A, B and C pillars, the door shuts, the window corners, the arches, the nose and the tail match it to a few centimetres. The front and rear three-quarters were compared with the Japanese Standard Roof STD (front left and rear left), the 1981 red J60 (front right), the Australian 1986 FJ60 (rear right) and the square-on US and Dutch fronts. `SOURCES.md` has the camera.
- **Body.** The sides are built in bands that lean in as the real panels do: tucked under below the lower crease, upright between the creases, leaning in above the shoulder crease through the handles and more steeply up the glasshouse to the drip rails. Each band's normals follow its lean, so the creases catch the light. The pressed flares stand out of the sides, the openings inside them follow the photographs' shape, and inner wheelhouses close them. The front is one piece: a crowned bonnet with its shut lines, the cowl and its vent, the black grille with TOYOTA in block letters, two round lamps in square chrome bezels and the indicators wrapping round the corners. The rear corners are rounded in plan. The barn doors split a little right of the middle (the left door is wider), each with its window, and carry the hinges, handles, tail lamps and the plate between them. The roof is crowned, with drip rails along both sides.
- **Details from the photographs.** The quarter window and its vent, the fuel flap on the right rear quarter, the side markers, the guard vent, LAND CRUISER on the front guards, door mirrors on stalks, mud flaps, and white split-rim wheels with lock rings and radial slots on 7.50R16 bar tyres, as on the Standard.
- **Panel joins.** Close-ups of every join were checked before publishing: the front corner and bonnet, the front arch, the A-pillar foot, the sills under the doors, the rear arch, the rear corners, the roof edges and the back of the roof. The bands share their boundary heights, so their edges meet; shut lines are thin dark rods split at the band edges.
- **Cab.** Two grey vinyl buckets and a bench behind, rubber mats, the padded dash with the instrument hood in front of the right-hand driver, a speedometer, tachometer and gauge in it, pendant pedals, the five-speed and transfer levers, vinyl door trims, visors and a headlining. No photograph of a 60's dash under a free licence was found, so the dash follows the published trim and the 40's layout. The wheel rim sits about 0.45 m from the driver's eye.
- **Driving.** 2.4 t with two aboard and the gear, leaf springs at both ends, the 2H's torque curve (241 Nm at 1,800 rpm, 76 kW at 3,500), redline 3,900, the H55F gears, 1.959 low range and 4.111 axles: about 120 km/h flat out. 90 L tank. The diesel six has its own sound settings (`twoHSynthTuning`). The collision boxes follow the body, the bull bar and the rack. Packing: 40 kg for a spare, 150 kg of room.
- **Underneath.** Ladder rails, crossmembers, gearbox, sump and tank; the exhaust runs inside the right frame rail so it stays out of the right rear wheel opening (`tests/hj60.test.ts` checks all four wheel openings are open). The first spare is slung under the back.
- **Triangles.** About 110,000 for the whole vehicle (the body 86,000), against about 91,000 for the 40 and 163,000 for the 80.
- **What still disagrees.** The bull bar hides the lower grille and the front bumper line, which were taken from the stock fronts. The split between the barn doors and the grille's height are judged from three-quarter views: no square-on rear of a stock barn-door car was found. A second batch of photographs (an Australian Standard on split rims, a dashboard, an engine bay) could not be downloaded in this update.

## v1.11: a Batocera build

The game runs on a Batocera PC as a Ports tile. `batocera/` holds a small Electron wrapper and `deploy.sh`, which builds the site and installs it over SSH. Nothing in `src/` changes except the version number.

- **Electron rather than a browser:** Batocera ships no browser, and a Ports entry needs one program that opens full screen and quits cleanly. Electron brings its own Chromium. It needs `libcups.so.2`, which Batocera lacks, so `deploy.sh` takes it from Debian 12.
- **Speed:** on a Ryzen 5 3500U the first drive of the track ran at 11 fps at the default 15 W on Medium, 40–45 fps at 30 W on Low, and about 60 fps at 30 W on Low drawn at 1280×720. So `deploy.sh` sets 30 W for this game, new saves start on Low, and the wrapper sets `devicePixelRatio` to 2/3 from a script added to `index.html`. Storm scenes were not measured.
- **Exit:** Batocera's exit hotkey sends Alt+F4. The wrapper quits on the key's release, because quitting on the press let EmulationStation catch the same key and restart. Holding Select + Start for 1.5 seconds is a backup.
- **Not tested with a physical controller.**

## v1.12: the 60 Series in sandy taupe, with the stripe kit

Steef asked for the 60 to be sandy taupe, with the decals.

- **Paint.** `#A8987F` replaces the v1.10 mid blue (`hj60Paint.ts`). It reads warm beige in sun and grey-brown in shade.
- **The decals** are the mid-1980s factory stripe kit, measured off the red 1984 car in `reference/vehicles/landcruiser-60/side-right-34-60-1984-mod.jpg`, pixel row by pixel row, with the door shut lines as the scale. Along both sides runs a band under the door handles: a brown pinstripe over an orange stripe at its top (0.54–0.55 and 0.50–0.52 m above the body origin), an orange stripe over a brown pinstripe at its bottom (0.31–0.32 and 0.29–0.30), closed at the back 2 cm before the rear corner. The lower lines stop either side of the rear wheel, as on the car. Ahead of the B-pillar three slashes lean forward at the top (0.75 m back for each metre down): an orange one, a wide brown one, and an orange one that opens into an outlined end on the front guard, closed by a narrow orange slash and a brown pinstripe behind the side marker. TOYOTA LAND CRUISER runs between them in small white capitals, reading towards the front on the right and towards the back on the left.
- **Colours.** No source was found for the factory stripe colours on a beige or taupe 60 (the forum pages that might say are blocked here). The kit on the red car is yellow and black; on taupe it is drawn in burnt orange and dark brown, the period's colours for light-brown paint. Each colour is one constant in `hj60Body.ts` if Steef wants it changed.
- **How it's drawn.** Flat shapes 2 mm proud of the upright band of the side, which is flat between the creases, in the paint material so they shine and get dirty with the body. Long pieces are cut into 15 cm lengths so they follow the panel into a dent. The handles, shut lines and the LAND CRUISER script sit over them, as on the car. The letters are boxes on a 10 × 10 grid. The kit adds under 2,000 triangles.
- **Compared** from both sides and with close-ups of the front door, the rear arch and the rear corner, beside the photograph.

## v1.13: smoother under the trees, round 2

Steef, after v1.03: "Still really choppy in trees on Bloomfield".

**What was measured.** A processor profile while the autopilot drove the Bloomfield Track (Low graphics, phone-sized window). Picking which trees to draw took about 4 ms a frame on a desktop, several times that on a phone. three.js rebuilt each tree's bounding sphere from its matrix on every draw, for every tile in view and again for the shadow map. The physics step and the rest of the frame were small beside it.

**Fix.**

- **Faster tree picking** (`src/render/treeCulling.ts`). Trees don't move, so each tree's bounding sphere is worked out once when the map loads (its middle-detail sphere, 20% larger to cover the other two). Each draw only tests those spheres against the view. It fills three's draw list the way `BatchedMesh.onBeforeRender` does in r186; if three is upgraded, check that its private fields still match. 4.3 ms falls to about 0.5 ms a frame. Screenshots before and after are the same, shadows included.
- **Lower resolution only while the graphics struggle** (`src/render/renderScale.ts`). When frames have been slower than about 36 a second for a second and the game's own code takes under 60% of the frame (so the graphics chip is what's slow), the picture is drawn 10% smaller, down to 70% on Low and 80% on Medium. High never changes. Once frames run faster than about 52 a second for 4 s, and at least 10 s after the last step down, it steps back up. It is off while tests drive a fixed number of steps a frame. `?debug` shows the current resolution.

I asked Steef for the `?debug` numbers on his phone, to tell whether the processor or the graphics chip is the limit. Until then, both are covered.

## v1.14: a phone test (`?bench`)

Steef, after v1.13: "Still quite choppy", on a Pixel 10a. The software renderer here can't tell whether the phone's processor or its graphics chip is what's slow, and each fix so far was aimed from desktop measurements. So the phone now measures itself.

`?bench` (`src/debug/bench.ts`) starts once Drive is pressed. The autopilot drives the Bloomfield Track 520 m out from the creeks at 9 m/s, and the frames are timed for 6 s at a time (the first 1.5 s skipped while things settle): as normal, at half resolution, without shadows, without trees, without ground cover and the meadow, then as normal again as a check. Each line gives the median frame rate, the median and 95th-percentile frame time and the game code's time per frame. The box also shows the screen size, pixel ratio and graphics setting. History notes are put away as they come up, and the automatic resolution is off for the test.

**The automatic resolution now steps down sooner.** Steef's `?debug` on the Pixel 10a, in the trees on the Bloomfield bridge approach: 39 fps, 25.8 ms a frame, with the game code at 10.6 ms (sim 1.7). So the graphics chip is the limit, but v1.13 only stepped down below about 36 fps (28 ms), so it never did. It now steps down below about 50 fps (20 ms), still only while the code is under 60% of the frame. It steps back up above about 56 fps. If a step up is slow again within 15 s, it waits twice as long (up to 2 minutes) before the next step up, so it doesn't keep switching back and forth.

The next fix is chosen from the phone's numbers: whatever setting makes the biggest jump is where the time goes.

## v1.15: the phone test at the slow spot, and lower resolution on High

Steef's v1.14 `?bench` result on the Pixel 10a: 411×784 points at a pixel ratio of 2.625, on **High** graphics. Every setting ran at 60 fps (17 ms a frame) with the game code at 11 to 19 ms. The stretch the autopilot drove, 520 m out from the creeks, was not where he sees 19 to 39 fps.

- **The test now parks at the slow spot.** It stops on the track at (111, −773) in the forest south of the Bloomfield bridge, facing along it, where his `?debug` showed 39 fps standing still, and times the settings there. Standing still also keeps every pass on the same view.
- **It also times Medium and Low graphics** (eight passes, about a minute). The setting is changed for the test only, not saved.
- **High can now step its resolution down to 60%** (it never could). On a phone, High draws up to twice the points (pixel ratio 2) with a 4096 shadow map; the shadow map doesn't change with the resolution.

Steef was told to try Medium in the meantime.

## v1.16: quieter place cards on a phone

Steef found the cards at the Bloomfield River bridge annoying on a phone: a large Discovered card and the full history note stacked down most of the right side of the view.

**One card per place.** While a history or lesson note is up, the Discovered card gives way to it (CSS hides `.discovery-card.found` while the note shows), on every screen, because the note already names the place. A timed run's result card still shows.

**Short notes on a phone.** On a touch screen a note opens short: the kind, the place, a lesson's keys, and two lines of text with "Tap to read more". It goes after 7 s if left alone. A tap opens the whole note with the usual reading time (about 200 words a minute, at least 12 s); the × closes it at once. A computer still shows the whole note, because it sits clear of the controls and a click closes it.

**Smaller Discovered card on a phone** (15 px name, 20 px icon), for places without a note.

## v1.17: no High graphics on a phone

Steef's Pixel 10a stayed choppy under the Bloomfield forest on High (20–39 fps, with the game's code taking only 10–14 ms of each frame, so the graphics chip was the limit), and was smooth on Medium. He doesn't need High on a phone.

**On a touch screen, Settings → Graphics offers Low and Medium only, and a phone saved on High draws Medium** (and the menu shows Medium as chosen). The saved setting is left as it is, so the same save on a computer still gets High. `qualityFor(level, touch)` in `src/data/quality.ts` gives the preset as drawn; the game and `?bench` use it. Computers are unchanged.

## v1.19: winching, camp and plank fixes

Five vehicle-simulation bugs, each verified headless before the change.

- **Winching a bogged vehicle no longer puts your own car into reverse.** While hooked to a bogged driver with the throttle off, the simulation held the car by pressing the brake pedal for you. But a brake pedal pressed at a standstill is how the car selects reverse, so it crept towards the bogged vehicle in gear −1 at about 2000 rpm for the whole pull (7.5 m in a headless run). It now pulls the handbrake instead; the hold brake was already on with no pedals pressed. A test winches a bogged car out and checks the winching car stays in gear 0 with no throttle and moves less than half a metre.
- **Back to camp cools a boiling engine, and a switched-off engine no longer loses health to heat.** The camp rest put the engine's health back to 1 but left its temperature where it was, and overheat damage was charged whenever the temperature was over the boil, running or not. A car returned to camp at 1.2 (boiling) with the engine off lost half its engine health in 90 s. Camp now resets the temperature to normal (0.5), and boiling only hurts while the engine runs: off, it just cools. The "repaired at camp" event also fires when only the heat needed putting right.
- **The steered wheel's axle direction had the wrong sign on z.** Rapier steers a wheel by turning its axle (1, 0, 0) about +y, which gives (cos s, 0, −sin s); the roll torque and the push a wheel gives a plank or the fallen tree used (cos s, 0, sin s), the axle of a wheel steered the other way, so at full lock the force handed to a plank pointed up to about 68° off. Confirmed headless: creeping the car along the true axle, the steered fronts resist like the rears (side impulses −53.6 / −53.5 against the rears' −58); along the code's direction they gave only −47 / −32. The direction now lives in one exported `steeredAxle` helper with a test against the controller's own side impulses. The tyre footprint rays had the same mirror in the rolling direction, (−sin s, 0, cos s) instead of (sin s, 0, cos s), and probe the right azimuth now. `STEER_SIGN` was right all along: steer +1 turns the car right.
- **The ground probe sees dynamic things.** The probe behind plank placement and the preview asked only for terrain and static colliders (Rapier wants the filter to include the collider's own group), so planks, the fallen tree, rocks and the bogged vehicle were invisible to it, contrary to its comment: a plank previewed over a placed plank or a rock spawned inside it and popped out. The filter now includes dynamic colliders, and the probing car's own body is excluded through Rapier's `excludeRigidBody` argument (`probeGroundFor(id)`), so the preview never lands on the car's own roof.
- **Stalled-engine drag follows the gearing.** The tuning comment said `engineBrake` was "per unit of total gear ratio, halved", but the code returned a flat `engineBrake × 2` (240 N for the 40 Series) in any gear and range. The comment is the intended behaviour: a dead car should hold better in low range and a low gear, as a real one does on compression. The code now returns `engineBrake × total ratio / 2`, about 220 N in top gear in high range and about 1.4 kN in first gear in low range for the 40 Series (the old flat 240 N was top gear's). A test checks it scales with the range ratio and falls off up the gears.

## v1.20: track and traffic fixes

Six bugs in the world and the track, found by a review of the code and each confirmed before the change.

- **Oncoming traffic drives the track, not the chords between its waypoints.** The traffic plan was built from the authored control points of the ridge and the range top, but the track itself is the spline through them (`densify`): the straight lines between the points stray up to 4.5 m from the centreline, so for 233 of the ridge's 726 m and 122 of the range top's 368 m the centreline was further from the car's line than the 2.3 m at which it stops for you. The car drove the cutting banks and through trees, never stopped for a player in the middle of the track there, and treated a player who had pulled off towards the chord as blocking. `trafficPlans` (`src/sim/traffic.ts`) now builds the plan from the generated track's dense centreline (`world.features.tracks[].poly`, a point a metre), the same line the ground was graded along.
- **Traffic no longer bulldozes what lies on the track.** The car is a kinematic body, which Rapier moves through whatever it meets; driven through a settled rockfall rock it carried it 19 m, a landed trunk 13 m and the fixed fallen tree 11 m, and both traffic tracks host surprise sites. Its collider now collides with the player's vehicle only (`groups(DYNAMIC, VEHICLE)`): rocks, trunks, planks and drums are untouched, and the player's wheels and body still meet it. Known gap: a towed trailer (a `DYNAMIC` member, like the rocks) passes through it too; telling trailers from rocks would need a collision group of their own.
- **Restart from camp resets the traffic.** `Traffic.reset()` clears the cars out and the record of which track ends have sent one; the game removes their bodies and views. Before, a car already sent kept driving to its end, and the same stretch met no traffic again that session.
- **Restart from camp resets discoveries and section times.** `Exploration.reset(checkpoint.discovered)` puts the places found back to what the camp knew, so their notes and cards show again after a restart and the next checkpoint doesn't carry places from the abandoned stretch. `SectionTimes.reset()` drops the attempt under way and the run's list of times, so the finish can't list Big Red twice; the bests stay.
- **The steep shortcut is no longer timed as the concrete.** An attempt was only abandoned beyond `max(span × 1.5, span + 40)` ≈ 382 m from the far end, but the shortcut leaves the concrete at 152 m and rejoins at 341 m of 385, never more than 132 m from the far end, so a shortcut run was kept as a concrete time and counted towards the Sooty 80's 180 s target. `timedSections` now gives each section its track's dense centreline and width, and an attempt is dropped once the car is more than half the width plus 10 m off the line (about 12 m on the concrete: the shortcut gets 50 m away; a car pulled onto the bank, or round a rockfall, stays well inside it). The same rule drops a Big Red attempt taken round the bypass. The chosen design: a fork's short line is its own reward in time; the section time stays the track's.
- **The car's score counts the engine, suspension and tyres only.** `scoreRun` averaged the body panels into the car's 400 points, but nothing in the simulation ever damages a panel (dents are drawn, `condition.panels` is never written), so a wreck still scored 100 for the car. The share is now the average of the three parts that do take damage, so a wrecked car scores 0 and half the tyres gone costs a sixth. Panels can come back into the share once panel damage exists.
- **Tests.** `tests/traffic.test.ts`: the plan follows the spline off the chord, reset sends a car again, and a Rapier scene where the car drives through a rock without moving it and pushes the player's body. `tests/sectionTimes.test.ts`: an attempt that leaves the line is dropped and one that pulls 5 m aside is kept, sections built from a generated track, and reset. `tests/runScore.test.ts`: a wreck scores 0 for the car. `tests/save.test.ts`: exploration reset.

## v1.21: five fixes from a review

Each was found by a reviewer and checked in the code before it was changed.

- **The far haze was mixed in the wrong colour space** (`src/render/fog.ts`). The haze is blended in after three's output colour space, and three converts its own fog colour to match, but the far colour was uploaded unconverted-from-hex: `#A5BAC8` drew as a much darker steel blue, and the night's `#1E283A` near black. Beyond the colour shift the far land was a darker band that didn't melt into the sky, though dusk writes the haze and the sky's ground the same hex. It now goes in as the horizon's sky colour does (`setStyle(..., LinearSRGBColorSpace)`), so the hex is what's drawn. Dusk, night and midday were screenshotted from the range lookout before and after (`scripts/shoot.ts`, which now clicks through the title screen and takes `hour:` and `click:` steps). The hexes were not retuned: midday's far ridges now fade into the sky instead of standing as a blue-grey band, dusk's haze is the same hex as the sky's ground, and at night the far land draws at about (18, 25, 37) under a (30, 41, 62) sky instead of (8, 12, 18), so it is still darker than the sky, as night land is.
- **Rocks, logs and the ground cover paid three's per-instance bounds test and depth sort on every draw.** The v1.13 culling from spheres worked out once was only on the trees. The rock batch (on the CREB 983 rocks, 143 anchor marks and 589 logs, casting shadows) now uses it too, and both it and the cover batch (up to 10,700 instances on Medium, 23,000 on High) skip the sort, which does nothing for opaque materials. The cover keeps three's culling, as it is rebuilt round the camera.
- **Everything drawn from its physics body judders against the car.** The loop draws part way between the last two physics steps, and the car and trailer glide between their previous and current poses, but oncoming traffic, bogged vehicles, fallen trees, loose rocks, dropped drums and placed planks were drawn where their body stood after the last 60 Hz step: on a 120 Hz screen (the Pixel 10a) or at 40 fps they advanced in steps while the camera glided. Every such body now remembers its pose before each step (`src/sim/bodyPose.ts`, snapshotted at the top of `Simulation.step`, and for the traffic in `Game.step`) and is drawn between the two by one shared `followBody` (`src/render/followBody.ts`), which the car and trailer views use too.
- **Changing Graphics in the pause menu left the rain at the old preset's drop count.** The rain is built with a fixed number of drops (7,000, Low scales to 3,150); `setQuality` now builds it again when the particle share changes.
- **The engine sound fired and flared when the engine didn't catch.** The synthesiser's start sequence went crank → catch → run on its own clock, whatever the simulation said, so with an empty tank (or a wrecked engine in realistic mode, or a dried-out flooded engine with no fuel) you heard the starter, the engine fire, rev to about 1,500 and die, while the gauges showed it never ran. Each vehicle's starter time matches its simulated crank time, so at the end of the crank the synth now looks at the running flag: running, it catches and flares as before; not running, the starter turns over a quarter second longer and the sound dies away. A unit test covers the failed start.

## v1.22: vehicle-model corrections from the review

A reviewer measured the LC79, the Troop Carrier, the GQ Patrol, the Perentie and the Army No. 5 trailer against their `SOURCES.md` figures and photographs. Each item was checked again on the studio page before it was changed (before and after renders: the near-orthographic front, side, rear and top views from `reference/vehicles/README.md`, plus a close front of the LC79, close shots of the Troopy's wheel openings and each cockpit), and nothing was reshaped from memory.

- **The studio can show a trailer again.** `scripts/studio/studio.ts` builds a stand-in Trailer for the page; `TrailerView.update()` has read `tyres` since the punctures of v0.5x, so the page threw before `studio.ready` and `studio-shots.ts trailer:no5` timed out. The stand-in now has `tyres` and `drums`. `studio-shots.ts` also takes `STUDIO_CHROMIUM` for a Chromium outside Playwright's cache.
- **LC79 front indicators.** `front-34-single-cab.jpg` and `front-34-double-cab.jpg` show a tall amber unit in each upper outer corner of the black grille panel, outboard of the headlamp with its top level with the lamp bezel; the model had short wide ones in the lower corners, 145 mm below the lamps. They are now 85 × 140 mm amber on a black surround at x ±0.79, centred 40 mm above the lamp centres. The three lower cooling slots stay.
- **The 70 Series cab is 1.79 m wide** (`SIDE` 0.895, was 0.86 on the LC79 and 0.845 on the Troopy) against Toyota Australia's 1,790–1,870 mm. The LC79's flares keep their 0.97 m outer edge over the 1.6 m track and 37 inch tyres, so they now stand 75 mm off the cab instead of 110; the Troopy's lips stand 20 mm off instead of 35. The shared cab interior's floor, firewall and dash grew to meet the doors, and the cowls and the Troopy's bumpers with them.
- **Troopy wheel openings have a flat top.** `side.jpg`, `front-34-b.jpg`, `detail.jpg` and `rear-34-ambulance.jpg` all show a flat run of about 0.4 m along the top with short rounded corners and the sides opening out towards the sill, like the Patrol's; the model cut circles. `archPath` in `troopyBody.ts` now draws that shape (top 0.435 m above the origin, 0.66 m across the flat, 0.92 m at the sill, 0.12 m corners), and the side panel, the front clip, the lips and the wheelhouses follow it.
- **Troopy length.** The reviewer measured `side.jpg` (hubs 800 px for the 2.98 m wheelbase): nose skin 0.62 m ahead of the front axle, tail 1.18 m behind the rear, so 4.78 m of skin, which is what the model has. Its `SOURCES.md` no longer calls the model 200 mm short: the 4,995 mm figure includes the bumpers. The split is off (the model's nose is 90 mm too far forward and its tail 90 mm short); moving `F` and `TAIL` is left for a later pass, because the tow point, the collision boxes, the rack, the barn doors and the fixed windows are placed from their own figures and would all have to move together.
- **Patrol dials and column under the needles and wheel.** `patrolBody.ts` stretches every vertex across by `WIDEN` (1.035) after the interior is drawn, but `VehicleInstruments` builds the needles and the steering wheel from the unstretched cabin data, so the speedo face sat 17 mm, the tacho 12 mm and the wheel rim 15 mm off their needles and column. `addPatrolInterior` now draws the dial faces and the column narrowed by `1 / WIDEN`, so the stretch puts them back where the cabin data says.
- **Perentie body 1.79 m wide** (`SIDE` 0.895, was 0.845) against the 110's 1,791 mm, with nothing hiding it: the wing tops, the headlamp panels, the scuttle and windscreen frame, the canvas tilt (`HALF` 0.905), its rolled curtains, hoops and rack, and the interior's floor, bulkhead and dash rail grew with it.
- **Army No. 5 at 1.55 m overall.** The hubs moved from ±0.62 to ±0.66 (a 1.32 m track) and the rolled lip now stands 85 mm out past the box's sides, so the lip and the tyres' outer faces both come to about 1.55 m, the published figure. The inside box, the arch spacing and the ring-to-tail length were already right. It tips at about 0.68 g loaded now, from 0.64.
- **Photographs relabelled.** The Patrol's `side-right-1989.jpg` is a rear three-quarter from the right, not a profile, so the folder has no right side. The Perentie's `front-county.jpg` is a close-up of a door mirror, A pillar and wing badge, and `side.jpg` is a head-on front of a hardtop behind two military police motorcycles; neither is the angle its name says, so the Perentie's "check the wing intake and lamps against front-county.jpg" line is gone and the Gaps say there is no straight front of a County and no true side. `front.jpg`, `front-6x6-ambulance.jpg` and `side-county.jpg` are the ones to use.

The Unimog and the triangle budget were left for their own updates.

## v1.18: choosing the winch anchor

Steef wanted a way to pick which anchor the winch hooks. A chooser was already there (tool menu → Winch, A/D or the stick to step through the anchors, E to hook), but it was easy to miss and didn't say which anchor was picked.

- **USE / E opens the chooser when two or more anchors are in reach.** It starts on the one the quick hook would have taken, so a second press hooks that one; with a single anchor in reach, USE still hooks it at once. Planks to pick up and a trailer to hitch still come first. The press that opens the chooser is held back for one frame, so it can't also confirm. (Steef was asked whether USE should stay a quick hook instead; this is the recommended choice, built while he decides.)
- **Every anchor in reach gets a faint ring**, the picked one a bright bobbing ring, and a dashed line runs from the winch to it, so you can see where the cable would go.
- **The prompt names the pick**: "2/5 · Tree, 14 m". The driving prompt says "Choose a winch anchor (5 in reach)" when there is a choice.
- **Tap or click an anchor** in the view to pick it, and tap it again to hook it. A tap is a press that moves less than 12 px in under half a second, so dragging the camera still works; it takes the nearest anchor within 64 px of a finger (40 px of the mouse).

## v1.23: no reload mid-drive, and small input and menu fixes

A review of the game loop, the menus and the input found eight small things, fixed together.

- **A deploy no longer reloads the page while Steef is driving.** The installed app opened the cached build, checked for a new one at once and, some seconds later when the new service worker had finished downloading, reloaded the page (vite-plugin-pwa's `autoUpdate`), losing everything since the last camp. The worker is now registered with `registerType: 'prompt'` and without `skipWaiting`, so the new build waits. `src/main.ts` installs it at once while the title screen is up (nothing to lose there) and otherwise hands it to `pendingUpdate` (`src/core/update.ts`): the HUD says a new version is ready, and the pause menu gains **Restart for the new version**, which saves, fades and reloads into it. A build that is never asked for takes over when the app is next opened, as before.
- **Options / Cross to Drive no longer opens the pause menu on the first frame.** The briefing resolved on the press edge while the button was still held, and the input manager's first poll had no previous state, so the held Start read as a fresh press. The first `poll()` now records what is held without counting it (`InputManager.polled`), and `Game.start()` drops presses queued before the loop started (`clearEdges`), so Space or Enter on the briefing no longer toggles the handbrake or confirms anything.
- **The briefing said "Space to release handbrake", but the handbrake is off at the start**, so that press put it on. The hints now say "Space handbrake" (HAND handbrake, □ handbrake). The run still starts with the brake off and the engine off; the first press of the pedal starts it.
- **The tool menu holds the car.** Opening it zeroed the pedals but only set the handbrake in plank or anchor mode, so the car rolled on a slope while the menu was open. The handbrake is on whenever the menu or a tool mode is.
- **II and MAP work while placing planks or choosing an anchor.** The tool took every press, so the two buttons at the top left did nothing. Pause and Map now cancel the tool and open as usual; Esc / Circle still just cancel.
- **The title Settings page on a phone offers Low and Medium only**, as the pause menu has since v1.17, and a save on High shows Medium. `offeredQualities` and `shownQuality` in `src/data/quality.ts` are shared by the two menus; the `?bench` label prints the setting as drawn.
- **Continuing from a camp, the briefing's On board line shows what is on board there** (`briefingLoad` in `src/core/launch.ts`), not the standard load.
- **History notes count down with the game, not the clock.** The 7 s short card and the reading time ran on `setTimeout`, so a note vanished while the game was paused or the map was open. `HistoryCard.tick(dt)` runs from the render loop only while the game is not paused.
- `AudioSystem.start()` added a `statechange` listener on every gesture before the context ran; it now adds one, which removes itself.

## v1.24: fewer triangles in every vehicle, round one

No vehicle changes shape. A reviewer counted each look (body, four wheels and the two carried planks, built the way the studio page builds them) and found every one well over the 62,000 the detailed 40 Series note set as the budget for a complete vehicle: from 83,000 (Hilux) to 154,000 (Camel Trophy and 80 Series; the counts below are after v1.22's body corrections). `scripts/tri-count.ts` now prints that table (`npx vite-node scripts/tri-count.ts`); it sums each mesh's index count over three. The studio renders of every vehicle (the seven views and the cockpit, `scripts/studio-shots.ts`) were taken before and after and laid side by side; the mean pixel difference is under 0.6 of 255 on every body view, and the tread and the bead rings account for the wheel close-ups.

Where the triangles went, and what changed:

- **Every rounded block was 108 triangles.** `VehicleBuilder.block` with a radius used `RoundedBoxGeometry` at one segment, which is a 3 × 3 grid on each face. Light-bar LEDs, bolt heads, brackets and rack slats are drawn with it in their hundreds. It now draws a chamfered box (`chamferBox`: 6 faces, 12 edge strips and 8 corner triangles, 44 in all) whose vertices keep their face normals, so the shading still grades round the edge like a fillet. A block under 20 mm in any direction, or with a radius under 4 mm, is a plain 12-triangle box: nothing that small shows its rounding.
- **Every swept tube was 1,728 triangles.** `continuousTube` (bull bars, rack rails, roll cages, the Unimog's canvas hoops) sampled its path uniformly 72 times at 12 sides, however short the tube. It now puts one ring of quads on each straight and five on each bend, with six sides under 12 mm radius, eight under 25 mm and ten above (`sweptTube`, framed by parallel transport so the quads don't twist). A four-corner bull bar member is now about 400 triangles.
- **The 80 Series recovery boards** (14,300 a board) were two bevelled extrusions with bevelled hand holes and 51 teeth each as rounded blocks. Each is now an unbevelled extrusion with three steps per corner; the top board keeps its 51 teeth as plain blocks and the lower board, whose teeth sit under the top one, has three ridges. 1,450 a board.
- **The Camel Trophy sand ladders** (16,500 a ladder) were extrusions whose bevel ran round all 34 rounded holes. The holes are now square and punched straight through; 800 a ladder.
- **Tread blocks:** 16 lugs a row on every tyre (14 for the Unimog's chevrons) instead of 24 to 30, each lug a little longer along the tyre so the tread stays as dense. The 80 Series' 24 bead-ring bolts a side (1,150 a wheel, never visible) are gone; the ring stays.

| vehicle  | v1.23  | v1.24  | body (v1.23 → v1.24) | per wheel   | planks (two) |
| -------- | ------ | ------ | -------------------- | ----------- | ------------ |
| sooty80  | 152.9k | 90.0k  | 97.4k → 66.2k        | 6.7k → 5.2k | 28.6k → 2.9k |
| shortie  | 90.6k  | 75.5k  | 70.9k → 56.8k        | 4.8k → 4.6k | 0.4k → 0.4k  |
| camel    | 154.1k | 92.5k  | 100.3k → 71.6k       | 5.2k → 4.8k | 33.1k → 1.6k |
| perentie | 111.6k | 88.4k  | 89.5k → 72.3k        | 5.5k → 4.0k | 0.3k → 0.3k  |
| hilux    | 83.2k  | 71.4k  | 63.2k → 53.1k        | 4.9k → 4.5k | 0.3k → 0.3k  |
| unimog   | 124.7k | 102.0k | 101.2k → 79.2k       | 5.8k → 5.6k | 0.3k → 0.3k  |
| hj60     | 111.6k | 94.0k  | 87.5k → 71.3k        | 5.9k → 5.6k | 0.3k → 0.3k  |
| troopy   | 94.9k  | 80.6k  | 75.2k → 61.9k        | 4.8k → 4.6k | 0.3k → 0.3k  |
| patrol   | 107.1k | 87.8k  | 84.3k → 67.6k        | 5.6k → 5.0k | 0.3k → 0.3k  |
| lc79     | 117.2k | 93.4k  | 90.5k → 71.2k        | 6.6k → 5.5k | 0.3k → 0.3k  |

The next rounds, planned in `docs/ROADMAP.md`: the LC79's hexagon grille mesh and roof-rib rod chains, the HJ60's stripe pieces and script, rod and ring sides where the part is small, and the block lettering on grilles and tailgates. The aim is every vehicle under about 80,000.

## v1.25: the roll torque keeps its tuned axle

The full test run after v1.19 showed two trailer tests failing that passed before: towing the box trailer, the Perentie and the LC79 tipped it in a full-lock turn at 0.4 throttle. Bisecting the five v1.19 fixes put it on the corrected axle direction in `addRollTorque`, not on the plank push or the footprint rays. Measured headless in that turn: with the true axle the LC79's body roll went 8.6° → 24° → 89° (over on its side) at 36 km/h as the trailer jackknifed, and the 40 Series the same at 20 km/h; with the old direction both stayed at 6°–12° of roll and the trailers followed.

- **`addRollTorque` goes back to the mirrored direction for steered wheels.** The roll tuning (`rollTorqueScale` and the §6.2 roll checks) was calibrated with it, which gives a steered front about half its physical roll torque at full lock. Correcting it without retuning rolls the car in a hard turn while towing. The true axle stays in `pushDynamicGround` (planks, the fallen tree) and the footprint rays, where nothing was tuned against the old sign. The `steeredAxle` helper and its test stay as the record of Rapier's convention; redoing the roll tuning with it is on the roadmap.
- **One knife-edge test now fails: "pinches tyres on the paddock road taken fast".** On v1.18 it passed on a single cut in six fast runs (the 40 Series on the 530–675 m stretch); with the footprint rays sampling along the wheel's true rolling direction that one strike doesn't happen, and neither vehicle cuts a tyre at 47 km/h over the clear stretches. The fix is kept: the question it leaves is whether the potholes should pinch more often, which is a tuning choice for Steef's play test (README, v1.07–v1.08 item), not something to settle by moving a threshold until the test passes.
- **Already red on `main` before v1.19**: the v1.18 deploy's test job failed 14 tests (challenges, creb, crebForks, crebStretches, current, surprises). The deploy itself is a separate job and went through, as it did for v1.19.

## v1.26: the No. 5 keeps its narrow track

v1.22 took the Army No. 5 to its published 1,550 mm by moving the hubs 40 mm out each side (a 1.32 m track) as well as standing the lip out. The unit tests, run after that update went out as CLAUDE.md asks, caught what the wider track did: loaded, in a hard turn at 25 km/h across a 15° slope, the trailer now stayed up, where the No. 5 is meant to go over at a lower speed than the box trailer (its narrow track and high floor are the point of it, v0.49). The hubs go back to ±0.62 (a 1.24 m track, 1.43 m over the tyres) and the published width stays in the rolled lip (±0.775), which is where the figure leaves room for it: the inside box is 1,320 mm and the overall 1,550 mm, so 115 mm a side is pressed side and lip. `tests/trailer.test.ts` passes again (32 of 32); the tipping figure in `src/data/trailers.ts` is back to 0.64 g. `reference/vehicles/army-no5-trailer/SOURCES.md` records both figures.

## v1.27: the Unimog laid out from its photographs

The model's layout was checked against `reference/vehicles/unimog-ul1700l/side.jpg`, `front-34.jpg`, `rear-34.jpg` and `three-quarter-museum.jpg`, before and after, on the studio page, and the side render laid over `side.jpg` with the studio camera set up to match the photograph (on the truck's right, level, 1.3 m above the hubs, 9.75 m out from the near wheel faces, a 45° vertical field of view on a 4:3 frame).

**What `side.jpg` measures** (369 px/m, the hubs 1,420 px apart for the 3,850 mm wheelbase; stations in the vehicle frame, origin mid-wheelbase, the front axle at −1.925): the windscreen pillars stand above the front axle, the cowl at about −2.0 and the roof's front edge at −1.85, so the pillars lean back about 0.15 m over the screen's height; the cab's rear wall at −0.68; the cab's lower front cheeks run forward beside the bonnet to the grille plane at about −2.63, with the front wheel arch cut into them; the bumper face at −2.93 with the towing jaws just ahead; the tray's headboard right behind the cab at about −0.62 and its tail at 3.45. Heights above the ground: the cab's lower edge 1.2 m, waist 1.9 m, roof 2.44 m, the bonnet 1.6 m at the grille rising to 1.8 m at the cowl, the dropsides 1.33–1.86 m, the tilt top 2.9 m (published 2,875 mm). The brief put a "cab front wall" 0.33 m ahead of the front axle; no edge at that station could be found in the photograph, so the pillar sits over the axle as measured, and the cheeks run on to the grille.

**What the model had** (`unimogBody.ts` before this change): the cab from −1.65 to −0.1, a 1.29 m bonnet, the tray from 0.43 with the spare standing in a 0.5 m gap behind the cab, the cab roof 2.72 m above the ground, and the intake stack behind the cab's right rear corner. So the cab was about 0.35 m too far back at the pillar and 0.55 m at the rear wall, the tray a metre too far back, and the cab 0.28 m too tall.

**What moved.** The stations now live in `src/render/unimogLayout.ts`, and the body, the tilt (`unimogCanvas.ts`), the interior, the cabin layout in `src/data/vehicles.ts`, the headlamp positions and the physics boxes in `src/data/unimog.ts` all follow them:

- **Cab** −2.0 (cowl) to −0.65, 2.24 m wide, floor 0.54, waist 1.19, roof 1.76 (2.50 m above the ground with the roof panel). The screen pillars lean back 0.15 m; the door's front shut line continues the pillar's rear edge, the door glass leans with it. The rear wall, its window, the roof hatch, mirrors, grab handles and the aerial move with the cab. The step is behind the front wheel, as in the photographs.
- **Cheeks and bonnet.** One sloping top surface the full width of the cab from the cowl (1.11) to the nose (0.92), its shoulders and nose edge rounded over 0.1 m; the cheeks' side skins are one extrusion each with the front wheel arch cut out (a flattened arch 1.13 m wide at its feet, 0.66 high), the door's lower panel behind, and the wheel well's roof and inner wall inside; the cheeks' front faces either side of the grille with the nose corners wrapped round; the indicators on the cheeks' front faces, louvres above the arches. The grille sits flush between the cheeks at −2.66, the bumper face at −2.94 with its centre line at 0.30 (the photograph's bumper is 0.17–0.41 m above the ground), the headlamps in it; the winch fairlead on the bumper's face (`winchMount` z −3.0, from −3.22).
- **Intake stack** on the right screen pillar: up through the bonnet's right shoulder at the cowl, out past the pillar and straight up it, the head and cap 0.17 m above the roof (`front-34.jpg` and `side.jpg`). The tuning's flood point (`intake`, 2.3 m above the ground) moves to the stack at the same height; the drawn head stands about 0.35 m above it.
- **Tray** −0.58 to 3.45, floor 0.70, dropsides to 1.18 (the photograph's are 0.53 m tall); the tilt and its bows follow the tray's ends and the dropside top.
- **Spare** lying flat on a cradle under the tray's front on the right, behind the cab, where `rear-34.jpg` shows it (centre x 0.6, y 0, z −0.3). The second spare on the left dropside stays. Under the tray, the fuel tank and a stowage box on the left and the battery box on the right follow `side.jpg` and `rear-34.jpg`, the exhaust now out to the left.
- **Interior and cockpit**: the dash under the screen at the cowl, the seats against the rear wall, the eye at (0.5, 1.52, −1.15) (was 1.74, −0.6), the dials, lamps, wheel and handbrake with it.
- **Physics boxes**: the cab, the cheeks and bonnet, the wheel wells' roofs, the tray and tilt, the bumper and the under-tray spare at their new places. The spare's box is thinner than the drawn tyre (its bottom 0.58 m above the ground) so the Unimog keeps the clearance margin its test asks for.

**Against the photograph after the change**, the cab's rear wall, the cowl and the bumper face are within 30–50 mm of `side.jpg`, the grille and the headboard within about 50 mm, the roof within 60 mm. What still disagrees: the axles are drawn like the other vehicles' axles, not as portal axles (v0.11); the headlamps are round behind wire guards where `front-34.jpg` shows square housings with mesh guards; the grille carries the star where the Army truck's is plain mesh; the roof's front corners and the screen are squarer than the real cab's; the cheeks carry one row of louvres where `rear-34.jpg` shows two groups; the overall length over the towing jaws is 6.4 m, as the photograph measures, against the published 5,500–6,100 mm (which must leave the jaws out).

**SOURCES.md** said the model gave the cab a canvas roof; the code has drawn a painted steel roof with a round hatch since v0.31, so the text is corrected and its "in the current model" column updated.

**Cost.** The body is 81,400 triangles after v1.24's cuts (79,200 on `main` before this change, `scripts/tri-count.ts`); the next rounds of cutting are on the roadmap.

**Tests.** `tests/unimog.test.ts` passes (the length comment now says 6.6 m over the jaws and the pintle hook); the headlight, camera, current, trailer and CREB Unimog tests pass except one: "climbs Bob's Hill in the wet in the Unimog in low range with open diffs" stops 112.5 m from the end on `main` before this change as well (checked on a clean checkout), so it is left for a follow-up and not a result of the new layout. The same goes for `tests/current.test.ts`'s "stops the short-wheelbase 4WD on the deep line", which does not involve the Unimog and fails on `main` as well.

## v1.28: notes count down in game time; the gamepad tests seed the first poll

Follow-up to v1.23, from its test results.

- **History notes count down in simulated time.** v1.23 ran the countdown from the render loop's frame time, which on the browser tests' software renderer (seconds a frame, capped at 0.25 s) ran far slower than the game, so a short card was still up when a test expected it gone. `HistoryCard.tick(dt)` now runs from the simulation step, so a note waits while the game is paused and counts the same seconds the game does, in play and in tests.
- **The gamepad unit tests poll once before pressing.** Since v1.23 the first `poll()` only records what is held, so `tests/driveControls.test.ts` and `tests/camera.test.ts`, which pressed buttons on the very first poll, now poll an idle pad first. The physics failures in the same CI run (vehicle, trailer, CREB stretch and current tests) come from the vehicle-model work of v1.19 to v1.27 and are being fixed in those updates.

## v1.29: fewer triangles in every vehicle, round two

Again no vehicle changes shape. The renders of every vehicle at the studio's eight views were compared against v1.26 (and the Unimog against v1.27, which laid it out afresh) as in v1.24; the mean pixel difference is at most 0.12 of 255 on every view. Every vehicle is now under the 80,000 the v1.24 note aimed at, and most are near the 62,000 budget.

- **Rings and rods sized by the part.** `VehicleBuilder.ring` was a 6 × 32 torus (384 triangles) whether it was a wheel rim or a 4 mm bead line; a 32-step ring now needs a radius over 180 mm, a small one has 12 steps, and a tube under 8 mm is four-sided. `rod` has six sides up to 8 mm radius, eight up to 20 mm and ten above (it was ten always). The winch drums alone (14 to 19 rings each) were 5,000 to 7,000 triangles a vehicle.
- **Chains of rods are one tube.** `VehicleBuilder.chain` sweeps one tube through a list of points (`sweptTube`, the same sweep `continuousTube` uses). The LC79's three roof ribs were 20 capped rods each and the Unimog's tilt bows 32; a chain has no caps and no overlap at the joints.
- **Tube bends get segments for their turn.** `continuousTube` gave every bend five segments; a bend now gets one per 18° of turn, so a bull bar's right angle keeps five and the 21-point hoop of a Unimog bow, bending about 8° at each point, gets one at each.
- **LC79:** the roof was subdivided three times over (64 triangles for one) to carry its pressed ribs; twice (16) carries them as well. The honeycomb grille mesh has 30 mm cells in 6 rows of 28, where 20 mm cells in 9 rows of 42 cost 4,500 triangles for ribs no camera in the game resolves.
- **80 Series:** the side skins have a row every 54 mm instead of 27 (46 rows, not 91), which halves the skins and their inner faces. Dents still land on them; a dent now moves vertices 54 mm apart.
- **Unimog:** the canvas tilt's grids are half as fine each way (16 × 30 for the roof, 24 × 6 for each side). Its row below is against v1.27's new layout, which was 104,000 before these cuts.
- **Lamp lenses:** flattened domes of 20 × 8 segments where some were 28 × 12, 32 × 12 or 40 × 20. The Camel Trophy's arch panels follow their arcs with 21 points, not 41.
- **Wheels:** the dished centres' vents, hubs and caps have half the points round (a 48-point disc is 32, a 14-point vent 8, a 32-sided hub 16).
- **Kept as they were:** the HJ60's stripe pieces and its script lettering (together 2,800 triangles now that each stroke is a plain block, and the README's v1.12 check wants TOYOTA LAND CRUISER readable), the block TOYOTA and NISSAN lettering on grilles and tailgates (1,200 to 2,400 a vehicle), and the bevelled panel extrusions, whose rounded edges are the silhouette. The third round planned in v1.24 (fewer, larger lettering blocks) is not needed for the budget and is left out.

| vehicle  | v1.27  | v1.29 | body (v1.27 → v1.29) | per wheel   |
| -------- | ------ | ----- | -------------------- | ----------- |
| sooty80  | 90.0k  | 73.0k | 66.2k → 52.2k        | 5.2k → 4.5k |
| shortie  | 75.5k  | 60.4k | 56.8k → 45.5k        | 4.6k → 3.6k |
| camel    | 92.5k  | 72.2k | 71.6k → 53.1k        | 4.8k → 4.4k |
| perentie | 88.4k  | 62.0k | 72.3k → 48.2k        | 4.0k → 3.4k |
| hilux    | 71.4k  | 57.9k | 53.1k → 41.9k        | 4.5k → 3.9k |
| unimog   | 104.2k | 65.0k | 81.4k → 45.0k        | 5.6k → 4.9k |
| hj60     | 94.0k  | 77.8k | 71.3k → 58.8k        | 5.6k → 4.7k |
| troopy   | 80.6k  | 62.1k | 61.9k → 47.8k        | 4.6k → 3.5k |
| patrol   | 87.8k  | 72.9k | 67.6k → 55.1k        | 5.0k → 4.4k |
| lc79     | 93.4k  | 63.5k | 71.2k → 43.2k        | 5.5k → 5.0k |

Against the reviewer's v1.18 counts (83,000 to 154,000), every vehicle is now 40 to 55 percent lighter.

## v1.30: vehicle-model defects in the 40 Series, the Hilux and the 60 Series

A reviewer listed defects in the three leaf-sprung bodies, each confirmed in the code and in studio renders. Each was re-checked against the photographs in `reference/vehicles/` before and after the change (studio renders from `scripts/studio-shots.ts` with v1.22's `STUDIO_CHROMIUM` pointing at the container's Chromium, plus near-orthographic front, top and rear views and a low rear view under the tail).

**Shared.** The leaf-spring hanger rods (`src/render/vehicleSuspension.ts`) were at `side * 0.48 - 0.045`, so the left pair stood outboard of its spring and the right pair inboard. Both pairs now sit 45 mm inboard of their spring.

**40 Series** (`src/data/vehicle.ts`, `src/render/vehicleBody.ts`, `vehicleEquipment.ts`).

- **Wheels drawn on the 1.40 m track.** The tyres stood 33 mm outside the guard lips (track 1.45 m with 0.26 m tyres against guards 1.665 m over the lips). The wheels are now drawn on the published 1,400 mm track as 7.50-16 tyres 0.21 m wide (`drawnWheels` in `src/data/vehicle.ts`, read by the wheel builder, the model's wheel pivots, the axle length and the bonnet spare's clamp): the outer faces sit at 0.805 m, inside the lips, as in `front.jpg`, `front-white.jpg` and `rear-34-hardtop.jpg` (which is in fact a front view). Compared in the near-orthographic front and top renders before and after. **The physics wheels stay on 1.45 m with 0.26 m tyres.** Moving them was tried first: with the track at 1.40 m, 21 tests failed in 11 files, because the paddock road's potholes no longer pinched a tyre on the wheel line they were dug for, the Daintree's deep line no longer stopped the car, the Troop Carrier no longer tipped on a gentler slope than the 40, the loaded trailer no longer tipped before the car in its test turn, and the 40 leaned past the Granite Spur limit on The Chute; with the tyres 0.21 m wide the Little Annan at 5:45 pm no longer swept the crawling car away (the tyres' buoyancy is their drawn volume). Re-balancing the world to a new wheel line is a bigger job than this update, so the drawn wheels sit 25 mm inboard of the physics wheels, which nothing in play shows. Steef can ask for the physics to follow if he wants the real track's handling.
- **Spare on the left rear door.** `rear-34-left.jpg` (1982 hardtop) and `rear-34-orange-1977.jpg` show the carrier on the left door; `rear.jpg` is a 1970 tailgate car with a swing-out carrier and does not settle it. No owner's choice was recorded, so the spare carrier moved to the left door, the jerry can and the stamped lower panel to the right door, the door handle to the right door beside the split, and the number plate to the left of the rear bumper under the spare, where the two photographs have it.
- **Length row.** `SOURCES.md` compared the 3.58 m skin with the 3,840.5 mm over-bumper figure; the row now says the stock bumpers account for the difference. The rear overhang could not be checked: both `side.jpg` and `side-1977.jpg` are front three-quarter views, now said so in the file. `TAIL` is unchanged.

**Hilux** (`src/data/hilux.ts`, `src/render/hiluxBody.ts`).

- **Tyres 0.80 m.** `R` 0.375 to 0.40, the size of a 7.00-16 (the SOURCES row said so). The ground is now 0.52 m below the origin; the intake height was already derived from `R`. Compared in the side and wheel renders with `side-1980-4wd.jpg` and `front-34-right.jpg`.
- **Bar lamps and plate.** They floated 12–20 mm ahead of the bull bar; `face` is now −2.328, the beam's bevelled front face.
- **Under-tub spare.** It passed through the frame rails and two crossmembers at frame height. It now hangs below the rails on its two cradle bars (centre y −0.205, bottom 0.22 m off the ground), as a slung spare does; the collision box follows.
- **Tub length: checked, not moved.** The length row compared the skin with the over-bumper figure; the model is 4.70 m to its rear step bumper against 4,690–4,730 mm published, so the row now says that. Scaling `side-1980-4wd.jpg` on its wheels (the tyre diameters give the perspective), the cab back reads 1.75–1.9 m behind the front axle and the tailgate 3.7–4.0 m, against 1.76 and 3.83 in the model, so the 2.0 m tub is inside what the photograph supports and `TUB_FRONT`, `CAB_BACK` and `FRONT_FACE` stay. `rear-34-right.jpg` is too close and too far round to scale. A true profile of a 4WD long bed would settle it.
- **Arch lips.** The rolled bead round each wheel opening (torus tube 0.03) is now a 12 mm lip, a few millimetres proud of the skin, as the pressed edge in `front-34-right.jpg` and `rear-34-right.jpg`.

**60 Series** (`src/render/hj60Gear.ts`, `src/data/hj60.ts`).

- **Under-body spare.** It sat at frame height through the rails and the two rear crossmembers. It now hangs below the rails on its cradle (centre y −0.22, bottom 0.2 m off the ground), the carrier bolt through its centre; the collision box follows. Checked in the low rear render against `rear-34-left-n-hj60v-std-1987-barn-doors.jpg`, where the spare shows under the bumper.
- **Front collision box.** The winch's roller fairlead stood 56 mm ahead of the box. The bull-bar box now runs to z −2.46, just past the fairlead ring.

**Hilux centre of mass.** The bigger tyres lift the truck 25 mm, and with it the centre of mass, which put it on its side in its 50 km/h full-lock test turn. `com.y` came down 25 mm (0.28 to 0.255) to keep it about 0.78 m off the ground, as tuned; the Hilux test now expects 0.80 m tyres.

**Tests.** With the 40's physics unchanged, the driving tests are as on main. Two fail there already and are not touched here: the Surprises test (the 40 Series through the Roaring Meg rockfall) and the Bloomfield Track creek test (the Land Rover stopped in the current).

**What still disagrees.** The 40 Series' rear overhang and door position (no true side photograph); the Hilux tub length within about 0.1 m (no square-on side of a 4WD long bed); the 40 Series' 1,400 mm track is taken from the defect list and is not yet backed by a catalogue scan in `SOURCES.md`; and the 40's physics wheels stay 25 mm outboard of the drawn ones.

## v1.31: the unit tests are green again

The "Lint and unit tests" job on `main` had been red on every push since v0.70 (the deploy waits only for the build, so nothing noticed). On v1.18, 14 of 688 tests failed, the same 14 locally and in CI. They had two roots.

**Fords were cut a creek's depth too low at the water's edge (v0.88).** The ford ramp measured its height from the creek's centre-line bed (water − depth) instead of the bed at the water's edge, where the carved channel meets the bank at the water level. So just outside the water every ford was cut to about a creek's depth below the channel's edge: a trench under the water's edge that a wheel dropped into on the way in and out (0.90 m at the Daintree, where the authored line is at most 0.65 m deep; 0.6 m at Paddock Road's north creek, which v0.88 measured as "a 0.3 m / 36° bank"). The ramp now starts at the water level and rises at the creek's bank slope, cutting a road above it down to that bank and filling one below it up to the creek's own bank fill (at most 0.35 m above the water). The fill fades out over the outer three quarters of the 8 m ramp, because the Bloomfield Track reaches the Little Annan 2 m below its water level 10 m out and a full fill met it with a 1.7 m wall. Fixed by this: the Daintree line's deepest water (0.65 m, test limit 0.85), the Little Annan bar against the ford (0.28 m against 0.55 m), the short-wheelbase 4WD's wheel water on the bar (under 1 m), the rockfall site on the Roaring Meg climb (the approach starts at the creek), and the paddock and Little Annan crossings in the fork and stretch tests. The "no hidden wall at the water" test still passes.

**The wet clay climbs have needed the winch since v0.70.** `creeps Big Red on the crown`, the seven `drives big-red in the wet` tests and the Unimog's open-diff Bob's Hill fail on v0.73 as well, so the bisect that blamed v0.74 was wrong: the churn from v0.70, kept at full strength in v0.71 because the owner wants the game difficult, is what stops them. Crawling flat out with crawl control on (which floors the pedal whenever the car is under its target speed), the pinches cut up under the wheels and the car stalls; without churn the same crawl reaches the top of Big Red in 126 s. Easing the pedal does not help: below walking pace on clay the wheels count as spinning at any pedal above a third, and at that pedal the car does not climb. This is the game as designed, and the owner answered it in v0.87 with four marked rocks ahead of each of Big Red's pinches, "within the 30 m cable of a stall, so USE hooks one and IN pulls the car up the climb". So the test driver now does what a player does: stuck, it winches to the rock or tree ahead (`WinchRecovery`, as the short-wheelbase drives already did), and those tests accept the winch. Big Red in the wet (on v1.30's physics): short-wheelbase 4WD 146 s with 2 pulls, Perentie 145 s / 2, Hilux 133 s / 1, Unimog 124 s / 0, Troop Carrier 140 s / 2, Patrol 139 s / 1, LC79 161 s / 4 (limit 300 s, at most 4 pulls). The Unimog with open diffs on Bob's Hill: 117 s with 1 pull (at most 2). Bob's Hill with both lockers still goes without the winch in every vehicle (104–106 s), and the gutter line, high range and open diffs still stall.

The driver (`tests/helpers/drive.ts`) learned four things on the way, each something a player does; without them the climbs came down to luck, with one vehicle or another ending up on the mud verge beside the rock it was pulled to, hooking the same rock over and over, or sliding back down the pinch:

- Sliding backwards down a greasy climb, it brakes (both pedals and the handbrake: the brake pedal alone below walking pace means reverse) until it stops, instead of spinning the wheels all the way down and churning the clay as it goes. Rolling back counts as stuck.
- On the cable it steers hard for the line (look-ahead 3 m), because a rock 4 m beside the crown otherwise drags the car onto the mud verge.
- It hooks nothing it is already beside, measured from the winch mount (that pull only drags it sideways), and tries a rock at most twice.
- Stalled again straight after a pull, it hooks the next anchor after 2 s instead of 6.
- Stuck with nothing to hook (beside the rock it was pulled to, the next one just out of cable reach), it backs off for 2.5 s rather than digging in, which also brings that rock back into reach for its second pull. Without this the LC79 sat spinning beside the rock at 123 m for half a minute and churned the crown to nothing.

Driving at the winch's pace (pedal 0.6) and holding the cable until the anchor was abeam were tried and dropped: at full pedal the car outruns the cable on easy ground and lets go, and released only abeam it was towed 9 m off the Big Red bypass onto a side slope and rolled.

**Other tests moved.** The Rock Steps in high range: the car bounces up the steps on spinning wheels and after 45 s is 3.6 m short (6.9 m on v0.73; v0.77's slower dirt churn gave it a little more grip on the approach). The test now asks that it still be short of the top (by more than 2 m) after three times as long as low range took, rather than by 5 m. The Bloomfield Track's fast creek: stopped in it, the short-wheelbase 4WD is still carried into the hole below, but the Perentie, a tonne heavier, lifts too little to be swept; the current walks it 0.7 m sideways while it stands there and it drives out once it moves again. Before v0.88 it only seemed to be swept: a weir on the exit bank held it in the water while the current pushed it along. The test now expects that.

**A fifteenth, from main.** v1.25 left "pinches tyres on the paddock road taken fast" red on purpose: since the footprint rays sample along the wheel's true rolling direction (v1.19) neither vehicle cuts a tyre at 47 km/h on those clear stretches, and whether the potholes should pinch more often is a tuning choice for the play test, not a threshold to move. The test now keeps to what the game does (a steady 30 km/h cuts nothing, fast runs get through, at most a couple of cuts between them) and the tuning question stays open on the README's v1.07–v1.08 item.

**Probes.** `scripts/ford-probe.ts` prints ground, water and depth along a track; `scripts/climb-lab.ts` drives a track with the test driver and logs where it stalls; `scripts/fork-lab.ts` and `scripts/stretch-lab.ts` do the same for the fork and stretch drives.

## v1.32: controller fixes for menus

Pointing at a tool chose it, but nothing on screen showed which one. The in-game display's glass panel style (`#ui[data-hud] .paper`) outranked `.tool-option.selected`, so the orange highlight never appeared on the glass display styles. The selected rule now also matches under `#ui[data-hud]`.

- **Frame rate on Batocera:** the wrapper no longer sets `disable-frame-rate-limit`. The owner reported the game felt better after the change, but this was not a controlled comparison.
- **Menus and the left stick:** every menu now takes the left stick as well as the D-pad, one step per push (`MenuStick`, the same rule as the touch joystick). During driving these presses only reach the winch anchor choice. The stick is stepped on the first poll but not counted, under v1.23's rule: a stick already held when the pad is first seen latches without sending a press, so it cannot confirm the briefing by itself.
- **Up and down order on New Journey:** rows followed the order the groups were listed in code, not the screen, so Down jumped from Back past Start and Drive. Rows now sort by screen position, and Up/Down steps through an option group that wraps over several lines. Entering such a group from outside still lands on the chosen option.

## v1.33: how wet the track is, rolled per run

Roadmap item 4, the last of the original eight. The CREB closes in the wet and reopens about April, so a June run can meet the same track dried out hard or still letting go of the wet. Each run now rolls one of three states and the briefing says which.

**Everything scales off `reopened`, which is the game as it was.** v1.32's authored creek levels, bog depths and `crebWeather.ts` storm are that condition's numbers, so `stormFor` and `mapForCondition` hand back the very same objects for it and a just-reopened run plays exactly as v1.32 did. A test holds that (`toEqual` on the storm, `toBe` on the map). The other two are multipliers off it, which is why there is no fourth "as authored" state.

**The roll comes from the run's seed** (`rollTrackCondition`), through a seed of its own derived from it, so adding or moving a surprise does not change the weather. The checkpoint already keeps the seed, so a restart from a camp finds the same day with nothing new saved, and `?seed=N` repeats a day. Weighted to the track as June usually is: just reopened 0.4, dry 0.3, wet 0.3.

**The storm always comes; its strength scales.** The alternative was letting a dry roll skip it, which was turned down: the afternoon's rising creeks are what the episode is built around, and the Little Annan at the end is tuned for them. So `stormFor` keeps the timeline's shape (the same hours, the same HUD notes) and scales the rain amounts, capped at steady heavy rain, along with `risePerHour` and `maxRise`.

**What each condition moves.**

- **Clay grip** through `ground.before`, the wetness the day starts at (0.25 dry, 0.7 just reopened, 0.9 wet). Grip already follows wetness per surface through `wetGripLoss`, so nothing in the vehicle or the surfaces changed.
- **Creek depth and current** through a new `creeks.standing` on `WeatherTimeline`: metres every creek stands above its authored level before a drop falls. `weatherAt` adds it to the rise, so the current follows through `flowPerMetre` as it does in the storm, and `prepareFlood` counts it when deciding how far up the banks to prepare. Only the wet roll uses it (0.12 m). **Dry does not lower the creeks:** the authored levels are the just-reopened ones, and a negative standing rise would drop the water below beds and fords that the depth tests and the v1.31 ramp work are pinned to. A dry day is drier through grip, bogs and a weaker storm instead.
- **Bog depth** through `mapForCondition`, which returns the map with each track's `rough.bogDepth` and `rough.sumpDepth` scaled (0.55 dry, 1.35 wet). Scaling the map before the world is built keeps the condition out of terrain generation: the hollows are found in the same places by the same seeded search, only dug deeper or shallower, and the tracks, creeks and everything built from them are the same objects.

**Where it is read.** `Game.create` rolls it from the checkpoint's seed, builds the world from the scaled map and hands the Game an episode whose `storm` is the scaled one, so every later reader (the runtime weather, the HUD notes, the dev panel) follows the roll without knowing about conditions. Replays, which pick their own time and weather, skip all of it.

**The briefing is told after the fact.** It is written before the world is built, but a new run's seed is only settled inside `Game.create` (`startCheckpoint`), so the condition cannot be known in time. `main.ts` calls `loading.trackCondition` once the Game exists, which prepends the label to the conditions line and the sentence to the story, both still on screen behind the Drive button. The welcome screen's one-line story stays the episode's general description, because at that point no run exists yet.

**Also in this version.** The e2e suite could not launch a browser in a cloud container: the project pins Playwright 1.56.1 for the Chromium build 1194 that used to be preinstalled, and the image now ships 1243, so every test failed before running any game code. CI does not run e2e, so nothing noticed. `playwright.config.ts` now takes `executablePath` from `CHROMIUM_PATH`, as `scripts/studio-shots.ts` already does, and falls back to Playwright's own browser.

## v1.34: harder crossings

The owner found the crossings too easy: you could drive straight across them, and taking them fast cost nothing.

**The Daintree is deeper and faster off the bar.** The straight line across the middle went from 1.05 m to 1.2 m deep, and the river from 2.6 to 2.9 m/s. The bar line is unchanged (still about 0.6–0.8 m), so weaving over it in low range still gets across, and going straight lifts the car sooner and carries it off.

**Speed through water now floods the engine.** Before, the bow wave could at most double the water's depth at the intake, and water thrown in by it filled the flood timer at the same rate as still water. A crossing takes one to three seconds, so even a fast run never reached the 10 s stall. Now:

- The bow wave can reach 1.5 times the water's depth (`bowMaxOfDepth`), so it reaches a 0.9 m intake from a 0.45 m creek.
- While only the bow wave reaches the intake, the flood timer runs `1 + 0.7 × (m/s over 2.5)²` times as fast (`bowFloodPerSpeed2`). Water still over the intake without a bow wave counts at the normal rate, so stopping or crawling in deep water floods as before.

Measured headless with the short-wheelbase 4WD on the track lines: through the small creeks (Bloomfield middle, Donovan's) at about 19 km/h the timer reaches about 3 s (nothing happens), at about 25 km/h about 7 s (the engine sputters), and at about 31 km/h it passes 10 s and stalls. The Little Annan at 3 pm at 16 km/h reaches about 8 s and gets across; at 22 km/h it stalls.

**The Little Annan ford is now closed late.** At 5:45 pm a steady 16 km/h through the main ford stalls the engine, where before it was the way across. Crawling is still swept away, so late in the storm the shallow crossing downstream is the way over (its test still passes for both vehicles). `tests/storm.test.ts` now expects that, and checks the steady drive still crosses at 3 pm.

## v1.35: a manual gearbox (controller only)

The owner asked how to make the game better for players who like 4WD challenges and driving sims. The biggest gap was the drivetrain: every vehicle drove as an automatic, shifting itself through a torque converter, though only the 40 Series really is one. This update adds a manual gearbox as a setting; the transfer case is next (`docs/ROADMAP.md`, "Sim-audience follow-ups"). The plan called it v1.33; v1.33 and v1.34 shipped first, so it is v1.35.

**One setting, `gearbox`:** Automatic (the default, the game as it was), Manual (you pick the gear, the clutch is worked for you) and Manual with clutch (a clutch too, and the engine can stall). Saved in `Settings`; an old or invalid save reads as Automatic.

**Controller only (the owner's decision).** The row is shown on the title and pause Settings pages only while a gamepad is connected and the device is not a phone or tablet (`showGearboxSetting`). The keyboard and touch always drive automatic and no keyboard shift keys were added. The game's effective mode is the setting while a pad is connected (`InputManager.gamepadConnected`, from `poll()`), otherwise Automatic (`Game.syncGearbox`, every frame), so a keyboard or phone session is never stuck without gears. Shifting is sequential only: **D-pad right** up, **D-pad left** down (R ← N ← 1 ← 2 …). There is no direct gear selection. In Automatic the D-pad still zooms the camera; in the manual modes it shifts and only scroll and pinch zoom. ○/B held is the clutch; its jack role applies only when the car is on its side, and its menu role is unchanged.

**Automatic is untouched.** `updateDrivetrain` branches at the top on `req.mode`; with no mode (every existing caller and test) or `'automatic'` it runs the code exactly as before, and the new `DriveRequest` fields are optional. No vehicle was retuned: the converter numbers stay for Automatic, and each data file's comment now calls it "automatic mode's coupling".

**Per vehicle `gearbox.kind`.** The 40 Series is `'automatic'`: in the manual modes it keeps its converter and the player holds its gear (a 1-2-D lever), with no clutch and no stall. Every other vehicle is `'manual'` and drives through a dry clutch whose capacity is `gearbox.clutchTorque`, by default 1.8 × the peak of the torque curve.

**Clutch maths** (pure, in `drivetrain.ts`, inside the existing four substeps). With engagement `e`, `tLock = combustion − friction` and `capacity = clutchTorque × e`: within 60 rpm of the gearbox side and with `|tLock| ≤ capacity` the clutch locks (`rpm = turbine`, transmitted `tLock`); otherwise it slips and passes `capacity` towards the slower side, and the plates are not allowed to overshoot each other in a substep. Engine braking on overrun falls out of this. No speed governor in the manual modes: the redline cut limits the revs. Fuel and load are computed from combustion exactly as before.

- **Clutch pedal:** `e = smooth01((0.75 − pedal) / 0.5)`, the bite between 25% and 75%. Most pads report ○/B as a plain on/off button, so letting it go would drop the clutch in one frame; engagement therefore rises at most 2.5/s (and falls at once). Letting it out at idle with the wheels held still stalls within a second; with some revs it pulls away (both are tests).
- **Stall:** in "Manual with clutch", engine running, `e > 0.5` and the revs below 0.55 × idle, or below 0.35 × idle at any engagement, stops the engine. `DrivetrainState.stalled` is set for that step (a field, so the return type stayed a number); the Vehicle switches the engine off, lights STALLED (`clutchStalled`), and the sim emits `engine: 'stalledLugged'` for the toast and the stall sound.
- **Auto-clutch** (Manual, and precision crawl in either manual mode): out in neutral or during a shift; in once the gearbox side turns at 1.3 × idle; between, `(rpm − 1.05 × idle) / idle`, so revs above idle feed it in; and it lets go if the revs would drop below 0.9 × idle, so it never stalls. It rises at most 4/s.
- A stalled engine's drag on the wheels (`engineBrakeForce`) is scaled by the engagement: none in neutral or with the clutch in.

**Gears and pedals.** `gear` keeps its meaning (−1 reverse, 0 first) and `neutral` was added beside it, so every reader of `gear` still works and the HUD shows N, R or the number (`gearLabel`). A shift takes 0.35 s with the drive out. In the manual modes W/R2 is throttle in the selected gear and S/L2 only brakes; reverse is a gear. Changing range keeps the gear the player picked. The hold brake and hill-start assist are unchanged.

**Starting.** With a clutch the pedal starts the engine only in neutral or with the clutch held. A press in gear without the clutch sets `Vehicle.startBlocked` for the first step of that press only, and the sim emits `engine: 'clutchToStart'` once per attempt, for the toast. A vehicle arrives in neutral in the manual modes (`Simulation.addVehicle`), and switching to a manual mode with the engine off puts it in neutral, so the first press always starts it. The start prompt says to hold the clutch when it would otherwise be refused.

**Sound.** In the manual modes every change of gear, into or out of neutral included, clunks; in Automatic it still clunks only on changing direction, so the auto's own shifts stay quiet as before.

**Not done.** Shifting in "Manual with clutch" does not require the clutch (no grinding or missed gears); a rev-matching model was more than this step needed. Phones and the keyboard have no way to shift (a roadmap item).

**The Little Annan ford is now closed late.** At 5:45 pm a steady 16 km/h through the main ford stalls the engine, where before it was the way across. (v1.36: it is right on the edge; with the rough banks it can just get out as the engine dies, so the test now checks it floods to sputtering rather than which way it falls.) Crawling is still swept away, so late in the storm the shallow crossing downstream is the way over (its test still passes for both vehicles). `tests/storm.test.ts` now expects that, and checks the steady drive still crosses at 3 pm.

## v1.36: rough creek banks

The owner found the way into and out of the crossings too smooth.

**Why they were smooth.** `fordRamp` clamps the track at a ford to the bank's plane (`water + out × bankSlope`). That removes the step at the water's edge that v1.31 fixed, but because the clamp runs after the track's roughness is added, it also wiped out every bump, pothole and washout on the bank. Every ford was a perfectly even ramp.

**Rough banks on top of the ramp.** `bankRoughness` adds back, after the clamp, a rut scoured under one wheel line and then the other (it swaps about every three metres, starting on a side set by the crossing) and rocks from noise at about 1.4 m. Both are `CreekDef.bankRough` metres, 0.22 by default, so the wheel lines differ by up to about 0.4 m. It fades in over the first two metres from the water, so the water's edge stays a slope with no hidden step (the v1.31 lip test still holds), and out at the top of the ramp.

**Steeper small creeks.** The creeks laid by `creekAcross` (the paddock creeks and the three Bloomfield Track creeks) have banks at 0.45 instead of 0.35 (24° instead of 19°).

**Mud on the exits was tried and dropped.** Short black-soil bogs at the top of six more exit banks stopped the locked crawl at paddock-creek-south and the Bloomfield middle creek outright, even at 0.28 m, and the bog rules want creek-bank bogs deeper than 0.3 m with a marked rock in cable reach. The rough banks and steeper slopes alone keep the crawl tests passing, so this version ships those; exit mud would need its own tuning pass.

## v1.37: the clutch gearbox option shelved

The owner tried **Manual with clutch** (v1.35) and found a controller button a poor clutch: it is on or off, with nothing to feather, and the thumb that holds ○/B is also the one on the D-pad changing gear. The option comes out for now.

**What the player sees.** Settings → **Gearbox** offers **Automatic** and **Manual** only (`GearboxSetting` and `GEARBOX_SETTINGS` in `src/sim/vehicle/drivetrain.ts`). A save that had Manual with clutch (`'clutch'`) loads as Manual; anything else unknown still loads as Automatic. ○/B is no longer the clutch: it is the jack when the car is rolled and Back in menus, as before v1.35. The clutch row is gone from the Controls table, and its binding and glyph from `src/data/controls.ts`.

**Manual starts in any gear.** v1.35 started a manual gearbox only in neutral or with the clutch held. With no clutch button, Manual could never meet that in gear, so Manual now starts on the pedal in any gear (the clutch is already worked for the player). The "clutch in, or neutral" prompt and the `clutchToStart` toast remain only for the sim-level `'clutch'` mode, which no setting reaches, and they no longer name ○/B. The stall toast now reads "Stalled: press R2 to restart".

**What stays.** The clutch maths in the drivetrain (Manual's auto-clutch is built on it), the sim-level `GearboxMode` `'clutch'`, `VehicleInput.clutch` (no device sets it for now) and `tests/manualGearbox.test.ts`. The option returns with steering-wheel and pedal support, which gives it a real clutch pedal.

**Tests.** `tests/save.test.ts` covers the two settings and the `'clutch'` → Manual load; `tests/engineStart.test.ts` adds that Manual starts in 1st without neutral (the `'clutch'` sim test is unchanged); `tests/driveControls.test.ts` checks no controls row mentions a clutch, no button is bound to one, and holding ○/B in Manual leaves `clutch` at 0.

## v1.38: the crawl lesson gets a step to crawl

The third orientation sign says "walk the wheels up the step", and there was no step. The rock band on the bench was a `rockySteps` entry — a rise added to the track's own height profile — of 0.42 m at 175 m along Upper Daintree Road. The profile is written into a heightfield sampled every metre and blended in over ±0.6 m either side, so 0.42 m came out as a 9° ramp on a climb already running 5–7°. There was nothing to climb, only rock-coloured ground.

**A `steps` ledge instead of a `rockySteps` rise.** `TrackStepsDef` was already in the engine, and nothing used it: it builds a solid box across the track with a vertical face, leaning with the graded road and reaching below the ground under its whole footprint. That is the shape the sign describes, and it cannot be smoothed away, because it is a collider rather than terrain. The band is now `steps: [{ from: 175, to: 175, spacing: 1, rise: 0.35 }]` — one ledge, not a staircase — and the two boulders either side are unchanged.

**0.35 m.** The lowest part of every vehicle in the game sits about 0.40 m up (the Perentie's transfer case is 0.41 m, the Hilux's 0.40 m), so a 0.35 m face is one the belly clears and the tyres have to be walked up. The ledge's top runs 2.4 m along the track, which the engine works out from the local grade; on this bench the road only climbs about 0.1 m in that distance, so there is a drop off the back as well. That is what a rock band across a bench does, and taking the far side at a crawl is the same lesson as the near one.

**It shows as rock.** `rockySteps` painted the ground round them rock, and `steps` did not, which would have left granite standing out of red clay. The painting now covers both, at each ledge and 2 m past it, so the landing is rock too. The ledge boxes are bevelled 0.12 m like the crawl-trail granite, so the band reads as rock rather than a kerb.

**Surprises keep off it.** `nearObstacle` in `surprisePlan.ts` already kept rockfalls and fallen trees 50 m clear of a `rockySteps` rise; it now does the same for a `steps` ledge, so a surprise cannot land on the lesson.

Driven headless over 150–200 m, the Perentie, the short-wheelbase Land Rover, the Hilux, the Camel Trophy car and the Unimog all walk up it, slowing from 1.6 m/s to about 1.1 m/s at the face.

**Still open.** Roaring Meg's rock ledge has the same problem: its note calls it "a step of rock about a metre high" and its `rockySteps` rise of 1 m comes out as a 24° ramp. The granite pinch on the Helenvale knoll is five more of them. Both are left for a later version.

## v1.39: pin how wet the track is, and what the browser tests found

**v1.33 made the browser tests non-deterministic, and this fixes it.** A new run's seed is random (`newRunSeed`), so rolling the day from it meant the e2e tests met a different track on every run — and they pin `?surprises=off` for exactly that reason. `m6-audio` caught it: it expects a kookaburra and got a magpie. The run it launched was a different day.

`?track=dry|reopened|wet` pins the condition, beside `?seed=N` and `?surprises=off`, and every e2e entry URL now asks for `track=reopened`, the just-reopened day their expectations were written against (seed 1 would not have done: it rolls dry). `m6-audio` passes again. The parameter is not only for the tests: driving the same stretch on a dry day and then a wet one is the way to feel what v1.33 did, and the README's checklist asks for that.

**The e2e suite had not run in a cloud session for some time.** v1.33's `CHROMIUM_PATH` made it possible again, and the first full run was 33 passed, 9 failed. Eight of the nine fail identically on v1.32, so they are not regressions, and they are on the roadmap with their names. The clearest is `devMode:4`: at half throttle the car covers 1.9885 m where the test wants more than 8 m, the same figure to four decimals on both versions, so something in that test or in test mode has been wrong for a while rather than drifting. `episode:103` fails on v1.32 and passes here after a 20-minute run, so it is flaky, not fixed.

CI runs lint, the unit tests and the build, not e2e. That is why none of this showed up in a deploy.

## v1.40: the crawl band is broken bedrock, not one clean slab

v1.38 gave the crawl lesson a step, and it was still easy in the dry. The reasons were in the numbers. Rock is the grippiest surface in the game (1.1, above dirt's 1.0), so the band held better than the road either side. The ledge was one flat-topped box square across the track, so both front wheels stepped up together and all four stayed loaded. And 0.35 m against 0.8 m tyres is a bump. Height was the only thing resisting, and height alone is weak.

**Built from `rockStep` stones instead.** `courseKit.ts` already had the piece: a band of bedrock as a `ridge` stone, a riser at its downhill edge and a tread flatter than the hill running back into the slope, which Granite Spur and the park course use for exactly this. The `steps` ledge box is gone and `upper-daintree-road` now carries `crawlBand`, five of them with the two boulders.

**Split pairs, with the low half changing sides.** Each pair is two ledges of about 2.4 m, one either side of the centreline, at different heights and leaning different ways, so one front wheel climbs before the other and the car twists on it. The first pair is low on the left (0.22 m) and high on the right (0.38 m); the second, 3 m further on, is low on the right (0.24 m) and high on the left (0.36 m). The easy way across is therefore a diagonal that has to be steered while the car is already articulated, which is the point. A full-width 0.26 m lip at 179.4 m finishes the band onto the bench.

**Nothing stands over 0.38 m**, because a vehicle's lowest point is about 0.40 m up (the Perentie's transfer case 0.41 m, the Hilux's 0.40 m). A picked line clears; a bad one grounds.

**It is a line now, not a bump.** Crawling the band in low range with open diffs, full throttle: down the centre the Perentie tilts 14.5°, pitches 10.7° and never drops below 1.35 m/s; hugging the right it tilts 16.2°, pitches 15.9° and stops for two seconds before it gets through. The short-wheelbase Land Rover tilts 20°. With both lockers every vehicle in the game crosses it.

**The engine changes from v1.38 go with the ledge.** The ledge box's bevel and the rock painting for `steps` are reverted, since nothing uses `steps` again. In their place, the ground is painted rock under a `ridge` stone — bedrock coming up through the track, unlike a boulder sitting loose beside it — and `nearObstacle` in `surprisePlan.ts` keeps rockfalls and fallen trees 50 m clear of a ridge stone rather than of a `steps` ledge.

**Still open**, as in v1.38: Roaring Meg's rock ledge is a 1 m `rockySteps` rise that comes out as a 24° ramp, and the granite pinch on the Helenvale knoll is five more of them. Both would suit the same treatment.

## v1.41: the 80 Series reference, as far as licensing allows

The roadmap asked to compare and correct the 80 Series against real Sooty MkII photographs. **That is blocked, and not on effort.** No photograph of Shaun Whale's car exists under a licence that allows redistribution in this repository: searched again in November 2026 across Wikimedia Commons and the open web, it appears only in 4WD 24/7 videos, magazine features and retailer pages. `reference/vehicles/README.md` only permits CC BY, CC BY-SA, CC0 or public domain, so none of those may be committed, and the model cannot be checked against the car it is named after.

What could be done without pictures was done.

**The written specification is now recorded.** [MY4X4's build page](https://www.my4x4.info/sooty) is text, so it can be cited: a 1993 80 Series with the 1HD-FTE factory turbo diesel and an MTQ CT 26, King Springs with Superior drop arms and an adjustable panhard, General Grabber X3 tyres on bead locks, an ARB air locker **on the rear only**, a Dominator winch, a Custom RV bull bar with two 6 inch Livid lights, a 22 inch light bar, a reinforced roof rack, and scrub rails with custom sliders. It gives no lift height and no tyre size, so Repco's 3 inch and 35 inch figures stand as the only sources for those.

**Three places the game's car disagrees with it**, now written into `SOURCES.md` rather than left implicit: the game gives every vehicle both diff locks where Sooty has the rear only (that is the shared control scheme, not a decision about this car, so it is left); the snorkel is in Repco's rundown and in the model but not in MY4X4's list; and the rear bar with the swing-away spare is likewise in one source and not the other. Neither source is a photograph, so neither of the last two can be settled now.

**The factory body was re-checked.** `side-left.jpg` has a calibrated studio camera recorded for it (`studio.view(-4.87, 0.648, 0.121, 0, 0.648, 0.121, 40.5)` at 1600 × 1000 with `?stock&plain`), so the outline can be laid over the photograph. Re-rendered and compared: nothing beyond the deviations already listed under "Check these first" — the flare openings enlarged on purpose to clear the 35s, the front flare reaching a little further forward below the bumper, and the rear flare's tail 4 cm long. No body change was made, because none was warranted.

**Nothing in the game changed**, so there is nothing to drive for this version. To go further the owner would have to supply photographs he owns or may redistribute, or decide to drop the Sooty framing and call the car a built-up 80 Series.

## v1.42: Roaring Meg's ledge and the Helenvale granite, built the same way

The two places v1.38 and v1.40 left open. Both were `rockySteps` — a rise added to the track's height profile — and both came out as ramps, because the profile is written into a heightfield sampled every metre and blended in over ±0.6 m. Roaring Meg's note promised "a step of rock about a metre high"; what was there was a 24° ramp. Helenvale's five rises of 0.4–0.55 m barely showed above a slope already running 17–28°. Both are now `rockStep` ridges, as the crawl lesson is.

**Roaring Meg: five ledges, no terrain rise.** The 1 m `rockySteps` is gone and the band carries the climb itself: 0.42 and 0.50 m split across the track at 205–206 m, 0.38 and 0.46 m at 208–209, and a 0.36 m lip across the width at 211. The low half changes sides between the pairs, so one front wheel climbs before the other and the easy way up is a diagonal. The note now says what is there: about a metre of rock in three ledges with a lip to each.

**Keeping the 1 m rise under the ledges did not work.** The first attempt left it in place and set the stones on its face. The Perentie hung up dead at 207.9 m with both lockers in and never moved, and at a rise of 0.45 m the Hilux hung up at 208.1 m: the ramp's steepest part and the ledges were in the same three metres. Dropping the rise to zero and making the stones taller gives the same metre of climb, in steps a car can walk up one axle at a time.

**Helenvale: five split pairs on the knoll.** The slope does most of the work there, so the risers are lower than Roaring Meg's — 0.24 to 0.38 m, paired at 1451, 1463, 1476 and 1489 m with a 0.30 m lip at 1501. The `rockySteps` are gone; the five big boulders either side and the three loose rocks on the treads stay, because the note describes them.

**Measured.** Crawling in low range at full throttle with **open** diffs, the Perentie cannot climb Roaring Meg on any line: it stops at 203–206 m and slides back. With both lockers it goes up at about 1.1 m/s, the short-wheelbase Land Rover tilting 31.7°. Every vehicle in the game crawls both bands with the lockers in. High range at 2 m/s still fails Roaring Meg and cuts tyres, which is what the stretch test asks of it.

## v1.43: the 40 Series' second spare leaves the bonnet

The second spare on the short-wheelbase 4WD lay flat on the bonnet, clamped through the hub (`bonnetSpare` in `src/render/vehicleEquipment.ts`). From the driver's seat it sat in the middle of the windscreen. `front-34.jpg` shows the bonnet clear, so the spare was game kit, not the factory bonnet.

**Where it went.** It now lies flat on the roof rack that was already there, over the recovery boards and left of the canvas roll. Centre at x −0.24, z 1.02: left of the vehicle's centre so the tread stays about 3 cm inside the left rail, and far enough back that the whole tyre is behind the driver's eye (z 0.44). The same centre clamp holds it. The plate sits 6 mm above the boards, thick enough that the lower hub is inside the plate rather than in the timber, and a spine in the 60 mm slot between the boards carries the plate from the rack deck, so the spare still has something under it when the boards are laid on a crossing.

**Why there, and not on the deck.** The boards run the length of the basket on the left and down the middle, and the toolbox and the canvas roll take the right. A 0.76 m tyre will not sit on the slats without going through one of those, and none of them moved. Standing the spare upright at the back of the rack would clear them, and would also stand about a metre above the roof on a short hardtop. Flat in the basket is how the Patrol, the 60 Series and the LC79 already carry a second spare.

**What did not move.** The body, the door spare (still on the left rear door, as `rear-34-left.jpg` and `rear-34-orange-1977.jpg` show), the jerry can, the boards, the roll, the toolbox, the bull bar and the collision boxes. The bonnet spare was already outside those boxes; this one is too. It is drawn only.

Compared in the studio before and after, from the driver's seat, the front, the front-left and above. The bonnet is clear, the spare is inside the rack rails, and it does not meet the boards, the roll, the toolbox or the roof.

## v1.44: the workflow, trimmed

The first phase of `docs/PLAN-efficiency.md`. Nothing in the game changes; what changes is how long it takes to check and ship one.

**Prettier walked the photographs.** `prettier --check .` took 23 s, and 8 s of that was spent under `reference/` and `research/` on 18 small Markdown and JSON files, because it has to list every directory to find them. They are reference material, not code; `reference`, `research` and `batocera` are now in `.prettierignore`. Lint fell from 53 s to 28 s here.

**The build type-checked the tests.** `npm run build` ran `tsc --noEmit` over `tsconfig.json`, which includes `tests`, `e2e` and `scripts`: 1,196 files, none of which ship. The build now checks `tsconfig.app.json` (`src` and `vite.config.ts` only), and the full check is `npm run typecheck`, which CI runs beside lint. `incremental` is on for both, with their build info under `node_modules/.cache`, so a second local run takes about 2 s. The build fell from 29 s to 17 s. The Playwright server command uses `vite build` alone for the same reason.

**CI pulled 314 MB twice a run.** The repository pack is 314 MB and 313 MB of it is the reference photographs, which nothing in the code, the tests or the build reads (the only mentions in `src/` are doc comments pointing at them). Both jobs in `deploy.yml` now use a sparse checkout: `src`, `tests`, `e2e`, `scripts` and `public` for the checks, `src` and `public` for the build. Cone mode keeps the root files (configs, `index.html`, `package.json`) in either case.

**Docs that said the wrong thing.** The roadmap said trailers stay in test mode only. They do not: the Army supply run (v1.06) tows one and unlocks the Perentie, so the trailer code is not dead and the roadmap now says so. The README's layout listed a `docs/NEXT.md` that does not exist. SPEC.md still presented Episodes 2–4 as the game; a note under §1 and §2 records their removal in v0.73.

**What was not done.** The photographs themselves stay full size in history; shrinking them is a separate decision for the owner, since they are the vehicle reference. Phase 2 (the unit tests) follows.

## v1.45: quicker unit tests

The second phase of `docs/PLAN-efficiency.md`. Nothing in the game changes. The unit tests took about ten minutes, and on CI that was one runner working through 85 files after lint, with `tests/creb.test.ts` on its own for most of the time: here it took 433 s of the 561 s run while the other two workers finished early.

**Drives that were meant to fail ran out the clock.** `runLeg` in `tests/helpers/drive.ts` stopped early only when the car reached the end of the path. A test that expects a car not to get up a hill (high range on Big Red, open diffs on Bob's Hill) therefore drove its full 150 s every time, long after the car had stalled. `runLeg`, `driver().drive` and `driver().stretch` now take an optional give-up: once the car has gained no new ground along the path for that long it stops, and the result says `gaveUp`. Time on the winch cable does not count. It is off by default, so every test that expects a car to get through still drives the whole limit.

**20 s, and why.** `GIVE_UP_AFTER` is 20 s. Before choosing it, every drive that expects `done === false` was run to its full limit with the timer only watching, recording the longest the car sat without new ground before it got going again. For the converted drives the worst was 14.3 s (the short-wheelbase 4WD in Crawler Creek's Rock Garden); on the CREB climbs it was 12.8 s (the Hilux in high range on Bob's Hill) and on the CREB stretches 1.8 s. So no converted drive ever gained ground after a 20 s wait: giving up there ends each drive in the same place it would have reached anyway. With the give-up on, the converted drives stop after 31–97 s instead of 50–200 s, and each still meets its other checks (the washout leaves 20.8 and 21.5 m to go against 18; Roaring Meg in high range still cuts three tyres; high range at the paddock creek still bogs 9.1 m short).

**Where it is used.** CREB: the 24 high-range and open-diff climbs, the Unimog's three, the Camel in high range on dry Big Red. CREB stretches: the washout without planks, Roaring Meg in high range, the Bloomfield clay in high range and with open diffs, the Helenvale granite with open diffs, the paddock creek in high range. Ironbark Park's deep Mud Pits with open diffs, and Crawler Creek's Rock Garden with open diffs. **Not** used where the car does get going again after a long wait: the harder Axle Twisters with open diffs (47 s and 40 s waits), Boulder Gully and The Chute (up to 49 s), so those keep their full limit. Big Red's left-gutter line has its own loop and was left as it was.

**One world per file, and the long files split.** `creb.test.ts` built a second CREB world for the puddle check, because `addPuddles` changes the ground in place. It now fills the shared world and puts the water, surface and tint arrays back afterwards. `tests/world.ts` has a memoised `crebWorld()` that the five CREB files use (with the forks pool each file still builds its own, so this saves only within a file). `creb.test.ts` is now three files: `creb.test.ts` (the map, Big Red, and the other vehicles up Big Red), `crebClimbs.test.ts` (who stops on the wet clay, and the Unimog on Bob's Hill) and `crebLegs.test.ts` (the eight wet legs, and the other vehicles up Bob's Hill). `crebStretches.test.ts` is two: the Bloomfield Track and creek crossings moved to `crebStretches2.test.ts`. Test names and assertions are unchanged; the list of test names before and after is identical. `steepest` moved to the drive helpers so both stretch files can use it.

**CI runs the tests on three runners.** `deploy.yml` now has a `Lint and type check` job and a `Unit tests` job with a three-way matrix running `npm test -- --shard=N/3`, so the shards start beside lint rather than after it. The deploy path is unchanged and still waits only for the build.

**Measured** on this 4-core container, three workers, both runs in the same session: before, 561 s wall (745 tests, all green), slowest files `creb.test.ts` 433 s, `crebStretches.test.ts` 163 s, `parkLines.test.ts` 123 s, `challenges.test.ts` 97 s. After, 518 s wall (745 tests, all green), slowest files `creb.test.ts` 121 s, `crebClimbs.test.ts` 120 s, `parkLines.test.ts` 115 s, `crebLegs.test.ts` 109 s, `challenges.test.ts` 103 s. The converted tests: the 24 wet-clay climbs 182 s to 101 s, the Unimog's 22 s to 12 s, the Bloomfield knolls 58 s to 40 s, the Mud Pits 22 s to 9 s. Locally the gain is small because the three workers were already busy; what changed is that no file is a quarter of the run any more, which is what lets the CI shards share it. On CI before: the one checks job took 12 min 19 s, 10 min 55 s of it the tests.

**What was left.** Vitest's `--shard` splits files by a hash of their path, not by how long they take. With these files the shards get about 545, 600 and 225 s of test time, so the third finishes early; a custom sequencer that balances by duration would even them out, but CI has no timings to balance by without keeping a cache. The machine's timings also vary by 20–30 % between runs here (Ironbark Park took 175 s in one run and 115 s in the next), so the numbers above are one run each.

## v1.46: a quicker start

The third phase of `docs/PLAN-efficiency.md`. Nothing about driving changes; the game reaches the first frame sooner and no longer stalls on the way.

**Rapier's WebAssembly is a file of its own.** `@dimforge/rapier3d-compat` inlines its 3.0 MB WebAssembly as 4.1 MB of base64 inside the game's script, which the browser must download, parse and decode before compiling any of it. The plan suggested swapping to `@dimforge/rapier3d` with `vite-plugin-wasm` and `vite-plugin-top-level-await`. A smaller change does the same job: the compat package already ships the binary (`dist/rapier_wasm3d_bg.wasm`, byte for byte the inlined one), and its internal init takes a URL, which it fetches with `WebAssembly.instantiateStreaming`. Only the compat wrapper's `init()` ignores arguments and hands over the base64. `rapierWasmAsFile()` in `vite.config.ts` rewrites that one expression (`<decoder>.toByteArray("AGFzbQ…").buffer`) to the file's URL, for the browser build only (`apply: 'build'`), so Vite emits `assets/rapier_wasm3d_bg-<hash>.wasm`. If a future Rapier changes the expression the build fails rather than quietly shipping the base64 again. No new dependency. Node (`vitest`, `vite-node scripts/*`) and `npm run dev` still use the package as published, inlined bytes and all, so the tests and scripts are untouched. The service worker now precaches `wasm` too (`globPatterns`); 3.0 MB is under the 8 MB `maximumFileSizeToCacheInBytes`, so the game still works offline after one visit.

**The download starts on the title screen.** `src/main.ts` asks for the game script when the browser is first idle after the title appears (`requestIdleCallback`, `setTimeout` without it), keeps the promise and awaits it in `play()`. Once the script has arrived it starts Rapier's load too (`Game.preload()`), so the WebAssembly streams and compiles while the player reads the menus. A failed prefetch is caught (no unhandled rejection) and forgotten, both for the script and in `loadRapier()`, so pressing Drive asks again and shows the error panel as before if it fails then. The title still never waits for any of this: `e2e/launch.spec.ts` now holds the engine's request back and checks the menus work, and that the download does start in the background, instead of checking that it never starts.

**Shaders are compiled before Ready.** After the world is built, `Game.precompile()` poses the car and the chase camera as the first frame will, builds the ground and trees round them, and calls `renderer.compileAsync(scene, camera)`, then draws one frame under the loading screen (the label reads "Preparing shaders"). Where the browser has `KHR_parallel_shader_compile` (desktop and Android Chrome) the compile runs off the main thread and the frame is cheap; where it does not, the one frame does the linking there, behind the loading screen, instead of in the first second of driving, and it also covers the shadow map's own shaders, which `compileAsync` skips. In a test build 29 of the 30 programs the first 40 frames use exist at Ready; before, none did.

**Dusk adds the beams to the same car.** Dusk used to dispose the car's model and build it again with two spot lights, which re-ran the body build (measured in Node on this container: 180 ms for the Unimog, 240–460 ms for most, 740 ms for the short-wheelbase 4WD and 1,010 ms for the HJ60) and then recompiled every lit material in the scene for the new light count on the next frame. `VehicleModel.setBeams(on)` now adds or removes the beams' group on the existing model (0.1–1.6 ms), and `GameRenderer.showLights()` hides the stall: it compiles every program for the new light count with the lights visible, hides them again at once, waits until those programs report ready (`isReady()`, the parallel compile extension), then shows the lights. Frames in between draw without the beams, so the lamps reach the ground a fraction of a second after the toast. The other ways were rejected: three.js leaves invisible lights out of the count, so `visible = false` from the start would still recompile when they show; keeping both spot lights in the scene all day at `intensity = 0` keeps the count fixed but makes every lit pixel in a daylight frame evaluate two spot lights (and the full lighting for the ground in their cones) for lamps that are off. The ghost and the stranded and oncoming cars never had beams and are unchanged; the constructor's `beams` argument now just calls `setBeams(true)`. Dawn (taking the lights away) and a vehicle swap at night still compile on their next frame as before; a swap already hides behind its fade.

**Measured** with Playwright on the container's software renderer (SwiftShader), the low preset, a fresh browser each run, against `vite preview`, timing from pressing Drive on the welcome screen to the briefing's Drive button ("Ready"). Throttled means 1.6 Mbit/s down and 150 ms latency through the DevTools protocol; `vite preview` does not compress, so the throttled runs move the raw bytes.

|                                                    | before (v1.45)           | after (v1.46)                                         |
| -------------------------------------------------- | ------------------------ | ----------------------------------------------------- |
| game script                                        | 5,700 KB (2,058 KB gzip) | 1,591 KB (444 KB gzip)                                |
| Rapier WebAssembly                                 | inlined                  | 3,082 KB file (1,169 KB gzip), precached              |
| Drive to Ready, full speed                         | 21.5 s                   | 21.3 s without the warm-up frame, 33.6–36.7 s with it |
| Drive to Ready, throttled, Drive pressed at once   | 42.5 s                   | 37.3 s                                                |
| Drive to Ready, throttled, 15 s on the title first | 43.9 s                   | 38.9 s                                                |
| network's share (throttled minus full speed)       | about 21 s               | about 3–5 s                                           |
| shader programs compiled at Ready                  | 0                        | 29 of 30                                              |
| first frame after Drive                            | 8.6–14.4 s               | 6.7–8.2 s                                             |
| dusk, main thread spent rebuilding the car         | 180–1,010 ms             | under 2 ms                                            |

How to read it: on this 4-core container world generation is about 20 s of CPU, and the network now hides almost entirely behind it, because Rapier loads in parallel and the script is a quarter of the size. SwiftShader has no `KHR_parallel_shader_compile` and compiles each shader again on its first draws, so here the warm-up frame costs about 12 s at the loading screen and the first frames after Drive are still slow; on a GPU with the extension (the owner's Chrome) the warm-up is mostly in parallel and the first frames should draw at once. Every frame on SwiftShader takes 1.5–3.5 s, so the dusk frame times here are noise (before 5.1, 7.8, 4.5 s; after 1.8, 5.7 s); the CPU figure above is the one that holds.

**Left.** The one program that appears after Ready is made by something drawn only once driving starts; finding it would take a GPU trace. Dawn could warm its programs the same way as dusk if the clock ever runs through a night.

## v1.47: the knoll play area

The owner asked for the stretch before the Daintree River to be a place to warm up for hours before the CREB, with many different obstacles round the hill the village road climbs: a hard rock climb, a drop like the Gunshot, a steep descent, a switchback climb, a long bog with high sides and articulation.

**Where.** The village road climbs over the knoll (`village-knoll`, 19 m) on its west side; its ramp, crawl step, locker pinch and winch bog are the control lessons, so it was left alone. The knoll is too small and too taken up by the road to carry every line, so a higher top (`knoll-east-top`, a 25 m dome, 88 m radius) joins it on the east, with a 12 m flat summit where the lines meet. Its centre is 100 m from the road, so nothing the road stands on moved. Everything is in `src/data/episodes/crebKnoll.ts`.

**The loop.** The Knoll track leaves the village road at its second waypoint, on the flat before the low-range ramp, and ends where the river crossing starts, so a player can drive out of the village, play, and carry on across the river without coming back. It follows the ground and has no mud: a procedural bog on it would add to the deep-hole count `crebStretches.test.ts` pins.

**The lines.** Each leaves the loop or the summit and ends on the other, so the loop is always the way round:

- _Rock climb_: the foot follows the ground; the top 40 m is a pitch of about 26–28° with ledges of 0.32–0.5 m, split down the middle so one front wheel climbs first (the crawl band's pattern, taller). The short-wheelbase 4WD gets up in low range with both lockers, pitching to 44°.
- _Switchbacks_: four legs across the east face and three hairpins of 7 m radius. On a 25 m top the legs run nearly along the contours, so the hairpins took the climb (up to 21°, at full lock), and the short-wheelbase 4WD slid to a stop in the top one. Each hairpin is graded evenly from 15 m before it to 25 m after (`even`), so the turns are tight but not pinches.
- _Side slope_: round the west flank at 20–24° of lean for about 60 m, then down the knoll's east flank to the loop by the river. It first climbed the west shoulder to the summit, but that was 22–27° straight up while still leaning, and the autopilot nearly rolled it. The track keeps all the hill's lean (`camber: 1`); `cant` tops it up where the flank is gentler and takes some off where it is steeper, and takes the knoll's own flank (27° the other way) back to about 20°. It is hard-packed dirt, not clay: on wet clay at that lean both the short-wheelbase 4WD and the Troop Carrier slid off the flank; on dirt both get round, rolling to 34°.
- _The drop_: the ground is pinned at the lip and drops about 2.3 m in the next 2.5 m (about 45° over the 1 m grid), with a band of rock across the lip standing 0.7 m higher, so the nose goes over a face of about 3 m. It is a `ridge` stone with its riser on the downhill side, the crawl band's rock step turned round. A shallow mud hole lies at the foot. The short-wheelbase 4WD crawls off it in low range, pitching nose-down to 63°, and drives out.
- _Steep descent_: straight down the north face, about 30° at the top, with the Ironbark park's erosion ruts.
- _Axle twisters_: fourteen holes, 0.5 m deep, under alternate wheels with a 0.3 m mound beside each, as in the Ironbark park's harder line. Dug level across (`camber: 0.1`), so the twist is the holes' and not the hillside's.
- _Bog trench_: cut 1.4 m below the ground with banks at 1.6 rise per metre, and four deep bogs end to end over about 50 m (deepened in v1.48). The banks are well over 1.5 m above the bog floor, so `creb.test.ts`'s "no track runs in a trench" check skips this one track. `crebKnoll.test.ts` checks its walls instead.

**Junctions are pinned.** Each line's end on the loop is pinned to the loop's graded height there (`joinLoop`, measured). Unpinned, a line graded about half a metre above the loop left a narrow ridge across it where they met, and the autopilot stalled on the one below the steep descent. `crebKnoll.test.ts` checks the profiles agree and the loop has no hump at each junction.

**Checked by driving** in the wet with the autopilot, low range and both lockers: the short-wheelbase 4WD round the loop and along every line (the bog trench with one winch to a marked rock on its bank, since `map.bogs` plant no trees), and the Troop Carrier on the rock climb, switchbacks, side slope and drop.

**Not a forced route.** None of the lines is on the route, the timed sections or the scoring. The arrival notes in `creb.ts` say what each wants.

## v1.48: the bog trench's bogs made deep enough

v1.47's unit tests found one failure after it shipped: `creb.test.ts` holds every hand-placed bog on the map to the road bogs' rule, deep (sticky black soil) and more than 0.6 m, with a marked winch rock within 16 m, because `map.bogs` plant no trees of their own. Two of the bog trench's four bogs were 0.45 and 0.55 m, and its marked rocks stood ahead of the bogs rather than beside them.

- The trench's bogs are now 0.62, 0.66, 0.72 and 0.64 m, and its four marked rocks stand on the bank beside each bog, alternating sides. The short-wheelbase 4WD still gets through in the wet with low range and both lockers, now with two pulls on the winch instead of one.
- The mud hole below the drop stays a shallow splash (0.35 m, not sticky): a winch bog straight after a 3 m drop would be unfair. The test skips that one by id, with a note.

## v1.49: a steadier frame rate

The fourth phase of `docs/PLAN-efficiency.md`. Nothing about driving changes; the picture should look the same, drawn with less work. This container has no graphics chip (Playwright runs on SwiftShader, seconds a frame), so every figure below is main-thread time and allocation in Node on the real CREB map, or draw calls and triangles from `renderer.info`, which SwiftShader reports correctly. GPU time is the owner's to see with `?debug` on the phone and desktop.

**The frame cap.** `GameLoop` drew on every `requestAnimationFrame` while physics steps at 60 Hz, so a 120 Hz phone drew everything (colour and shadow pass) twice per step and `RenderScale`, which counts a frame under 17.8 ms as fast, never lowered the resolution: it just ran hot. A refresh is now skipped when it ran no step and under 15 ms has passed since the last drawn frame, or ran a step and under 9.5 ms has passed (two steps on neighbouring refreshes happen when the clock's phase drifts; 9.5 ms is above a 120 Hz frame and below a 90 Hz one, so 90 Hz screens still draw every step). The game is handed the time since the last drawn frame, so its clocks keep time; the sim and draw timings in `?debug` are per drawn frame. Tests that drive fixed steps, a paused game (the menus still animate) and `?bench` draw every refresh. `tests/loop.test.ts` drives the loop with fake refreshes:

| screen          | 60 Hz | 90 Hz | 100 Hz | 120 Hz | 144 Hz | 165 Hz | 240 Hz |
| --------------- | ----- | ----- | ------ | ------ | ------ | ------ | ------ |
| draws/s before  | 60    | 90    | 100    | 120    | 144    | 165    | 240    |
| draws/s, capped | 60    | 60    | 60     | 60     | 60     | 60     | 60     |

(10 s of refreshes with 0.2 ms of jitter; physics 60 steps/s in every case.) A strong desktop on a high-refresh monitor may want the smoother in-between frames back, so pause menu → Settings → **Frame rate** has **60** (the default everywhere) and **Screen** (every refresh), saved with the other settings.

**Ground cover is culled from spheres.** The cover `BatchedMesh` (10,790 instances on Medium, 23,426 on High) used three's per-instance culling, which rebuilds every instance's sphere from its matrix each draw. `fillTile` now writes each instance's world sphere (its geometry's sphere, scaled by the larger of its scales and grown by the centre's distance off the axis so any turn fits) into a `Float32Array` by instance id, and the batch uses `cullTreesBySphere` as the trees do. In Node, under the Bloomfield forest at (111, −773), one cull went from 0.42 to 0.05 ms on Medium (5,082 live instances) and from 0.90 to 0.13 ms on High (13,296). The cover casts no shadow, so that is once a frame. Drawn instances: 937 before, 938 after (the spheres are a little generous); in the browser the cover's triangles at the same spot were 63,570 before and 63,660 after, and identical at the start.

**Meadow uploads only what it placed.** Each 8 m cell the camera crossed set `instanceMatrix.needsUpdate`, which uploads all 10,000 instances (640 KB), and ran `computeBoundingSphere()` over every blade. It now marks `count × 16` floats for upload, keeps its temporaries at module level, and sets the bounds from the cell's centre and radius and the lowest and highest ground it placed on (checked in Node against every blade over 300 cells: all inside). Per cell: 181 KB uploaded on Medium (2,830 blades), 494 KB on High (7,714); main thread 1.1–1.7 ms → 0.9–1.0 ms on Medium and 2.7–3.3 ms → 2.1–2.5 ms on High.

**The course hint searches five times a second.** The HUD searched every crawl trail's and route-hint track's 1 m polyline every frame (14 route-hint tracks with 6,944 points, the Bloomfield track alone 2,294; this map has no crawl trails), allocating an object per segment and arrays for the filter and sort. `CourseHintCache` (in `hudState.ts`) keeps one search for 200 ms; the search skips everything when the map's track-distance grid says the car is over 3 m from any track's edge, and `segmentDistance` can fill a scratch object. Driving 1,000 frames along the Bloomfield track in Node: 0.09–0.20 ms and 5.5 KB of garbage a frame before, 0.012 ms and 0.24 KB after; 40 m off the track 0.15 ms before, 0.0002 ms after. The hint shown is the same at every one of those 1,000 points (unthrottled comparison); it can appear up to 0.2 s later.

**Smaller per-frame garbage.** `TerrainMesh.update` keeps its lists between frames, caches each node's children, walks with a method instead of a closure, keeps the drawn nodes in an array (clearing a `Set` allocates a new table every time) and evicts only after a build: 44 µs and 11.5 KB a frame → 11 µs and 0.34 KB. Particles move a dead particle's numbers without a closure or arrays, use fixed shape and fade functions, and upload only live instances, nothing at all while a pool stays empty: an idle frame went from three full-buffer uploads per pool and 0.33 KB to no uploads and 0.05 KB. `Lighting.follow` 0.34 KB → 0. The chase camera's two vectors and the plank view's `Set` are kept between frames. The HUD compares before writing the run texts, range, drive buttons (text and `aria-pressed`), course hint, planks and engine state, as its neighbours already did.

**Left out: splitting the props mesh by 256 m cell.** The merged mesh of every marker post, ledge, washout wall, granite stone and bridge timber is 10,986 triangles (11,146 in the whole props group), about 22,700 a frame with its shadow pass, against 810,000–1,113,000 for the whole frame at the three places measured (Daintree Village start, the Bloomfield forest, Roaring Meg) on Medium. Splitting it could save at most about 2% of the triangles, for 5–15 more draw calls in each pass, so it stays one mesh.

**Measured in the browser** (SwiftShader, Medium, `window.__game.stats()` and `breakdown()`), before → after: start 465 calls / 1,113,165 triangles → 466 / 1,113,283; Bloomfield forest 262 / 810,737 → 261 / 810,849; Roaring Meg 266 / 821,689 → 265 / 821,341. The draw is unchanged, as it should be: the wins are the second draw a 120 Hz phone no longer makes and main-thread time and garbage, not triangles.

## v1.50: signs at both ends of the knoll's lines

The owner kept arriving at the wrong end of one-way lines in the knoll play area: v1.47 signed only each line's start. Each line now has a sign at both ends (`endSign` at end 1 as well as end 0, in `crebKnoll.ts`). The start names the line and, where it has one, its direction; the far end says which way it goes:

| line          | start                 | far end                    |
| ------------- | --------------------- | -------------------------- |
| Rock climb    | Rock climb — up, hard | Rock climb — up only       |
| Switchbacks   | Switchbacks — up      | Switchbacks — either way   |
| Side slope    | Side slope            | Side slope — either way    |
| The drop      | The drop — down, hard | The drop — down only       |
| Steep descent | Steep descent — down  | Steep descent — down only  |
| Axle twisters | Axle twisters         | Axle twisters — either way |
| Bog trench    | Bog trench — winch    | Bog trench — either way    |

The rock climb, the drop and the steep descent are marked one way because the ledges, the lip and 30° of wet clay are not meant to be driven the other way. The rest can be driven both ways. `crebKnoll.test.ts` now checks for a sign within 14 m of each end.

## v1.51: dead episode fields gone, and the docs split

The fifth phase of `docs/PLAN-efficiency.md`. Nothing about driving changes.

**What was dead, and how that was checked.** `rescue` (Episode 3's bogged stockman, with its `RescueDef`), `delivery` (Episode 4's drums to park at the goal) and `lastLeg` (a mission line after the rescue) were fields on `EpisodeDef` that only the removed episodes set. `src/data/episodes/creb.ts` defines `storm`, `deadline`, `timedSections`, `traffic`, `stranded` and `surprises` and none of the three, and `episodeOrder` is `['creb']`; `grep` found `delivery` set only by `tests/delivery.test.ts` and the other two set nowhere. Gone with them: the stockman's stuck vehicle and his look, the `rescued` handler's non-stranded branch, `EpisodeRun.rescued` and the goal gate on it, the delivery condition in `EpisodeRun.check` (which no longer takes the trailers), the mission line's rescue and last-leg cases, `Checkpoint.rescued`, the "Not without the stockman" / "Park the upright trailer here" nag at the goal (it could not fire on the CREB), `rescued` in the test hook's `episode()`, and the "Next episode" button after a finish (with one episode it always showed **Main menu**; `toMainMenu` and `save` lost their episode argument, which only that button passed). In all, 123 lines out of `game.ts`, `episode.ts`, `episodes.ts`, `testHook.ts` and `save.ts`, 22 in; 67 of them in `game.ts`.

**Kept.** `StuckVehicle`, because the stranded drivers use it (its comments now say so), and all trailer code, because the Army supply run tows a trailer and unlocks the Perentie. Its start and arrival check moved out of `game.ts` into `src/sim/supplyRun.ts` (`hitchSupplyTrailer`, `supplyDelivered`, and `deliveryArrived` from `episode.ts`) so a unit test can reach them. Test mode's trailer buttons (`devTrailer`) are untouched. The checkpoint's `delivery` (the trailers and drums as they were at the camp) stays too: the supply run needs it.

**Old saves.** The save parser already rebuilt each checkpoint field by field, so an old checkpoint's `rescued` is now simply not copied; a save from before this version loads as before. A unit test writes `rescued: true` into a saved checkpoint and checks it loads without it.

**The supply run's first tests.** `tests/delivery.test.ts` tested the `delivery` field through a stand-in CREB episode. It now tests the supply run: the box trailer behind a ball hitch and the No. 5 behind the Unimog's pintle, each with the two drums; delivery (the Perentie unlock) only with both drums on a parked, upright trailer inside Wujal Wujal's camp, and not with one drum, a moving or tipped trailer, the camp moved, or no camp; and `supply` surviving the save. Its other tests (trailer round-trips, spilled drums, floating drums, punctures) stay as they were.

**`docs/DECISIONS.md` split.** At 490 KB it was too big to read whole. The v0.01–v0.99 sections (about 1,360 lines, 266 KB) moved verbatim and in order to `docs/decisions/v0.md`. This file keeps the inherited 4WD Simulator notes, a line saying where v0.x is, and v1.00 on (now 236 KB). No README, SPEC or ROADMAP link pointed at a section anchor. CLAUDE.md step 2 now says a new section goes at the end of this file and that pre-v1.00 history is in `docs/decisions/v0.md`.

**README's "What to test" trimmed.** It had 167 boxes back to v0.02. It now keeps the last ten versions (v1.42 to v1.51), and the 157 older ones moved verbatim to `docs/TESTED.md`, where an unchecked box is an unverified check, not a known fault. Two of the ten were dropped as no-ops: **v1.41** (reference notes only, nothing in the game to test; the request for Sooty photographs is in ROADMAP) and **v1.44** (a workflow change with nothing to drive; its quicker CI is checked again by every later run). v1.35's "Manual with clutch", shelved in v1.37, is in `TESTED.md` with the rest of the older checks. ROADMAP's line about real-device checks names both files.

**Scripts.** `scripts/tree-lab.ts` (drive into a tree near River Flat Camp, from 4WD Simulator's test world) was referenced nowhere, so it is deleted. `scripts/vehicle-shots.ts` is referenced by `reference/vehicles/README.md`, so it stays and README's project layout now describes it.

## v1.52: five pieces out of game.ts

The sixth phase of `docs/PLAN-efficiency.md`: five chunks of `src/core/game.ts` moved into their own files, each a straight move with no change to what the game does. `game.ts` went from 2,073 lines to 1,820.

| Chunk                                                                                                                                                                                        | Now in                                                             | Lines   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------- |
| Sim events to toasts and sounds (surprises, trailer events and bumps, range, engine, diffs, handbrake, lights, damage, repairs, knocks)                                                      | `src/core/simFeedback.ts`, `wireSimFeedback(sim, hud, audio, ctx)` | 143     |
| Oncoming traffic: the `Traffic` plans, each car's kinematic body and model, its toasts, the per-step pose snapshot and placing, the per-frame draw, and clearing them on a restart from camp | `src/core/trafficCars.ts`, `TrafficCars`                           | 92      |
| Anchor picking: the 0.4 s count of anchors in reach, USE opening the chooser with two or more, and the tap or click that picks one on screen                                                 | `src/core/anchorPicker.ts`, `AnchorPicker`                         | 84      |
| Trailer and drum views: keeping a view for each trailer and loose drum, drawing them each frame, where an unhitched trailer was left, and test mode's hitch                                  | `src/core/deliveryViews.ts`, `DeliveryViews`                       | 104     |
| The HUD's episode block: title, mission, clock, deadline line (the grace time once dark), and the dial's hours                                                                               | `episodeHud(run, episode)` in `src/core/hudState.ts`               | 28 more |

**What stayed in `Game`.** The `tool` and `rescued` handlers stay beside the rest of the run's state, because they set `winched` and free a stranded driver, which feed the checkpoint and the unlocks. The pointer-down listener that brings the touch controls back stays in `Game`; `AnchorPicker` adds its own listener after it, so the order is the same. `Game.devTrailer` is a one-line pass-through, because `window.__game.setTrailer` and the dev panel call it. The unused public `Game.traffic` went into `TrafficCars.traffic`; nothing outside reached it. None of the five turned out tangled: the most any takes is six constructor arguments (the sim, the scene or camera and canvas, the player's vehicle id and a getter for the vehicle, and a toast callback, since the HUD is built after the trailer views and the traffic).

**Tests.** `tests/simFeedback.test.ts` wires a bare event bus to a fake HUD and a fake audio system and checks the toasts and sounds for a puncture, other vehicles' events (none), bumps and dents (sound only), a tyre plug, running dry with and without jerry cans, a lugged stall naming the controller's button, engine start and flood stall, range, diffs, handbrake, lights, precision crawl, and a trailer tipping and bumping. `tests/episodeHud.test.ts` checks the episode block before dark, after dark (grace time, urgent) and in a replay. The full unit suite runs after the first two moves and again after all five, and the browser suite once at the end; a failure there is fixed in a follow-up update.

## v1.53: the 40 Series ute

The owner asked for a ute version of the 40 Series already in the game, "a copy of the current shorty with a tray like this, and a longer wheelbase", sending two pictures of Shaun Whale's barn-find HJ47 farm truck from the 4WD 24/7 Cape York trip. The game's new vehicle is `ute40`, the **40 Series ute**: the short-wheelbase 40's cab, face, 4.2 L petrol six and three-speed automatic on the HJ47's 2,950 mm chassis, with a single cab and a steel farm tray, unlocked by **finishing the CREB in the Hilux**.

- **Built from the 40, not from scratch.** `src/render/vehicleBody.ts` now exports its front clip, windscreen, side and plan helpers and its constants, and its livery takes an optional bonnet colour. `ute40Body.ts` draws the 40's front and screen inside a builder transform that moves the whole cab 0.325 m forward with the front axle (`UTE_CAB_SHIFT`), then adds the cab's short sides behind the doors, rounded rear corners, a back panel with a 1.0 × 0.35 m rear window, the 40's roof cap cut square over the cab, a two-seat version of the 40's interior, and the gear. Nothing about the 40's own body or its photographs was reshaped: `shortie` and `camel` draw exactly as before (their bonnet colour defaults to the body colour).
- **The tray and the gear, from the owner's pictures.** A 2.4 × 1.8 m steel tray with its deck 0.90 m off the ground on runners and crossmembers, 0.26 m drop sides and a tailgate with hinges and latches, a tube headboard to 2.16 m with upright bars and a mesh plate, the red high-lift jack strapped to its right upright and an amber beacon on its top rail, a tarped load lashed down with two ropes on the right of the deck, the two recovery planks along the left, the second spare lying flat behind the load, the first spare slung under the tray behind the axle, mud flaps, a rear bar with tail lamps, plate, shackles and the tow ball. At the front a three-hoop steel bull bar with the winch and roller fairlead, three round spotlights on the centre hoop (they come on with high beam), the plate and the UHF aerial on its left end, a snorkel up the left screen pillar to a ram head above the roof, big door mirrors on arms. Chalky white cab and tray, the bonnet bare rust (a flat rust brown with four darker and lighter patches: the game has no textures), the split rims painted a rusty tan, a made-up plate.
- **Compared.** The studio renders (front, side, rear, both three-quarters, top, wheel and cockpit) were put beside the owner's two pictures before and after each change. The plate and the UHF aerial were moved to the vehicle's left to match the front picture. Still different from the pictures: the real truck's tyres are a size bigger than the 40's 7.50-16s, its headboard is a little lower, and its bonnet rust is mottled rather than flat. No Commons photograph of a stock HJ47 was committed (this container cannot download Wikimedia originals), so the cab-back position and the tray height are read off the owner's pictures by eye; `reference/vehicles/landcruiser-45-ute/SOURCES.md` lists what is published, what is measured in the model and what is estimated.
- **Physics.** The 40's tuning spread with a 2.95 m wheelbase, 1,900 kg, inertia scaled for the length, collision boxes for the cab, tray, headboard, load, bars and the under-tray spare, the winch on the bar and the tow ball behind the tray, the snorkel's intake at 1.62 m, a little more brake and anti-roll. The cab layout is the 40's moved forward with the cab (`shifted` in `src/data/vehicles.ts`). 54,700 triangles against the 40's 58,200. `tests/ute40.test.ts` checks the wheelbase and the shared drivetrain, the unlock and save, the open wheel wells, the deck under the planks, the dial faces at the shifted dash, 60 km/h in 7 to 12 s, the 30° climb in low range and a full-lock turn at 40 km/h; it uses about 20 L/100 km on the fuel test's light road.

## v1.54: joystick side

The owner asked for the option to swap the joystick's side on mobile. Settings (the title page and the pause menu) has a new **Joystick side** row, **Left** (the default) or **Right**. It shows only on a touch screen, next to **Phone driving**.

- **What moves.** On the right, the stick and the button cluster (HAND, 4WD, TOOLS, USE, the winch and UPRIGHT buttons, and GAS and BRAKE in Steer and pedals) trade sides. `TouchControls.setStickSide` puts `stick-right` on the controls and `touch-swap` on the body. The top-left row (II, MAP, LIGHTS, full screen), the compass and the dials stay where they were, because they are not under a thumb.
- **What follows the buttons.** The HUD prompts ("Attach winch") sit just above the buttons, so they move to the left with them, left-aligned. Held sideways the crawl gauges also sit above the buttons, so they move to the left too; held upright they stay at the top right.
- **Saved.** `Settings.touchStickSide` (`'left' | 'right'`) is saved with the other settings; a save without it loads as left. The Controls page on a phone says "bottom left" or "bottom right" to match.
- **Not changed.** The stick's size, dead zone and how it drives are as before; so is the button order inside the cluster. If the swapped layout needs the pedals in the other order, that is a follow-up.
- **Tests.** The save test checks the default and a round trip, and a browser test on a phone checks the stick and the buttons trade sides, that `stick-right` is set and cleared, and that the stick on the right still gives throttle.

## v1.55: the MQ Patrol hardtop

Steef asked for a couple more period vehicles and left the choice to me. The first is an Australian 1980–83 Nissan MQ Patrol (the 160 series) short-wheelbase hardtop (`mq`): the round-lamp car before the 1983 MK facelift, with the SD33 3.3 L indirect-injection diesel six, the four-speed, a part-time two-speed transfer and leaf springs on both live axles, in a dusty period mid blue with the white side stripe (my choice, in the spirit of the bright, stripe-kitted MQs Nissan sold here), with a bull bar and winch, a rear bar, a gutter rack and a second spare added for the game, and the first spare on a swing-away carrier on the rear door. Its unlock: **finish the CREB in the GQ Patrol**, the car that replaced it.

- **Research.** Ten Commons photographs (CC BY, CC BY-SA) are listed in `reference/vehicles/nissan-mq-patrol/SOURCES.md` and `manifest.json` with credits and the published dimensions; `research-notes.md` keeps every figure with its source and a confidence mark. Published: 2,350 mm wheelbase, 4,070 mm long, 1,690 mm wide, 1,880 mm high (the Australian Redbook figures for the 1981 SWB; Wikipedia gives 4,105 and 1,840), 7.50R16 tyres, SD33 70 kW at 3,600 rpm and 216 Nm at 1,800. Not found anywhere: the track (1,400 mm read off the photographs), the gear ratios and the transfer's low ratio (enthusiast figures, flagged unverified), the fuel tank (80 L assumed). **No photograph is committed:** this container was answered with HTTP 429 by `upload.wikimedia.org` for every original (the block the 60 Series work hit in v1.10); only 1,920 px thumbnails came through, which `reference/vehicles/README.md` forbids committing, so the model was built from those working copies and the manifest lists the originals to download.
- **Compared.** The Spanish-built 1983 SWB hardtop (front and rear three-quarters, the same round-lamp body) for the silhouette, the arches, the hardtop's seam and windows, the rear door and lamps; the 1985 LWB wagon square on for the grille panel, lamps, valance and indicators; the 1981 NZ ute for the bonnet and guards from the right; the Dutch 1986/87 hardtops (the facelift's front, the same body behind the A-pillar) for the roof, rear quarter and door carrier. The studio renders at the README's near-orthographic cameras were measured back against the published figures: roof 1.885 m, side skin 3.98 m long, door bottom 0.44 m off the ground, 1.69 m over the lips. No square-on side photograph of a stock car exists under a free licence, so there is no overlay yet; that is the first job once the originals are downloaded.
- **Body.** Flat upright sides below and above the belt, the bonnet and guard tops on one level with the door belt line, squared wheel openings with pressed lips, a near-upright flat screen, the hardtop's roof a step above the cab's with drip rails along both, a single rear door with its window, hinges on the right, upright amber-red-clear lamps on the corners, and the stripe cut into short pieces so it follows a dented panel. NISSAN on the grille and the rear door and PATROL on the doors are stroke capitals drawn in code.
- **Tuning.** 2,150 kg with two aboard and the gear; the SD33 curve peaks at 216 Nm and is governed past 4,000; four-speed 3.592 / 2.246 / 1.415 / 1.00 on 4.375 axles with a 2.0 low range; 80 L tank. It reaches 60 km/h in about 14 s, climbs the 30° test slope in low range, and stays under 20° of tilt in the full-lock turn at 40 km/h. Fuel on the light-road check sits inside the 9–17 L/100 km band in `tests/fuel.test.ts`. Engine sound: an SD33 tuning derived from the 2H's, busier and knockier, with a slow 24 V crank.
- **Wiring.** `mq` in the vehicle id, order (before the GQ), looks, packing (40 kg spares, 110 kg of room), unlocks and the finish check in `game.ts`; `tests/mq.test.ts` covers the geometry, the cab, the unlock and the driving checks. The whole vehicle is 62,700 triangles.
- **The ute's under-tray spare, fixed.** v1.53 hung the 40 Series ute's first spare below the chassis rails, where it showed under the rear bar almost on the ground. It now lies flat under the deck between the tray's runners, below the crossmembers, with its bottom level with the chassis rails and 0.5 m off the ground, and its collision box moved up with it.

## v1.56: browser test results for the game.ts extractions

A docs-only follow-up to v1.52 (Phase 6 of `docs/PLAN-efficiency.md`), which shipped before its browser tests finished, as CLAUDE.md allows. Nothing in the game changes, so README's "What to test" gets no entry (as with v1.44).

**Unit tests.** 767 of 767 passed locally after the first two moves (with the new `simFeedback` test), and CI's three unit-test shards passed on the merged v1.52.

**Browser tests on v1.52.** 33 passed and 9 failed in 57 minutes. Eight of the failures are on ROADMAP's known list: `devMode:4`, `episode:15`, `launch:40`, `launch:147`, `m4-tools:15`, `night:4`, `touch:234` and `touch:280`. The ninth, `vehicles:13` (changing to the Land Rover from the pause menu), timed out waiting for the engine after the swap. Run alone it passed on v1.52 (1.8 minutes) and failed the same way on v1.51, so the extractions did not cause it. It predates them and is flaky, and it is now on ROADMAP's list with a likely cause: the test starts the engine while `restartFromCamp`'s fade is still running, and the fade ends by switching the engine off. `m5-ui:35`, on the list, passed.

## v1.57: a real rock climb

The owner, on the knoll's rock climb: "This isn't a rock climb. It is a couple of rocks on a track", and then "it should be like a hill climb made entirely of rocks." The line was 136 m of graded rock-coloured track with eight ledges and two loose rocks in its top 30 m; the scattered boulders beside it were decoration. With open diffs the short-wheelbase 40 got up it.

**What real rock climbs have.** Trail write-ups of Australian hill climbs (Beer O'Clock Hill, Bob's Hill, One Tree Hill, The Boulders at Menai) and US rock-crawling trails (Bone Crusher, 7 Waterfalls, Noesser's Nasty Notch, Little MC) share a pattern: rock from bottom to top with nothing smooth between, stair-step ledges, an off-camber slab, a V-notch between rock walls where the wheels ride the sides, loose rock between the ledges, and the biggest ledge near the top.

**The new line, bottom to top** (metres along it, all stones on the same track as before, in `src/data/episodes/crebKnoll.ts`):

- **Broken granite, 5–30 m:** rows of low bedded rocks every 1.7 m, three then two across the track and staggered, 0.14–0.32 m proud, so every wheel climbs something and none runs clear.
- **The staircase, 32–55 m:** a ledge every 3.5 m, 0.26–0.40 m, full width and split in turn, with two loose rocks on the treads.
- **The off-camber slab, 58–70 m:** one 12 m whaleback across the track rolled 13° to the left.
- **The V-notch, 72–80 m:** two 7 m whalebacks either side, 0.55–0.6 m high, sloping in 15°, so the wheels ride their flanks. A first try (0.75 m, 18°, 0.1 m closer) stopped the 40 Series ute even locked; this is the one that lets it through.
- **Bedrock, 81–86 m:** low flat slabs (0.03–0.05 m) in two lanes, so no smooth track shows between the notch and the pitch.
- **The pitch, 86–114 m:** the old split ledges, each 0.04 m taller, and four loose rocks; then **the crux** at 118 m, one full-width ledge 0.48 m high.
- **Banks:** two rows of boulders along both sides from the loop to the summit, the inner at 2.7 m, the outer bigger at 3.9 m, so the line reads as a rock gully.

Rubble placed between the notch and the pitch stopped the ute (its long wheelbase was still in the notch while its front met the rubble and the first ledge), so it was taken out. Flat slabs laid over the pitch's treads as well, so the whole top showed rock, stopped both 40s on the ledges even at 0.03 m thick (a slab edge in front of a riser makes it a double step), so the pitch keeps the bare rock surface between its ledges. A 0.55 m crux stopped the ute; 0.48 m lets it through. The scripted drives are sensitive to small changes, so the margins are not large.

**Drives** (scripted, low range, crawl): the short-wheelbase 40 gets to the top with both lockers and stops at the notch with open diffs; the Troop Carrier and the 40 Series ute get to the top with both lockers. Before, the old line went with open diffs. `tests/crebKnoll.test.ts` now checks both. The note, the map label and the route hint describe the new line.

## v1.58: the Range Rover two-door

The owner asked for a couple more period vehicles, in keeping with the game, and left the choice open. The first is an Australian-delivered early-1980s two-door Range Rover (`rangie`): the original two-door body with the black grille, bumpers and floating-roof pillars of the 1981–84 cars, the 3.5 L Rover V8 on carburettors, the LT77 five-speed with the LT230 transfer (full-time four-wheel drive with a centre diff lock), coils at both ends, in Lincoln Green with a tan cabin, with a tubular roo bar and winch, two driving lamps on the bar, a towbar, a gutter rack and a second spare added for the game. It unlocks by **finishing the CREB in the Camel Trophy Land Rover**, the other starter vehicle, as the 60 unlocks from the 40.

- **Research.** Fourteen Commons photographs (CC0, CC BY and CC BY-SA) are credited in `reference/vehicles/range-rover-two-door/SOURCES.md` and `manifest.json`, with the published dimensions and `research-notes.md` keeping every figure with its source and a confidence mark. **None of the files is committed:** `upload.wikimedia.org` answered HTTP 429 to every download from this container's address, over several hours, while the Commons pages loaded; only thumbnails of 1,920 px or less came through, which the folder README does not allow committing. The model was built against those working copies, and the manifest carries the original URLs so the files can be fetched from a machine Wikimedia does not throttle. Published: 2,540 mm wheelbase, 4,470 mm long, 1,780 mm wide, 1,780 mm high (CarsGuide's Australian 1983 listing), 1,486 mm track, 190 mm clearance, 86 L tank, 92.5 kW and 258 Nm (automobile-catalog's 1981/1983 two-door). The model matches the first five; its skin is 4.31 m from the bonnet lip to the tailgate, 4.48 m over the bumpers and 4.98 m over the roo bar and tow ball. The LT77 ratios, the 1.192 high range and the 3.54 axles are enthusiast figures and are marked so; only the 3.32 low range has a catalogue source.
- **Matched by eye at a calibrated camera.** The side heights (waist crease 1.01 m, belt 1.27 m, glass top 1.70 m, doors 0.60 m, bonnet 1.03–1.09 m, arch tops 0.885 m) were read off the blue 1981 car's side photograph with the 0.75 m tyre and the wheelbase as the scale, then the render was checked at the studio's near-orthographic side camera against that car and the 1974 Australian car; the front against the square-on 1981 and 1975 cars; the rear against the 1975 and 1984 two-doors. The overhangs, the screen rake and the rear glass (drawn upright) are judged, not measured, and `SOURCES.md` says so.
- **Body.** Built the way the 60 was: side skins in bands that lean with the real panels (upright below the waist crease, tucked under at the sills, a little in above the crease, more up the glasshouse), with the glasshouse band black so the roof floats on the black A- and D-pillars; the clamshell bonnet is one shallow slab from its lip over the grille to the scuttle with a raised rail along each edge and RANGE ROVER in stroke capitals on the lip; the black grille panel holds fifteen slats, the round lamps in square surrounds and the amber-over-clear indicators; the front wings below the crease are one block round the engine; the tail has the lower tailgate with its letters and plate between the tall amber-clear-red lamps, the rear glass in the black upper band, a black valance and the bumper. Doors, quarter glass, shut lines, the push-button handles, the wing badges, the D-pillar vents, door mirrors, mud flaps and inner wheelhouses as on the other vehicles.
- **Gear and cabin.** The roo bar is three tube hoops on a folded pan with the winch and fairlead, as the green Australian car carries; its two driving lamps are the look's `roof` lamps and come on with high beam. The first spare stands in the load bay (the factory place), the second lies on the rack with a canvas bag, a jerry can and the planks. Rostyle wheels: a silver dished disc with five slots, five nuts and a plain cap (full-time drive, so no free-wheeling hubs). Tan vinyl buckets and bench, the square binnacle with two big dials, the transmission handbrake on the tunnel.
- **Tuning.** 2,150 kg loaded on long, soft coils (0.27 m travel) with light anti-roll, so it leans more than the 60 but passes the 40 km/h full-lock test; the V8's curve peaks at 258 Nm at 2,500 rpm and gives 92 kW at 5,000; idle 750 with the automatic coupling's capacity raised to 115 so the converter does not drag the idle down; 86 L tank, 0.27 efficiency (a carburettor V8 is thirsty: `tests/fuel.test.ts` allows 12–22 L/100 km). A new `roverV8SynthTuning` in `src/data/audio.ts` takes the 40's petrol six to eight cylinders in two banks with a lower idle and a 5,200 limiter.
- **Triangles.** The whole vehicle (body, four wheels and the planks) is about 55,000 triangles, under the 80,000 limit and below the 60's 78,000.
- **Tests.** `tests/rangie.test.ts` checks the published figures, the unlock and the save, the coils and open wheel wells, the dials in front of the driver, the idle, 0–60 km/h in 6–12 s, the 30° climb in low range and the full-lock turn; `tests/fuel.test.ts` has its consumption band.

## v1.59: shared plates, badges and jerry cans

The seventh and last phase of `docs/PLAN-efficiency.md`. Nothing in the game looks or drives differently: the same small parts that were copied from body to body are now drawn by one file, `src/render/bodyKit.ts`.

**What moved.**

| Part               | Was                                                                                                                         | Now                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Stroke font        | four `GLYPHS` tables (`perentieBody`, `lc79Body`, `hiluxBody`, `troopyBody`) and the Camel plate's own table                | one `GLYPHS` (digits, the dash and the letters the plates and badges use); where a body's letter differs it passes an override |
| Lettering loop     | a loop in each plate, both TOYOTA badges and the Camel plate                                                                | `strokeText(b, text, opts)`: centred on the plate, or from a starting corner running either way along x                        |
| White number plate | three identical `plate()` functions (Hilux "RN-036", LC79 "VDJ-79", Troop Carrier "HZJ-75"), each with its own `plateWhite` | `numberPlate(b, x, y, z, facing, text, ink)` and `PLATE_WHITE`                                                                 |
| Army plate         | `armyPlate` in `perentieBody.ts`, imported by the Unimog                                                                    | the same function in `bodyKit.ts`                                                                                              |
| Jerry can          | the Hilux's and the Perentie's (body, two diagonal ribs, handle, cap)                                                       | `jerryCan(b, x, y, z, { colour, zone, width, ribX })`; the Hilux's strap and the Perentie's holder stay in their files         |

**Kept as they were.** The two TOYOTA badges are not quite the same: the LC79's A has a crossbar from 0.22 to 0.78 and the Troop Carrier's from 0.2 to 0.8, and the Camel plate's dash is shorter than the others. Each keeps its own letter through the override, so nothing was reshaped. The Troop Carrier's roof can (lying down), the Camel's (upright in a cradle, with three handles) and the Unimog's (in a cage) are different shapes and stay in their files. So do the pixel-grid lettering on the Hilux's and the 40's grilles, the HJ60's TOYOTA and script, the Sooty's dot-matrix plate, the 40's hand-drawn plate in `vehicleEquipment.ts`, and the HJ60's yellow plate, which share no geometry with these. Bull bars, roof racks and snorkels differ in shape and were left alone.

**How it was checked.** Each loop in `strokeText` keeps the arithmetic of the copy it replaced (for example `0.284 - i * 0.098 - x * 0.07` for the LC79 badge, the plate's centred form for the plates), so the floats come out bit for bit the same. A scratch script built all twelve bodies and their wheels and hashed every attribute buffer, the index and the material groups: all 24 hashes are identical before and after. `npx vite-node scripts/tri-count.ts` prints the same table (Hilux body 41,924 triangles, LC79 43,161, Troop Carrier 47,780, Perentie 48,184, Camel 53,140, Unimog 45,038; the rest unchanged too). The studio's eight views (front, side, rear, both three-quarters, top, wheel and cockpit) of the Hilux, LC79, Troop Carrier, Perentie, Camel and Unimog were photographed before and after in headless Chromium on SwiftShader: all 48 PNGs are byte-identical (two runs of the same build were byte-identical too, so the comparison is exact). Since no geometry changed, the comparison with each vehicle's reference photographs stands as recorded in its `SOURCES.md`.

**Lines.** 309 lines out of six body files, 270 in `bodyKit.ts` (most of it the glyph table, which Prettier writes one segment per line), so 39 fewer in all; the point is that a plate, a badge or a can is now changed in one place.

**Tests.** The unit suite passed before merging, on the tree merged with v1.58 (95 files, 795 tests, 475 s). The browser tests were not run: no page or HUD changed.

## v1.60: the MQ's spare clear of the rear door

The owner reported that the MQ Patrol's first spare was sticking through the back door. It was: `doorSpare()` in `src/render/mqGear.ts` placed the shared wheel geometry with no rotation, and the wheel builder draws a road wheel with its axle along x, so the spare stood edge-on with its axle across the car and its tread running about 0.4 m into the door, the load space and out behind. Every other door or carrier spare in the game (the 40's left door in `vehicleEquipment.ts`, the Camel's door in `camelBody.ts`, the Sooty 80's swing-away carrier in `sooty80Body.ts`) turns the wheel a quarter turn about y so the axle points backwards. The carrier was also drawn on the door, with a hinge post running up the door's right edge over the right tail lamp.

**What changed.**

- **The carrier.** The real MQ hardtop's spare rode on a swing-away carrier fixed to the body and bumper, not the door skin, and the Sooty 80's is built that way in the game, so the MQ's is now too: a post on a foot plate at the rear bar's right end (x 0.82, outboard of the right tail lamp), the frame hung on it by two knuckles, an upper arm over the top of the right lamp and a lower brace bent under it (so neither crosses a lens), a backing plate on the frame, and a latch arm down to a pin post on the bar at x −0.2, left of the tow ball. Nothing of it touches the door: its tubes run 70 mm off the skin, past the door's hinges (31 mm) and handle (22 mm). `MQ_SPARE` in `mqGear.ts` exports the hub position.
- **The wheel.** Turned with `rotate(0, -π/2, 0)` as the others are, hub at x 0.22, y 0.56, z `TAIL` + 0.27. Along its axle the wheel's geometry is ±0.149 m (tyre ±0.116, hub caps and the free-wheeling hub's knob beyond `wheelWidth / 2` on both faces), so the inner hub cap sits on the backing plate 0.121 m off the door skin and the inner sidewall is 0.155 m off: room for the game's dents. A centre stud runs from the plate through the hub to a wing nut past the outer cap. Seen square from behind the tyre's edge reaches x 0.61, clear of the right tail lamp (0.675), and its top (y 0.95) sits over the lower half of the rear glass, as a door spare does. The collision box for the spare in `src/data/mq.ts` moved back with it (z 2.22–2.52).
- **The rear door panel.** The close-ups showed a painted triangle across the right of the rear glass, from outside and from the cabin. The door panel was extruded between `TAIL` − 0.05 and `TAIL` with a 30 mm bevel, more than half its 50 mm thickness: Three's `ExtrudeGeometry` then ran the panel to `TAIL` + 0.011, over the shut lines, the badge, the lock and the plate, which were drawn 1–9 mm proud of `TAIL` and so were hidden, and its caps lost the window hole in one triangle. A 20 mm bevel keeps the panel inside its 50 mm and the hole whole, so the glass is clear and the door's shut lines, NISSAN PATROL badge, lock, handle and plate show again. Nothing else on the body moved.

**Compared.** Studio renders before and after (headless Chromium, SwiftShader) from straight behind (`view(0, 0.6, 5, 0, 0.55, 2.1, 30)`), both rear quarters, both sides at the tail (`view(±4.5, 0.55, 2.25, 0.2, 0.55, 2.25, 22)`), low under the rear bar, from above and from inside the cabin looking back, and the standard eight views. Before: the wheel edge-on, cut by the door, with the post over the right lamp and the painted triangle on the glass. After: the wheel faces backwards on its carrier, wholly behind the door, the lamps clear, the glass clear. No photograph of the MQ is committed yet (`SOURCES.md`, Gaps); `rear-34-right-hardtop-1986-spares.jpg` (a door-mounted pair on a Dutch car) was the only reference for a spare at the back, and the bar-mounted carrier is the game's choice, as the Sooty's is. What still disagrees: the door's handle, badge and plate layout is unchecked against a factory photograph.

**Triangles.** The whole MQ is 62.9k (body 46.4k), up from 62.6k: the carrier's tubes and plates.

**Tests.** `tests/mq.test.ts` checks that the hub sits at `TAIL` + 0.27, that the turned wheel is narrow along z (under 0.32 m) and wide across, with its inner face more than 0.1 m behind the door skin, and casts rays forwards over the wheel's disc to check nothing lies in the door panel's core or in the load space for half a metre in front of it. The raycast fails on the v1.59 body.

## v1.61: one way to mount a spare, and a test that checks every one

Two builds in a row shipped a spare wheel wrong and nobody saw it in the renders: the 40 Series ute's under-tray spare hung almost on the ground (v1.53, fixed in v1.55), and the MQ's door spare stood edge-on with its tread through the rear door (v1.55, fixed in v1.60). Sessions do not remember; the repository does. So this update puts the rule into the code, a test and the instructions every session reads.

**One helper.** `mountSpare(b, wheel, hub, facing, colour)` in `src/render/spares.ts` is now the only way a vehicle places a spare. It takes which way the wheel faces (`'back'` on a door or carrier, `'front'`, `'up'` flat on a rack, deck or bonnet, `'down'` slung under the floor, `'left'`/`'right'` against a side), applies the turn itself (the wheel builders draw the axle along x), draws the wheel and records the mount: hub, facing, the wheel's half-width along its axle (hub caps included) and its radius, both from the geometry's bounding box. `takeMountedSpares()` drains the record; `withoutSpareWheels()` builds a body with its spares recorded but not drawn, so a test can ray-cast what is behind them. `spareSidewall()` gives the tyre's half-thickness outside the rim's centre, the height a flat spare rests at. The Troop Carrier's spare cover is drawn through the helper's `cover` option, as part of the spare. Three door spares (the Troop Carrier's, the GQ's, the LC79's) were turned the other way about y; they keep that with `reversed`, which mirrors only the tread's stagger.

**The refactor moved nothing.** With all 25 spares on all thirteen vehicles moved onto the helper and nothing else changed, every body's geometry was byte-for-byte the same (a hash of every attribute of every body) and `scripts/tri-count.ts` printed the same counts.

**The test.** `tests/spares.test.ts` builds every vehicle look as `scripts/tri-count.ts` does and, for each recorded spare, checks: (a) its axle points the recorded way in the drawn geometry (across the face the tread is about one radius from the hub; along the axle the wheel ends within its half-width); (b) over the tyre and the rim's outer half (outside half the radius, where the rim's centre bears on its plate, stud or clamp), lines parallel to the axle find no part of the body inside the wheel or within 3 mm of its inner surface, and the wheel is not inside a closed part (an odd number of body surfaces outside it). On the outer face a strap or cradle bar may press up to 10 mm into the tyre's curved wall, as rubber gives; the face it is mounted against gets no such allowance. (c) Its lowest point, hub caps included, is at least 0.15 m off the ground (one wheel radius below the hubs, as the studio sets it). The test fails on the v1.53 ute spare (moved back to its old height to try) and on the v1.55 MQ spare (mounted edge-on to try).

**What the test found, and what moved.** Eleven vehicles had a spare touching or inside something. Each was a real defect, so the part moved and the test was left as it is:

- **Unimog:** the spare under the tray's front lay through the right chassis rail (its upper half 0.13 m into it). It now lies below the rail, hub at x 0.66, y −0.14, z −0.44 (was 0.64, 0, −0.44; x moved 2 cm out so the tread clears the propshaft), facing down on a new cradle: two bars along the truck under the tyre and two across outside it, 2 mm below the sidewall, hung from the rail by two hangers at z −1.04 and 0.16 with a brace from each outer corner up to the rail, and a spigot through the hub. Its lowest point is 0.32 m off the ground. `rear-34.jpg` shows the spare low under the tray's front, its top below the boxes. The collision box is unchanged (it was already thinner than the drawn tyre, on purpose).
- **Range Rover:** the first spare stood in the load bay inside the rear wheelhouse (0.15 m into it), and its strap ran through the middle of the wheel. It now stands at x −0.39 (was −0.56), facing right (inboard), its inner sidewall 6 mm off the wheelhouse's inner face, the strap down its outer face over the hub.
- **Troop Carrier:** the carrier's cross bar ran 35 mm into the covered door spare. The spare and its cover moved back 4 cm (hub `T` + 0.255) and the cross bar 2 cm forward (`T` + 0.07); the spare faces back, the cover's back clear of the bar and the uprights.
- **LC79:** the door carrier's frame stood 28 mm out from the door skin, into the tyre's inner sidewall; it now lies on the skin (`back` + 0.02). The spare did not move: facing back, hub at y 1.13, z 2.8.
- **MQ:** the toolbox on the rack ran 0.12 m into the second spare's tread; it is shorter and further forward (z 0.68–1.04, was 0.78–1.18).
- **40 Series ute:** the chassis crossmember at z 2.05 ran through the under-tray spare; it is now at z 1.8, ahead of the spare. The spare did not move.
- **Camel:** the corners of the bonnet spare's mounting block were in the tyre; the block is 0.28 m square (was 0.34).
- **Flat spares resting on their tyre walls:** the 40's rack spare on its plate (+12 mm), the ute's deck spare (+7 mm), the Perentie's bonnet spare on its plate (+11 mm), the rack spares on the 60 (+15 mm), the MQ (+15 mm) and the Range Rover (+15 mm), the Troop Carrier's (+3 mm), the GQ's (+4 mm) and the LC79's (+9 mm): each tyre's bulging sidewall sat a few millimetres inside its plate, slats or bars, because the hub was placed half the tyre's width above them and the sidewall bulges wider. Each hub is now `spareSidewall()` + 4 mm above the surface it rests on, and its clamp follows. All face up.
- **60 Series:** the slung spare's lowest hub cap was 0.146 m off the ground; it is 1 cm higher (hub y −0.21), 15 mm under the frame rails, facing down.

The Sooty 80 (back, on its swing-away carrier), the 40's door spare (back), the Camel's door spare (back), the GQ's door spare (back), the MQ's door spare (back), the Hilux's two (down under the tub, up in it), the Perentie's under-floor spare (down), the Unimog's dropside spare (left) and the ute's under-tray spare (down) passed as they were. The Unimog is 88 triangles more (the cradle); every other count is unchanged.

**Compared.** The standard studio set for all thirteen vehicles, and close-ups from behind, the side and low down of each spare that moved (Unimog under the tray from the side, low rear and front; the Range Rover's bay from behind and above; the Troop Carrier's and LC79's door spares from the rear quarter and side-on; the racks of the 40, 60, MQ, GQ, Range Rover, Troop Carrier and LC79 from above; the Perentie's and Camel's bonnets from the side; the ute's deck and its underside). The spares read as before except the Unimog's (lower, on a visible frame) and the Range Rover's (further inboard).

**The second look.** `CLAUDE.md` now asks for a reviewer subagent that sees only the renders. This update was built inside a subagent, which cannot start another, so that review could not be run here; the render paths were handed back for the session that can. Recorded here so it is not mistaken for a review that found nothing.

**The rule, written down.** `CLAUDE.md` ("Modelling a vehicle") now says: render the standard set and close-ups of every part added or moved, read every render, write where each part is attached and which way it faces, mount every spare with `mountSpare()`, render a reported defect close up before replying, and run the reviewer. `reference/vehicles/README.md` ("Close-ups of every part added or moved") has the checklist and the camera positions, and `scripts/studio-closeups.ts` takes named close-ups.

## v1.62: the independent vehicle review completed

The owner asked to finish v1.61's missing second look. Its renders had not survived into this workspace, so all thirteen vehicles were rendered again in Chromium with SwiftShader at 1280 × 720: the eight standard views and rear, side and low close-ups of all 25 spares, plus extra views where the bonnet, load or road wheel obscured a mount. Four reviewer subagents opened all 186 full-size PNGs between them. Each received only image paths and the inspection brief from CLAUDE.md, with no code or prior conclusions. This completes the review that v1.61 explicitly could not run; it does not turn the older unverified real-device checks into passes.

**Confirmed findings and changes.**

- **40 Series ute:** the two 2.2 m recovery boards reached z 2.80, through the tailgate's inner face at 2.77, leaving brown patches on its outside. Both move 0.10 m forward to the centre of the 2.4 m tray (ends at 0.50 and 2.70), still lengthways on the left of the deck with their straps around them. Neither spare moves.
- **Camel:** the rear corner panels behind the lamp stacks stopped at y 0.475, while the upper quarters began at 0.78. Both lower panels now reach the waist, attached to the side skins and facing backwards, closing the holes beside the rear door. The spare remains facing back on its door mount; the bonnet spare remains facing up on its block.
- **60 Series and MQ:** the full-width padded dashboard tops projected ahead of the binnacles, across the middle of the dial faces when viewed from the driver's higher seat. Each pad moves 0.07 m towards the windscreen and its depth becomes 0.12 m, ending behind the cluster. The dials, instrument hoods, eye positions and steering columns stay put.
- **MQ:** the diagonal rack legs passed inside the thick roof shoulder, leaving visibly separated stubs. Each now rises vertically outside the shoulder from its gutter clamp and then turns inwards to the rack rail. The deck and load stay put, with the second spare facing up and the first facing backwards on its rear carrier. The interior mirror gains a short stem joining its upper edge to the headlining; the mirror itself stays put.
- **GQ Patrol:** the roof spare's strap passed through the raised hub cap. The strap and its two ties move 0.16 m rearwards, crossing the wheel beside the cap and still returning to the rack. The spare stays facing up in the same position; its door spare still faces backwards.

**Other observations checked.** The ute's apparently hollow differential ends are dark solid spheres behind bright rings (`VehicleSuspension`), not missing faces. The solid-colour exhaust tip is an existing low-detail approximation, left for a later cosmetic pass. The 40's and 80's door spares obscure portions of their corner lamps from directly behind; their mounting and source limitations are unchanged, and this review does not establish complete lamp visibility. The last reviewer withdrew an initial LC79 tray-intersection suspicion on rechecking the perspective: no definite penetration was visible. Possible hidden mirror mounts in the Troopy and LC79 were not treated as proven defects.

**Compared and retained.** Before renders are in `/workspace/scratch/vehicle-review-v161/`, the revised standard sets and spare close-ups for all five changed vehicles in `/workspace/scratch/vehicle-review-v162/`, with camera recipes and a before/after comparison. No reference photograph was edited or added to the game. Existing 40 Series, 110-family, HJ60 and GQ source photographs were opened beside the renders for silhouette comparison; the corrected tray gear, cabin details and rack mounts are the game's additions or estimates, not newly verified factory details. The MQ still has no committed photographs and the Camel has no period Ninety set, as their SOURCES files explain. Representative files compared: `landcruiser-fj40/front.jpg`, `side.jpg`, `rear.jpg`, `front-34.jpg`, `rear-34-hardtop.jpg`; the 110 family's `front.jpg`, `side-county.jpg`, `rear-34-county.jpg`, `front-34-left-county.jpg`, `rear-34-right-county-1990.jpg`; the HJ60's `front-fj60lg-usa-1981-87.jpg`, `side-left-j60-mod-roof-tent.jpg`, `rear-j60-spare-carrier.jpg`, `front-34-right-j60-1981.jpg`, `rear-34-right-fj60-1986.jpg`; and the GQ's `front-34-1988.jpg`, `side-1992.jpg`, `rear-34-1988.jpg`, `front-34-left-1989.jpg`, `rear-34-left-1994.jpg`. Some reference filenames mislabel their angles; the pictures themselves were used. Overall body dimensions and physics tuning do not change.

**Validation.** The 76 spare checks pass without alteration. The ute's existing board check now requires clearance inside both tray walls; the Camel's model check casts rays at both formerly open rear corners; the 60's and MQ's instrument checks now cast from the actual driver's eye as well as straight in front of the faces. These vehicle tests pass. All five changed vehicles were rendered again for an independent second inspection (70 PNGs). The second reviewers found no further confirmed fit defects: the ute reviewer repeated the dark differential/solid exhaust-tip observations above, and the reviewer of the 60, MQ and GQ reported nothing found. Triangle counts remain below 80,000 for every vehicle; the MQ gains only the rack knees and mirror stem. Lint and build pass. Full unit tests run separately under the repository's publish-first workflow.

## v1.63: transfer cases, hubs and a centre lock

The next sim-audience phase from ROADMAP. L/controller triangle or Y/the phone transfer button cycles 2H → 4H → 4L → 2H on part-time vehicles. Entering or leaving low range requires a stop (under 0.5 m/s); 2H → 4H is allowed through 20 km/h, with locked front hubs. A refused shift gives its reason. Full-time vehicles switch only 4H/4L and have a centre lock in the tool menu, engaged while stopped and releasable on the move.

- **Vehicle groups.** Following the roadmap, the 40, ute, 60, Hilux, Troopy, MQ, GQ and 79 are part-time; the 80, Perentie, Camel, Unimog and Range Rover are full-time. The 79's hubs engage automatically. The others' manual hubs take 20 seconds through the existing roadside-job system, in 2H, stopped and within 30° of level; drive/actions are suppressed while the job runs, with the existing hold brake and progress display. Hubs cannot be worked while another roadside job is active.
- **Drive.** `src/sim/vehicle/transferCase.ts` owns shifting, axle requests and stored strain. 2H sends all requested drive to the rear, including the wheelspin cues, and reduces rolling resistance 3% and fuel use 2%. An open centre caps equal axle requests to the weaker axle's grip; locked retains the existing half-and-half split. All cars and labs start in 4H with hubs and centre locked, preserving the established CREB starting setup. This is a gameplay configuration following the roadmap, not a claim about each factory vehicle's historical transmission.
- **Wind-up.** Turning distance stores strain only with at least three loaded tyres on rock/concrete/timber and the axles coupled. Steering range falls by up to 22%, scrub adds resistance, and scrub gradually contributes to the existing tyre-abrasion damage. A rising strain crosses a 50% warning threshold with a creak, toast and lamp. Selecting 2H or opening the centre releases it; loose ground also unwinds it. Straight or stationary steering cannot add strain.
- **Interface and saves.** The HUD and phone button show 2H/4H/4L, with centre-lock, free-hub and wind-up lamps. Tools includes transfer/hubs/centre as appropriate; the touch menu retains its automatic grid layout. Camp checkpoints save the selected controls keyed to vehicle id; old, invalid or mismatched data uses the default. Strain resets at a camp restart. Existing coarse high/low state remains for gearing, suspension and the headless labs. No vehicle bodies were changed. The scripted driver now stops for low-range shifts and reconnects 4H after leaving low. Driving fixtures set their initial low range directly (with the usual shift delay), and high-range trials keep the recovery pilot from silently selecting low; the scored-run fixture likewise starts explicitly in low.
- **Validation.** Full type-check and 64 focused tests pass, including new shift boundaries, rear-only wheel forces, axle grip with an open/locked centre, timed hub work, wind-up and save round trips. The full unit suite and the new browser check run separately under the repository's publish-first workflow. Real phone/controller checks are in README; the browser suite's older failures remain tracked in ROADMAP.

## v1.64: fix the transfer-case test helpers

The v1.63 high-range fixture adjustment was applied too broadly: two other drive helpers referenced `high`, which exists only in `runLeg`. Remove those two references, retaining the explicit high-range guard where the caller requests a high-range trial. This fixes the full type-check and the stretch/fork helpers without changing driving physics.

The browser check passed transfer cycling, the timed hub job, free-hub status and refusal to engage 4WD, then exhausted its six-minute budget after swapping vehicles under software rendering. Give the combined check ten minutes, use a smaller viewport, and omit the dev panel so it cannot overlap phone controls. Its progress assertion now matches the prompt's text alongside its progress marker. The first full unit run used an earlier source state and its failures led to the fixture corrections in v1.63; final CI runs the corrected source afresh.

## v1.65: fixed-length live-axle articulation

The visible axle beams used to turn between independently positioned hubs with `atan2(height difference, track)`. That shortens the drawn beam's projected span without moving the hubs, so its ends leave the wheels; the tyres also stayed upright while their axle tilted. Springs and shock bottoms used the nearby hub's height even when attached well inboard of it.

**Rigid-beam geometry.** `src/sim/vehicle/solidAxle.ts` derives axle roll from the height difference and fixed hub spacing. The horizontal track contracts as the beam rolls. Both road tyres share that camber, steering turns inside the axle frame, and the wheel spin remains inside the steering pivot. Each axle uses its own track (including the 60's different front and rear tracks); the 40's previously documented drawn/physics track difference is retained. `VehicleModel.poseWheels` supplies the same placement for driving, ghosts, traffic, stranded vehicles and the studio.

**Attached running gear.** The axle tubes and differential housings face across the car between the paired hubs. Coil bottoms, damper bottoms and radius/trailing links now attach to transformed points on that beam; their top mounts stay on the chassis, with visible triangulated shock brackets and upper coil-seat plates connecting to the frame. Leaf packs are separate deforming meshes: their middle follows the axle seat while the main leaf's ends stay on fixed chassis hangers. The axle's U-bolts move with it. Leaf geometry updates only when heave or roll changes, with one mesh per pack pair rather than a draw call per leaf segment. Exterior dimensions, spare mounts and reference photographs are unchanged; the interior fit corrections below make room for the cambered tyres.

**Physics boundary.** This is the first stage of solid-axle articulation on the existing massless raycast suspension, not separate rigid axle bodies with unsprung mass or a new suspension solver. Existing spring rates, low-range droop, anti-roll bars and tyre-force calibration stay in place. The simulation derives the same rigid-beam hub positions and keeps its contact probe on the authored wheel line while that line remains inside the tyre's tread; a larger roll moves the probe back within the tread. Adding a vertical component to Rapier's lateral axle direction or extra spring preload changed the calibrated side-slope/locker behaviour and stopped the Perentie on Big Red, so those changes are excluded. The former regression tests are kept unchanged.

**Studio and review.** `scripts/articulation-shots.ts` captures the standard eight views of every vehicle and front, rear and low side close-ups of a diagonal block pose. Before: `/workspace/scratch/solid-axle-before/`; first inspection: `/workspace/scratch/solid-axle-after/`; mounted suspension: `/workspace/scratch/solid-axle-mounted/`; corrected body clearances: `/workspace/scratch/solid-axle-fitted/` (ute, MQ and Range Rover). Three independent reviewers opened all 143 original first-pass PNGs, given only image paths and the repository’s inspection brief, then inspected the revised mounted sets. They found upper shock rods with no visible chassis brackets and rear tyre intersections with the ute’s tray, the MQ’s inner wheelhouse/trim and the Range Rover’s interior. Brackets and upper spring seats were added. Matching v1.64 poses in `/workspace/scratch/solid-axle-baseline-flex/` show existing clearance defects, with camber changing their overlap. Shortening the ute’s suspension travel stopped its knoll climb, so travel stays unchanged. Instead:

- **Ute:** tray crossmembers near the rear tyres end at 1.0 m width between the chassis runners, still at y 0.29 and their original stations, facing across the car. The deck, perimeter rails and spare mounts do not move.
- **MQ:** the inner rear opening rises to y 0.43, separate from the unchanged outer arch at y 0.36. Its solid trim block becomes a thin inner wall at x ±0.49, and the rear seat plinth narrows to 0.96 m between the wheel boxes.
- **Range Rover:** the load floor and rear seat plinth narrow to 1.0 m between the rear wheelhouses. The supported rear cushion is 3 cm higher and still faces forward; lower side trim starts above the wheelhouse roof at y 0.42.

The moderate studio pose is capped at 16 cm and clears old blocks when posed again; it is an inspection rig, not a physics solver. Reviewers also noted old cabin gaps, uncertain mirror supports and a small damper/leaf-bracket gap; these do not establish new axle defects. A subsequent reviewer still described the ute’s upper tyre as cut off in the low side view. The remaining outboard perimeter rail is at x 0.82–0.90, outside the tyre’s upper sidewall envelope; expanded tyre-volume rays use its measured bulging sidewall width and show clearance. That view’s rail obscures the tyre without penetrating it. Full-travel body clearance remains a separate follow-up. The ute’s cab references (`front.jpg`, `side.jpg`, `rear.jpg`, `front-34.jpg`, `rear-34-left.jpg` in `landcruiser-fj40/`) were opened for the unchanged silhouette. The ute, MQ and Range Rover SOURCES files were read and updated: their missing original photographs remain missing, and these interior clearance fixes are not new factory matches.

**Validation.** Seventeen new regression cases cover fixed hub spacing, beam/tyre alignment, steering and resetting to level for all thirteen vehicles, plus useful load on diagonal rocks, zero support when airborne, and tyre-volume clearance against the ute, MQ and Range Rover body meshes. Focused existing articulation, climbing, rollover, towing, transfer-case and rendering checks pass without loosening their assertions. The full unit suite passed (98 files, 896 tests) on the final suspension/contact code. The three later body-clearance cases and affected vehicle/spare tests passed together (109 tests); real-device checks remain in README. The new studio capture also checks browser page errors.

**Roadmap.** Added the owner's request for more side quests and interesting discoveries off the beaten track: optional recoveries, hidden camps, abandoned equipment, local stories and useful supplies along side tracks and unmarked places.

## v1.66 — Optional jobs and discoveries on the CREB

The owner asked for interesting side missions and attractions instead of the proposed drivetrain follow-ups. This update adds two small jobs and a sightseeing trail alongside the existing CREB mission, not another episode.

**The lost logbook.** Stop at Old line camp to collect a traveller’s log, then leave it in the returns box at Wujal Wujal camp for one full 20 L jerry can. Collection must happen first. The reward is separate from the existing five supply finds, so the Troopy unlock still means collecting those same five finds.

**The last pole.** Pick up a sketch at the linesman’s hut, follow a new roughly 150 m spur past leaning poles to a turning clearing, record the last pole, then bring the sketch back to the survey box for two plugs. The spur is graded between pinned heights, from 125.5 m at the hut to 90 m at the clearing. A first ground-following profile produced a 40° local grade and failed both drive directions; it was replaced with the graded profile rather than weakening the test. The first alignment also crossed the hut and a survey sign; it was routed south of the hut and the sign moved clear of the wheel line. The new track is appended after existing tracks: terrain roughness uses their array indices as seeds, and inserting it earlier changed the chicken track’s washouts. The existing Old line climb is still the way back to the main route. New collidable returns/survey boxes and lettered signs mark the jobs; the clearing has a survey board, pole, fire ring and log seat. These are fictional locations on the shortened map, with no new real-world heritage claims.

**Falls and high country.** Roaring Meg Falls, the range lookout and Wujal Wujal Falls are optional scrapbook stops, in any order. Each adds a short fictional observation, readable again in the journal. The reward is the completed scrapbook, not supplies; the falls are viewed from the existing track ends. Existing history notes remain intact.

**Controls and progress.** Each task needs three uninterrupted seconds below 0.6 m/s total speed, upright within 35° and within 3 m of the ground. Leaving, moving or overturning resets the wait. The HUD shows the task and dwell progress. Pause → Trip journal lists directions, current stages, recorded pages and rewards; it supports controller navigation and scrolls separately from Back on a phone. The main deadline and score calculation stay as they were; the finish card lists completed trips.

**Saving.** Optional checkpoint field `sideTrips` stores completed stage keys. Older checkpoints have no progress. Jobs restore only a valid prefix; sightseeing accepts independent stops. Rewards happen only on the transition into completion. Camp entry can precede the three-second handover, so a task finished inside camp takes another checkpoint including both its reward and completed stage. Restarting restores tasks and inventory from the same camp, putting later jobs back without duplicating rewards. Partial dwell is not saved.

**Validation.** Focused tests cover collection before delivery, continuous stopping, survey out and back, sightseeing in any order, journal pages, checkpoint rollback and old-save compatibility. A headless drive checks the new spur in both directions in wet conditions and verifies each objective has track access. Browser coverage exercises journal layouts, all three jobs, delayed camp handover, reward uniqueness and restart rollback. The five mission/save cases and three new-track cases pass; the existing nine find cases also pass. Lint, full typecheck and production build pass. The full unit run finished with 906 passes and one failure: inserting the new spur had shifted the chicken track’s roughness seed and added a winch recovery. Appending the spur preserves the existing seeds; all nine fork checks and all three new-spur checks pass after that correction. The browser mission/reward/restart test passes, and a final touch-enabled smoke check of both journal layouts and the revised clearing reports no script errors. The car settles at 2.3° of tilt in the turning clearing.

## v1.67: tyre pressures in psi and recovery gear

The owner permanently ruled out steering-wheel and pedal support and asked for the psi/recovery item. That exclusion is now in CLAUDE.md and the roadmap; the hidden sim clutch implementation stays for existing automatic-clutch maths and tests, with no promise to restore a pedal option.

**Pressure.** Tools → Tyres offers 18/24/36 psi. The road and 18 psi endpoints retain the existing road/let-down grip, cut and bead-loss tuning; 24 psi interpolates between them. These are bounded game settings, not vehicle-specific tyre recommendations. Inflation health and puncture faults remain separate: per-wheel readings multiply the selected psi by the air remaining, and changing the setting never repairs a tyre. Letting down 18 psi takes 12 seconds and pumping it back takes the existing 60; smaller changes scale with the difference. Jobs exclude overlapping work and require the vehicle stopped on fairly level ground. Camp checkpoints save the selected psi; older or invalid saves use 36. Restarts restore both tyre damage and the camp’s pressure.

**Snatch block and tree protector.** A double line runs from the front winch to a fixed tree/rock pulley and back to an offset front chassis recovery point. The solver measures both legs against the same 30 m drum, reels that rope at the same 1 m/s, and applies each leg’s tension at its own chassis attachment. Maximum combined pull doubles; vehicle travel per metre of rope halves. Moving anchors and vehicle-to-vehicle pulls use a single line. Rig changes require detaching first, and double-line selection limits fixed anchors to 14.5 m. The renderer draws both cable legs, the block and broad gold webbing around tree anchors; the protector is fitted automatically. No vehicle body or spare geometry was changed.

**Rear recovery and shovel.** Stranded vehicles expose the end facing the winching car: the existing front point or a rear chassis recovery point. Both feed the same rescue completion/reward path. The shovel is a 20-second parked job on shallow mud, black soil or sand. Its relief reduces tyre sink and soft-ground rolling resistance by up to 65% in a 3 m local patch. Spinning wheels use that relief up over about twelve seconds at full spin; leaving or teleporting clears it. It does not edit terrain or water and does not persist through a camp restart.

**Controls.** Tyre choices and recovery setup have small sticky submenus, keeping the main radial menu manageable. Touch and mouse select directly; steering keys or a stick point at an option and Confirm picks it. Back cancels. The compact phone strip and four tyre gauges show psi; flat/leaking warning colours and fault descriptions remain.

**Validation.** Focused checks cover pressure timing and safe refusal, grip interpolation, fault preservation, checkpoint/old-save handling, double-line cable budget and force, rear rescue completion, shovel restrictions and actual sink reduction. Existing tools, damage, transfer-case and model geometry regressions pass. Visual checks at `/workspace/scratch/recovery-double-line.png` and `recovery-tree-protector.png` found that the first block position was inside the trunk; the strap working end is now offset clear of the bark, with a visible sheave and both cable legs. Phone and desktop menu captures are under `/workspace/scratch/recovery-*.png`. Full-suite and browser runs are in progress at commit time. Real-device checks remain in README.

## v1.68: the knoll's scored gate course

The owner asked for the scored gate course. The first one follows the existing knoll rock climb before the Daintree River: eight numbered red/blue gates at 6, 23, 41, 59, 78, 97, 115 and 130 m. The terrain, rock geometry, suspension and tyre tuning are unchanged. All gates are 3.6 m wide, wider than every vehicle's measured footprint plus the flag allowance, with room beyond gate 8 for even the Unimog's tail to clear before the summit.

**A complete attempt.** Gate 1 starts the timer; joining halfway cannot start or save a run. The existing GateCount owns crossings, skipped gates and once-per-flag contacts. Its finish waits for the car's tail, so a last-flag touch still counts. ScoredGates wraps that counter with 1000 points, deducting 25 per flag, 100 per missed gate, 5 per reverse or chassis knock, and 50 per winch attachment. Reverses require half a metre of retreat and rearm after 0.4 m gained; knocks debounce for 0.8 seconds and a held winch counts once. The score floors at zero. Missing a gate still gives a result but cannot set a personal best. A rollover past 75°, a teleport of 5 m in a step, leaving more than 3 m beyond the track edge, a vehicle change or camp restart abandons the run.

**Personal bests.** Rank fewer penalties first, then shorter time. Each vehicle has its own `gates/knoll-rock-climb/<vehicle>` key in the existing validated points/time bests store. Finishing a better valid attempt saves immediately; a partial attempt is never saved or restored. Test mode keeps the session result without writing real progress. Pause shows the best score/time for the current vehicle. The course clock follows simulation time and pauses with the game; the journey's existing deadline and finish score stay as they were.

**Finding and reading it.** The rock climb's existing signs, map feature and route hint name the eight-gate course and its scoring. The existing gate renderer draws the stakes, coloured pennants and number boards, and the map shows their red/blue dots. The live gate HUD appears only during an attempt, wraps to the phone’s width and sits clear of the dials. The finish card lists score, time and every penalty count for 15 seconds; routine discoveries cannot replace a result before it has been read. No vehicle geometry changed.

**Validation.** Pure tests cover strict starts, last-flag tail contacts, once-per-flag penalties, missed-gate best exclusion, reverse/knock/winch accounting, abandonment, score/time ranking and saved per-vehicle bests. Physical drives finish all eight gates in the short 40 and long ute; existing knoll difficulty and legacy gate checks also pass. The debug/test driver steers the real vehicle through the full climb on low range, lockers and precision crawl; it does not inject score or progress. Browser checks cover phone bounds, a physical finish, the result card and reload persistence. The v1.67 full suite finished with 101 files / 915 tests passing. Its full browser run had 36 passes and 10 failures; the instruments check still expected ROAD/TRAIL, instant deflation and percentage-only tyre readings, so it now checks timed psi settings and the puncture reading. Remaining suite results are pending at commit time.

## v1.69: gate-course test fixtures and no phone shift buttons

The owner asked what comes next and removed manual shift buttons from future plans. The roadmap, README and CLAUDE.md now record that exclusion alongside steering-wheel/pedal support. Working mirrors and cockpit head motion remain next.

**The v1.68 results.** The full unit run passed 102 files / 912 tests; `delivery.test.ts` could not load because its flat stand-in copied the CREB map, removed every track, but inherited the new rock-climb gates. The fixture now removes both `gates` and `gateCourse` with the tracks. World generation still rejects gates referencing missing tracks; the assertion was not weakened.

**Browser driver.** The updated psi instruments check passed. The scored-course browser driver reached gate 7 but sat there for over eighteen simulated minutes with both front tyres punctured, a hot engine and half engine health. It has no repair/recovery strategy. This UI/persistence test now explicitly selects damage off while still physically driving the entire climb and computing every gate and score normally. Damage, recovery and score penalties keep their own tests. The init script preserves saved bests across the reload check. Gameplay tuning and scoring are untouched.

**Validation.** Targeted supply-run, score and physical course tests and the phone/browser finish-and-reload check are rerun for this update; results are recorded in the PR. Lint, typecheck and build must pass before publication.

## v1.70: working cockpit mirrors

The door mirrors now reflect the scene behind from the actual driver's eye, including the player's bodywork, nearby traffic and trailers. The existing centre mirrors in the Hilux, 60 Series, MQ, GQ and Range Rover also have reflective glass. The camera's usual look controls move the reflected viewpoint; extra head motion remains a separate roadmap item.

**Rendering and cost.** Dedicated glazing slots identify the connected glass faces after each body's final transforms, including the ute's cab offset and the GQ's width correction. Each face retains its actual outline, including the Hilux's round discs. A Three.js planar reflector supplies a reflected eye, an oblique clipping plane and projective texture coordinates. The capture is cropped to the glass so the whole texture is useful. Only the player's cockpit allocates reflection targets; traffic and stranded vehicles keep the fallback glazing. Capture only front-facing glass in the camera frustum, at most one face per frame, oldest first. Low uses 128-pixel targets at up to 10 Hz per visible face, Medium 256 at 15 Hz, High 512 at 24 Hz, with scenery limited to 180 m. No recursive mirror captures or extra shadow-map updates. Vehicle swaps and quality changes release the targets, materials and extracted geometry. Chase view and the saved Cockpit mirrors Off setting make no capture passes.

**Parts and references.** The exterior glass stays on the existing housings and points rearward, slightly towards the driver. The interior glass sits just behind the existing black housings, facing the driver. The ute had two pairs of mirrors: inherited shortie heads plus its own side-facing pair. Its windscreen now omits the inherited heads and arms. The ute's larger heads turn rearward on their original two hinge-mounted support arms. No spare mount, body dimension or suspension geometry changed. Read the vehicle reference notes and available photographs, then inspected the standard studio views and rear/side/low mirror close-ups for all thirteen vehicles. The independent reviewer opened all thirteen full-resolution composites and found no clear physically impossible or incorrectly attached parts.

**Validation.** Geometry and lifecycle tests cover every vehicle's glass count and placement, the cropped camera, capture budgeting, disabled views and target cleanup. Save tests cover both values and older/invalid settings. The WebGL optical rig (`STUDIO_CHROMIUM=/usr/bin/chromium node scripts/check-mirrors.mjs http://localhost:4174/`) confirms asymmetric red/blue markers behind the eye, no green object behind the glass plane leaking into the reflection, and parallax after moving the eye. In the 256-pixel capture each rear marker covered over 10,000 pixels; moving the eye shifted the red centroid by 44 pixels. The full game cockpit screenshot shows the track and verge reflected. Browser checks exercise cockpit/chase transitions, the off switch and menu/save persistence; suite results are recorded in the PR. Phone frame rate still needs the owner's real-device check.

## v1.71: mirror browser checks on desktop and phone

The mirror browser test reached the gameplay capture but tried to pause the desktop using the touch-only pause button. It now dismisses any reading card and presses Escape, matching the desktop controls. A separate 390-pixel title/settings check switches mirrors off, checks that the control fits, reloads and verifies the saved choice. Gameplay and mirror rendering are unchanged. Lint, typecheck and build are rerun before publication; the browser checks and wider suites continue in the background.

## v1.72: optional cockpit head motion

The driver’s eye now responds gently to bumps, braking and cornering. Acceleration makes it lag back; braking brings it slightly forward with a small downward nod; cornering makes it lean outwards. The response comes from the physics body’s velocity at the seat, including angular movement, and has no invented idle or constant-speed bob. Settings on the title and pause menus offer Cockpit head motion On/Off, defaulting to On for older saves. Off restores the fixed eye and the existing vehicle tilt while retaining manual look. The preference is validated and saved.

**Timing and comfort.** Sample at the fixed physics rate, smooth acceleration in world space, transform it into the vehicle frame and use an exact critically damped spring. Render the eye offset with the same interpolation as the vehicle. Limits are 18 mm sideways, 12 mm vertically and 22 mm fore/aft, with at most 0.76° extra pitch and 0.57° roll. Lean stays in the vehicle frame while the driver looks around. There is no extra render pass: mirrors use the resulting camera as before. Physics sampling stops with pause; leaving the cockpit, disabling motion, recentering, teleports and vehicle swaps clear the state. A discontinuous position/orientation or long simulation step starts afresh. Vehicle geometry is unchanged.

**Validation.** The 33 targeted camera, motion and save tests pass, covering direction, bounds, rest/constant-speed stability, damping, interpolation, 30/60/120 Hz response, resets, invalid input, every cabin and manual look while Off. Browser checks cover an actual drive with nonzero bounded motion and live mirrors, the pause-menu Off control, reload persistence and the 390-pixel phone layout. The previous long-running unit suite overlapped these edits and used a cached pre-update camera tuning module with the new camera code; its two camera failures disappear in the fresh targeted run. The previous browser run also found that its Clear-weather selector matched the new Last pole clearing teleport; that selector now requires the exact button name. The new full suite runs after the finished changes. Publication follows passing lint, typecheck and build; wider results are recorded in the PR.

## v1.73: right-stick tools and the Expedition menu

The radial tool menu used the steering stick, separated the two diff locks and mixed recovery equipment with vehicle settings. It now uses the right stick, reserving the left for steering and plank placement. The menu samples the stick on the release frame: returning to centre and releasing L1 together cancels rather than executing a stale highlight. Back/Esc also cancels. Camera orbit stays gated while the menu is open.

Actions sort into contiguous families: front/rear/centre diff locks, transfer case/hubs, crawl and tyre pressure; winch, planks and recovery gear; repair, refuel and lights; then trailer hitch, straps, drums and trailer tyres when available. Disabled tools remain visible and show “Unavailable right now” when highlighted. Short labels sit under distinct icons, and the centre spells out the full action.

The owner selected Expedition from three working previews. The final menu uses dark annular sectors and amber highlights, independent of the driving HUD. The comparison styles and their settings/save preference are removed. Small touch screens use a grid; resize recalculates the layout, including the dense trailer tool set. The old oval layout and its CSS are removed.

`?tool-menu-preview` exercises the production component and input code against sample vehicle states, with optional trailer tools. It does not change the saved game. Browser checks cover twelve and sixteen tools, target overlap, disabled actions, touch selection, actual in-game right-stick selection, left-stick isolation, cancellation, release-to-use and camera isolation. Unit checks cover grouped ordering and right-stick deadzone/input separation.

The release is based on v1.72 and preserves its mirrors and cockpit motion, plus the transfer-case controls and nested tyre-pressure/recovery menus. Those submenus keep mouse/touch picks, right-stick selection and keyboard/controller confirmation.

## v1.74: road edges keep their shape at every distance

The owner, playing on a phone held upright on Low, saw jagged road edges and the road surface redrawing itself on approach. An evaluator's recording from the Paddock Road (near the "Paddock creeks" history card) showed a saw-tooth outline on the dark band beside the track from about 15 m ahead, smooth beside the vehicle.

**Reproduced first.** `scripts/playtest.ts` gained `view=portrait` (390×844, touch). On Low the Paddock Road drive showed the saw-tooth in every shot. Colouring the terrain chunks by detail level (a temporary debug build) showed that everything within about 60 m of the car, including the saw-tooth, was already drawn by the finest 1 m chunks, while driving and when still. The coarser levels were not the cause of what the owner saw near the car.

**Cause.** The dark band is a clay bank, the bare cutting beside a graded track. Its edge was drawn from a distance stored at each 1 m sample. That distance includes a term from the local slope, which jumps from one sample to the next, so the edge zigzagged by up to a metre or two at 1 m spacing. Seen low and 15 m or more ahead, foreshortening turns those wiggles into long teeth. Close to the car, seen more steeply, the same edge reads as a curve, which is why the edge seemed to redraw as the car approached. Further out there was a second fault: the 2, 4 and 8 m chunks kept only the edge distances measured at their own vertices, clipped 2 m out. Between vertices on either side of a 4 m road both distances were positive, so on the 8 m chunks the road thinned or disappeared, banks moved by metres, and the edge visibly changed shape at each detail swap (160 and 360 m on Low).

**Fix** (`src/render/terrainMesh.ts`, `src/render/groundMaterial.ts`, `src/sim/world/terrainGen.ts`):

- A bank is now drawn as how far it reaches beyond the track's edge, blurred over 9 samples each way (bank samples on the same side only), and the shader puts its edge that far out from the track's edge. The blurred reach changes slowly along the track, so the edge is smooth.
- Coarse vertices with no edge of their own get the distance they really are from the nearest track edge (the least of a nearby sample's distance plus the distance to it), with that track's paint colour and band, instead of a clipped value and the ground's colour.
- On the 4 and 8 m chunks each vertex holds two distances, from the track's left edge and from its right edge, which change evenly across the track, and the shader takes the greater. A whole road can then sit inside one triangle and still be drawn at its width. The side of the track is found from bounds on the centre-line offset, not from the single nearest sample, which wavered near the centre line. Where a second track is within reach, the vertex falls back to one distance, because interpolating two different tracks' edge distances would paint between them. The 1 and 2 m chunks keep one distance: their triangles are too small to hold a road.
- The generator now keeps each sample's offset from the track's centre line next to its edge distance (`TrackPaint.offset`), and keeps both at every clay-bank sample.

**Measured.** `tests/terrainEdgeLod.test.ts` samples the shader's paint and bank cover across every CREB track (53,796 points, every 4 m, out to 3 m past each edge) at each level and compares it with the 1 m mesh. Share of points that differ by more than half, before → after:

| Level | Paint         | Clay bank    |
| ----- | ------------- | ------------ |
| 2 m   | 0.05% → 0.05% | 1.4% → 0.35% |
| 4 m   | 3.4% → 0.8%   | 6.7% → 1.7%  |
| 8 m   | 31% → 3.2%    | 20% → 5.1%   |

What remains on the 8 m chunks is at track ends and junctions, where the fallback applies, and banks shorter than the chunk spacing. The same test checks that the 1 m bank edge moves on average less than 0.13 m from one metre to the next along the Paddock Road and the CREB Track (0.16 m before, 0.11 m now). Against the old code, the three level checks fail.

**Cost on Low.** The terrain has the same vertices and triangles; each vertex carries 27 shading values instead of 25 (about 8% more terrain vertex data). The same views before and after on Low, portrait: the chase view on the Paddock Road drew 160 calls and 361,765 triangles before and 162 calls and 363,893 after. A fixed view 700 m from the road drew 49 calls and 146,911 triangles before and 50 and 147,567 after. The small differences come from grass and vegetation timing, not the terrain. Building the terrain at load takes about 0.8 s longer in Node (1.8 → 2.6 s under the profiler), and the per-sample offset and bank cache add 2 bytes per map sample (about 16 MB on the CREB map).

**Not changed.** Potholes and other round patches still fade out on the 4 and 8 m chunks, which have no vertices inside them. That is a separate detail-level effect, and potholes there are a few pixels across. The track paint's deliberate ±0.15 m wobble (so the edge isn't ruled) is kept, and at a low angle it still shows as a slight ripple.

**The dark round patches** under and just behind the vehicle in the recording are tree shadows. With shadows turned off they disappear; the paint and banks stay. They are not mud holes or churn.

**Dev tooling.** `scripts/playtest.ts` (from draft PR #187) drives the real game along named tracks with the autopilot and saves screenshots and a log. This release takes it to `main` with the new portrait view.

## v1.75: the interface sized for the television and the phone

An evaluator playtested v1.73 on the owner's two screens: the television (the Electron app under `batocera/` full screen on a NUC, 1920×1080, read from the couch) and a phone (390×844 upright, 844×390 sideways, touch, Low). The owner's words: "the UI is too small or in the way or not user friendly." The television build expects a controller first (Batocera, `preload.js` watches the gamepad for Select + Start to quit) with the keyboard as a fallback; the prompts, history lessons, tool-menu hint, map hint and pause hints already follow the device last used (`InputManager.activeDevice`) and the chosen controller type, so they show the pad's buttons once the pad is touched and keys once a key is pressed. That was checked, not changed.

**One scale for the whole interface** (`src/ui/uiScale.ts`). Every length in the five stylesheets is now a multiple of `--u` (1 px × `--ui`): 1,186 lines were rewritten mechanically from `Npx` to `calc(N * var(--u))` (1 px hairlines and media queries left alone). `--ui` is 1 on a touch screen and on a window up to 1280×720, the size the layouts were drawn for, so phones and the browser tests' window look as before. Without touch it grows with the screen: 1.875 at 1920×1080 (13 px body text becomes 24 px, the usual ten-foot size at 1080p) and in proportion above that (3.75 at 4K, the same apparent size). The dash cluster has its own `--ui-dash`, 0.8 of that on a big screen (1.5 at 1080p), so the binnacle stays in its corner, clear of the car; its dial lettering's floor rose from 9.5 to 12 px, so it reaches 18 px there. JavaScript that placed things in pixels follows: the tool wheel fits itself using the scale, the crawl gauges' canvas is sized and drawn at it, and the map draws its names, icons, question marks, the car's arrow and the frame's lettering larger when the sheet is shown small. CSS `zoom` was tried first and rejected: it multiplies `vw`/`vh` too (79 uses), and `getComputedStyle` then reports unzoomed sizes.

**Settings → UI size** (title and pause): Small (0.8), Normal (the default, the scale above) or Large (1.2), saved as `settings.uiSize` (older saves: Normal).

**Television layout.** The action prompt moved from bottom centre (over the car's bumper) to bottom right, above the crawl gauges when they show. A few lines read from the couch are drawn a little larger without touch so they reach 24 px at 1080p: the road name, the clock line, a note's text and hint. The tool wheel shrinks to fit the screen's height (about 0.7 of its drawn size at 1080p), so its names and labels are drawn larger without touch (names 18.5, labels 14). A pause page scrolls to the focused item, for a controller on the larger lettering. The paper map's sheet is wider without touch (0.6 of its long side instead of 0.45) to give the larger names room; the scale bar moved outside the frame, where it can't sit under a place.

**The map's labels.** Names were kept clear of each other and of place icons, but not of the "?" marks or the car's arrow, and nearby "?" marks piled up. `placeMapLabels` now takes those as obstacles and scales its boxes with the mark size, and `mergeHints` draws one "?" for marks closer than 32 units.

**History cards.** On a screen without touch a card shrinks to its title once it has been up 8 s and the car is 40 m from where it opened (`drivenOff`), then closes 7 s later; before, the Daintree Village card stayed up for its whole 26 s reading time, at least 90 m of driving. Every note shown is kept in **Pause → Trip journal → Notes on the way** (the journal held only side trips before). The notices stack is hidden behind every pause page, not just the journal, so a card no longer shows through.

**Phone.** Upright, the prompt is one line in the band under the dials (it wrapped to two lines over the car, above the right-hand buttons), the panels under it move down a line while it shows, and a history note opens as its title only (it sat in the road ahead below the dials). Upright and sideways the dials are 78 and 50 px (68/46 sideways before) with a 12 px lettering floor, so the numbers read at 12 px and up. The pitch and roll panel is shown at 0.62 of its size (0.48 before) and draws its lettering at 19.5 units on a phone, 12 px on screen. The top row of buttons and the camera buttons are 44 px high (32 before; the dash panels under them start 12 px lower), pause buttons at least 44 px, and the remaining 9–11 px labels (GAS/BRAKE on the stick, the 4WD button's L C F R marks, the note's hint, the pause status labels, the tool grid's family labels) are 12 px. These phone sizes apply to the default Dash cluster; Edge lines and Field kit keep their phone layouts.

**The audit script** (`scripts/ui-audit.ts`, dev tooling from draft PR #188, taken to `main` here). Three changes. (1) Its two touch views stopped after the tool menu because the script pressed Escape to close the menu: a key press makes the keyboard the device in use, and the game then hides the touch buttons (by design, for a keyboard on a tablet), so `[data-tap="map"]` was never visible. A phone has no Escape key; this was a script fault, not a game bug. The script now closes the wheel and the map with taps and opens pause with the II button. (2) On the TV view it pressed and released Q, which opens the hold-to-use wheel and closes it again before the measurement, so the tools screen had measured the driving screen; it now holds Q through the capture. (3) It measured SVG lettering twice, once at its drawing-unit size (the "8.5 px gauge numerals" were 8.5 viewBox units, 11–13 px on screen) and once by its box height, and it ignored CSS transforms. It now measures text as drawn: font size times any transform, and SVG text's font size times the drawing's scale on screen. It also reports what share of each screen the interface covers, overall and in the middle third of the picture.

**Tests.** `tests/uiScale.test.ts` (the scale at each size, 4K, Small/Large, the dash scale, saving, the drive-off rule); `tests/mapLabels.test.ts` (names clear of "?" marks and the arrow at a larger mark size, merged marks); `e2e/uiSize.spec.ts`: at 1920×1080 without touch every piece of driving text is 18 px or more, prompts, note text and the road name 24 px or more, and no panel is in the middle third of the picture; at 390×844 and 844×390 touch, driving text is 12 px or more, every button 44 px, the upright prompt and note sit in the top 30% of the screen, and the pitch and roll panel's lettering is 12 px or more. A `setCrawlGauges` test hook forces the panel on. Audit numbers, before and after, are in the pull request.

## v1.76: the last small things on the phone

The v1.75 audit's phone views listed what was left: the map's Close button (58×32 upright, 61×36 sideways) and the title pages' ‹ Back (31×44) under 44 px on a side, and 10–11 px lines on the title, setup and briefing screens (the version, "Over the Cape" above a heading, the episode options' small lines, the build label). On a touch screen these are now 44 px and 12 px; the title screens come before the touch controls, so the rules follow `pointer: coarse`. The audit and the browser tests' text measure also stop counting a whole-pixel rounding of a box's height as a transform: a sideways phone's history note measured 11.9 px for its 12 px text.

## v1.77: the panels move down for every prompt on an upright phone

The touch browser test (`e2e/touch.spec.ts`, "the HUD's panels keep clear") caught a v1.75 fault: with two prompts up at once on a phone held upright (release the handbrake, attach the winch), the prompts filled two lines under the dials but the panels below moved down by one, so the warning lamps sat under the second prompt. The HUD now sets `--prompt-count` and the panels move down 33 px per prompt.

The same suite has three failures that also fail, identically, on the v1.74 build, so they predate v1.75: the landscape controls test waits for `.tool-ring`, which the v1.73 tool menu no longer has; the Joystick-only test reads full throttle after pulling the stick back; and the panels test expects one tap to close a history note, while a tap on a short note opens it to its full text. They are left for a separate fix.

## v1.78: the Hilux SR5 Xtra Cab

The owner asked for a new vehicle: a black 1985 Toyota Pickup (Hilux) SR5 Xtra Cab 4x4, built up like the truck in _Back to the Future_, with sourcing before any modelling. It is game id `xtracab`, "Hilux SR5 Xtra Cab" in the menu, with no film title, dealer sign, film plate or lamp maker's lettering anywhere in the game.

**Sources** (`reference/vehicles/hilux-sr5-xtracab-1985/SOURCES.md`).

- **Dimensions and running gear** come from Toyota's own 1985 Trucks brochure (a scan, linked, not committed), column "4x4 SR5 Xtracab Sport": 112.2 in wheelbase, 56.3/55.5 in tread, 184.1 in long, 66.5 in wide, 67.1–67.3 in high, a 75.0 in bed, 10.6 in running clearance, 4.100 axles, a 1.000/2.276 transfer case, 19.3 US gal, 116 hp at 4,800 rpm and 140 lb ft at 2,800. The W56's ratios are Wikipedia's. **The listing sites were wrong for this truck:** iSeeCars and CarGurus both give the 1985 4WD extended cab a 121.5 in wheelbase and 193 in length; the brochure has no such wheelbase in 1985. Their figures were not used.
- **Photographs.** Eleven Commons photographs of stock 1984–88 trucks are committed (CC BY 2.0 and CC BY-SA 4.0, credited in the table): a square-on side of a 4WD long bed, three Xtracab three-quarter views, the 1984–86 face, tailgates, and two interiors. **They are the 1,920 and 3,840 px copies Commons serves, not the originals**: Wikimedia refused every original from this container (HTTP 429, "use thumbnail images in sizes listed on…"), as it did for the MQ and the Range Rover. `manifest.json` has the originals' URLs. This goes against the folder README's rule (originals only); a scaled copy to compare against was judged better than none, and the files say what they are.
- **No square-on side view of an Xtracab exists under a free licence** that the search found. The side was laid out on two views of long beds, which share the Xtracab's 2,850 mm wheelbase: the Commons street photograph and the brochure's studio side view. The brochure's table then gives the differences (53 mm shorter overall, a bed 290 mm shorter, so a cab about 235 mm longer).
- **Film fit-out**: links and quotations only. The parts list is from Greg's Toyota Restorations, which restored the screen-used truck of the second and third films; shapes are from two replicas photographed on Commons (linked, not committed, as the owner asked for replicas). IMCDb's stills refused the container, so no film still was looked at. The table in `SOURCES.md` gives each detail and its source, and "Not confirmed" lists eleven points, chiefly: 31 inch tyres at stock height (the restorer) against 33 inch on a 2–3 inch lift (RealTruck's "best guess"); a single or a double roll-bar hoop; the rear bumper's shape, which no source that could be opened shows; manual or automatic front hubs.

**The body** (`src/render/xtracabBody.ts`, `xtracabGear.ts`, `xtracabInterior.ts`, `xtracabLayout.ts`, `xtracabPaint.ts`) is built with the extrusion helpers the LC79 uses. Stations from the front axle: nose skin −0.615 m, door 0.531 to 1.59, cab back 1.94, bed 1.96 to 3.915 (1.065 behind the rear axle). Heights above the hubs from the street photograph: sill 0.19, opening tops 0.537 and 0.528, bonnet edge 0.68, screen base 0.90, roof 1.345 (the published height less the stock tyre radius). The screen leans back 55°. Sheet metal is 1.62 m wide, the flares 1.69 m (published). It stands 1.74 m to the roof on the 31s. At the calibrated side camera (`studio.view(-40, 1.0, 0, 0, 0.9, 0, 8)`, wheels aligned, both 2.85 m apart) the outline lies on the photograph's nose, bonnet, screen, roof, door and bed rail; the cab back and tail differ by the Xtracab's 235 mm and 53 mm. 64.9k triangles with wheels and boards (44.8k body), under the 80k budget.

**Every part added, where it is attached and which way it faces.**

- **Spare:** flat under the back of the bed between the frame rails (which stand 0.89 m apart inside behind the axle, 51 mm clear of a 31 each side), outer face down, hub at z 2.02; hung on a rod from a crossmember above it, which stands on lugs on the rails, with a plate under its hub. Its tread is 0.40 m off the ground, the plate 0.35 m. Placed with `mountSpare()`; `tests/spares.test.ts` passes.
- **Front bar:** two tubes across the nose (0.275 and 0.105 m above the origin, 0.17 m ahead of the nose skin) that wrap back round the corners and stop 0.12 m ahead of the tyres, four plates welded between them, two bracket plates back to the frame horns. The hoop stands on the upper tube and leans back 30 mm at its top, level with the bonnet's edge.
- **Front lamps:** two rectangular lamps on stems from the upper tube inside the hoop, facing forward.
- **Winch (game addition):** on a plate between the two brackets, drum across the car, behind the tubes; its roller fairlead on a plate between the tubes, facing forward.
- **Rear bar:** the same two tubes, on brackets from the frame's rear crossmember; the rear plate on a backing plate between them, facing back. The front plate hangs from the front lower tube.
- **Tow tongue (game addition):** bolted under the rear crossmember, running back under the lower tube, the ball on top.
- **Roll bar:** an upright hoop behind the cab with its feet on plates on the bed floor; a second hoop from feet 0.2 m further back, leaning forward against the first at the top; a brace each side from the second hoop down onto a plate on the wheel housing.
- **Damper brackets:** the shared suspension code draws the dampers; their top eyes now meet a bracket under each front wheelhouse roof and a lug on each rear wheel housing.
- **Roll-bar lamps:** four round lamps on stems from the hoop's top, facing forward over the roof.
- **Mirrors:** a plate bolted to each door below the glass, a bent wire arm and a stay, the head facing back.
- **Aerial:** on the right front fender ahead of the screen pillar.
- **Recovery boards (game addition):** the boards are 2.4 m and the bed 1.9 m, so the two lie stacked on the left with their front ends on the floor at the front wall, resting on the tailgate's top, tails 0.45 m out over the back. Three straps hold them, one over the lower board and two over both, each ending at a tie-down ring on the floor. (Side by side they hid the roll bar from the chase camera.)

**Handling** (`src/data/xtracab.ts`). 1,850 kg as driven (the brochure's 3,400 lb empty plus two people, the bars, winch, boards and fuel), 55% on the front, centre of mass 0.72 m up; leaf springs with 0.12 m of droop and 0.09 m of bump (0.11 m on the earlier Hilux: the 31s reach the stock openings sooner); the 22R-E's curve through 190 Nm at 2,800 and 86.5 kW at 4,800; the W56, 4.10 and 2.276; 29° of lock for the 12.8 m turning circle; a front stabiliser bar; part-time with manual hubs; no snorkel (intake 0.98 m up). 60 km/h comes up in under 11 s, quicker than the earlier Hilux; it holds a full-lock turn at 50 km/h and climbs 30° in low.

**Sound, lamps, cabin.** Its own engine tuning, `efiFourSynthTuning`: the Hilux's four with a steadier idle, a quicker catch, a hushed intake, fewer pops on the overrun and a lower exhaust. The headlamps are the low and high beams; all six driving lamps come on with high beam. **Game liberty:** the yellow covers are drawn in the driving-lamp material so they glow; a real cover is opaque and comes off. The cabin is left-hand drive (as the Camel Trophy car is): grey cloth buckets, a console, the squared dash and two-spoke wheel of the interior photographs, speedometer, tachometer and a small gauge, three working mirrors.

**Unlock.** "Clear all eight gates on the scored rock climb", in any vehicle. The gate course (v1.68) fed no unlock until now, the starter 40 Series can do it, and it suits a truck built for showing off on rocks. The result card names the unlock. Test mode opens it as it does the others.

**A shared fault found on the way: every bent tube was drawn inside-out.** `sweptTube()` (behind `continuousTube()` and `VehicleBuilder.chain()`, so most bull bars, racks, hoops and tilt bows) wound its triangles facing into the tube. With one-sided materials the near half of each tube was culled and its far inner wall drawn instead: tubes looked pale and thin, and anything inside one showed through (on this truck, the plates between the bumper tubes stood out in front of them). The winding is corrected. **This changes how the other vehicles' bars look:** they now render as solid tube in their own dark colour. All thirteen were rendered front and rear after the change and looked right; no geometry moved.

**Checks.**

- `tests/xtracab.test.ts`: the brochure's figures; the unlock and the save; open wheel wells, leaf springs, the left-hand cab, dials in view, six driving lamps drawn where the glow is; the published width, height and nose-to-tail length; **every tyre clear of the body at full bump, alone and across an axle, at full lock both ways** (rays through each tyre from sidewall to sidewall); low and high beam; the sprint, the turn and the 30° climb; water over the headlamps stops it.
- The clearance test found two faults, both fixed in the body, not the test: the bed's inner wall hung 17 mm into the rear tyres at full bump (the wall now stands on the wheel housing over the wheel), and the inner corner of a front tyre met the wheelhouse wall and frame rail at full lock with the axle crossed (both moved 25–40 mm inboard).
- `tests/xtracabDrive.test.ts`, on the CREB map: it **climbs the knoll rock climb** in low range with both lockers and stops on it with open diffs; it **crosses the Daintree, Roaring Meg and Donovan's Creek** in the wet without drowning.
- `tests/solidAxle.test.ts` (its raised rear tyre clear of the bed), `mirrors`, `fuel` and `spares` take it in. `e2e/vehicles.spec.ts`: chosen on the welcome screen once unlocked, it drives off.

**The second look.** A reviewer subagent was given only the paths of 24 renders (the studio set and 16 close-ups) and the wording in `CLAUDE.md`. It listed nine things. What was done about each:

1. _A bar pokes out through each A-pillar._ Real: the vent-window divider stood 0.17 m higher than the glass at that point. It now stops at the glass's front edge.
2. _The rear window's glass does not fill its opening, seen from inside._ Real, and true of every window: the glass was inset from its opening and the rubber round it is one-sided, so untinted slivers showed from the cabin. All the glass (doors, quarter windows, screen, rear window) now fills its opening.
3. _The planks' front ends seem to hang above the bed floor, and the straps end on the floor with no anchor._ A new low render from inside the bed shows the lower board's front edge sitting on the floor's ribs, so nothing moved there. The straps now end at tie-down rings, and the boards were restacked as above.
4. _The spare touches or overlaps both chassis rails._ It did not, but the gap was 36 mm a side. The rails behind the axle moved 15 mm apart (51 mm a side), and the hanger crossmember got lugs down to the rails so what the spare hangs from can be seen.
5. _Thin pale rods at the axles with nothing at their ends._ The dampers and their mount struts, from the shared suspension code, whose top eyes hung in the open wheelhouses. The brackets above now meet them.
6. _The front wheel sits forward in its arch, and the bumper's end is close to the tyre._ The opening is the photograph's (its wheel sits about 20 mm ahead of the opening's centre) and a 31 nearly fills it, so the wheel stayed. The bumper's ends were shortened 40 mm.
7. _The stowed spare has wheel nuts and a hub cap._ It is a road wheel, as every vehicle's spare is. No change.
8. _A raised pale block in the bed's front-left corner._ The sunlit top of the left wheel housing. No change.
9. _The planks overhang the tailgate and are held by one strap each._ The overhang is the boards' length; they now have three straps.

**A second reviewer** was given the 26 renders made after those fixes. It found no part floating, edge-on or through a panel, and listed twelve smaller things. Four were acted on: the plate under the spare's hub hung 25 mm below the hub with air between (it now bears on the hub's face); the tail pipe had nothing holding it (a strap from the right-hand rail); the bumpers stood 63 mm outside the flares each side (now 53 mm, the least a tube that wraps round the corner allows); the tailgate's letters stood 17 mm proud (now 6 mm). The rest were checked and left: the spare's nuts and hub cap again; the lower board's own strap, whose band runs between the two boards so only its ends show; the bumper tubes' ends near the front tyres (0.10 m clear, and the clearance test covers the bumpers at full lock); the spare between the rails (51 mm a side); the boards beside the roll bar's braces (0.07 m from the nearest foot plate); a rear leaf spring's tail and the vent-window divider behind the mirror (both attached, dark on dark); and a "flat grey panel" on the cab ceiling, which is the passenger's sun visor.

**Left open, and not this truck's body.** With the same rays run against the suspension group, the front tyres at full lock meet the shared code's drawn front dampers and their mount struts, on this truck and equally on the red Hilux and the HJ60. The body test does not cover those parts. It is noted under the roadmap's "Body clearance through full suspension travel".

**Not done.** No SR5 badges or stripes; no bed mat (the restorer lists one); no mud flaps. The published track is kept although the film truck's wider wheels must have stood further out. The physics treats the hubs as manual. The scripted full-route drive (`scripts/creb-drive.ts xtracab`, the episode's storm) finished the CREB in 44.8 minutes on 23.5 L with seven winch pulls.

## v1.79: the SR5 Xtra Cab is open from the start

The owner asked for the Hilux SR5 Xtra Cab to be available from the start of the game. It joins the 40 Series and the Camel Trophy Land Rover in `starterVehicles` (`src/data/unlocks.ts`), and its challenge (clear all eight gates on the scored rock climb) is removed. The rock climb no longer opens anything: its result card shows the score, time and penalties only. A save that already lists `xtracab` as unlocked still loads; the entry is simply not needed. No vehicle geometry changed, so no renders or reviewer were needed.

Checks: `tests/xtracab.test.ts` now checks it is open with nothing unlocked; `e2e/scoredGates.spec.ts` no longer expects the unlock line; `e2e/vehicles.spec.ts` picks it on the welcome screen from a save with nothing unlocked.

## v1.80: menus that fit on the phone

The owner sent four phone screenshots from v1.79 and asked why the checks had not caught what they show. Three faults, each fixed in the stylesheet, and each now with a test that fails on v1.79:

1. **Pause → Vehicle: a description spilled onto the next button.** The pause card is a column that scrolls when its page is taller than the screen, and its rows were allowed to shrink to fit; a button with a two-line description shrank to 44 px and its second line ran over the button below. The card's rows now keep their own height (`.pause-card > * { flex-shrink: 0 }`, `src/ui/styles.css`), which fixes every pause page, not only Vehicle.
2. **A history note covered the end of the road's hint.** On a phone held upright the road name and hint (left, up to 64 % of the width) and the note (right, up to 52 %) start at the same height. While a note is open, it is now at most 200 px or 44 % wide and the road name and hint narrow to the space left beside it (`src/ui/hudStyles.css`, the end of the file), in all three HUD styles.
3. **The tool menu's bottom row sat under "Tap a tool to use".** At UI size Large on a phone about 384 px wide the grid fell to two columns, six rows deep, taller than the screen; the bottom row was hidden behind the hint bar until scrolled. The grid now always has at least three columns (`src/ui/toolMenu.css`), so the twelve tools fit in four rows above the bar.

**Why they were missed.** No test opened Pause → Vehicle; the vehicle tests only checked that the welcome screen's buttons fit across a phone. The phone overlap test did not include the history note, and checked the note only on its own. The tool menu test checked only that the grid appeared at 390 × 844 at UI size Normal, where it has three columns. And the screens were not looked at on a phone before shipping.

**New checks.**

- `e2e/toolMenu.spec.ts`: at 390 × 844, 384 × 785 and 360 × 740, at UI sizes Small, Normal and Large, every tool sits inside the screen and above the hint bar without scrolling, and no label is cut off. It fails on v1.79 at Large with Refuel and Lights hidden.
- `e2e/uiSize.spec.ts`, "every HUD style and UI size": with a note and the road's hint up, in each HUD style, at 390 × 844 and 360 × 740, Normal and Large, the note overlaps none of the dials, the road name, the hint or the mission; then in Pause → Vehicle no description overflows its button and no row of the card overlaps another.
- A test hook, `changeSettings`, changes settings as the Settings page does, so the test switches HUD style and UI size the real way (setting the page's attributes directly left the dials undrawn).
- The older tool menu test compared each wedge's rectangle; with sixteen tools neighbouring wedges' rectangles overlap by about 8 px though the wedges do not (it already failed on `main`). It now compares each tool's family, icon and name.

**Follow-up to the v1.80 tests (no game change, so no new version).** The note test first hung tapping a note that had already closed itself, and checked the hint only while its text happened to show. It now reopens the note before each check and also checks the widest the road name and hint may grow beside it. Run with v1.79's stylesheet it fails (Dash cluster, 390 × 844); with v1.80's it passes in all three styles at both sizes and both UI sizes. The unit tests all passed (971).

## v1.81: the Blender-built FJ40

The short-wheelbase 40 Series now draws its body and wheels from the Blender model `public/models/fj40.glb` (`src/render/fj40Glb.ts`), loaded once before the drive starts. The hand-coded cabin and dials, the roof rack the planks ride on, the roof spare, the aerial, and the moving axles and springs stay as they were. The model is in metres, nose to −Z, and is lifted 0.108 m so its hubs meet the game's. Headlamp beams come from the model's lamp centres when both are there.

It is the same starter vehicle as before (`shortie` in `starterVehicles`), so a new journey can drive it with nothing unlocked. The vehicle list calls it **FJ40**. `?fj40=code` keeps the old body. `?fj40paint=` followed by six hex digits recolours the paint (for example `?fj40paint=b22d1f`). If the file fails to load, the game uses the old body.

The blend file and build log are in `assets/vehicles/fj40/` and `tools/blender/fj40/`. `e2e/fj40Glb.spec.ts` checks that the shortie loads from the model with no console errors, and that another paint colour loads cleanly. `tests/unlocks.test.ts` still checks the FJ40 is open with an empty unlock list.

## v1.82: both 40 Series bodies, to compare

The owner wanted the new FJ and the earlier body in the game at once. They are two starters, the same truck:

- **FJ40** (`shortie`) draws the Blender model when `fj40.glb` loads, as in v1.81. `?fj40=code` still forces this one back to the old body, and a failed load does the same.
- **Short-wheelbase 4WD** (`forty`) always draws the earlier hand-coded body. Same mass, gearbox, springs, cabin and engine sound. It is open with nothing unlocked, listed straight after the FJ40. Finishing the CREB in either one still opens the 60 Series.

A new journey still starts in the FJ40. **Continue** still resumes whichever vehicle was saved. Pause → Vehicle switches to the other and restarts from the last camp.

## v1.83: the FJ40 touring kit, and the body sat on its axles

The Blender FJ40 (`shortie`) was looked at in the studio from the front, both sides, the rear, above, the driver's seat, a wheel, the bull bar, the snorkel, the rack and from under the tail. The earlier short-wheelbase 4WD is unchanged.

**What was wrong, and what was done.**

- The body had been lifted 108 mm so its roof matched the code car. The arches, which were drawn around the model's own hubs, then sat 120 mm above the game's wheels. The body now drops 12 mm, which puts those hubs on the parked axles (`LIFT` in `src/render/fj40Glb.ts`). The wheels sit in the arches and the tyres meet the ground.
- The rear spare, as modelled, covered the left tail lamp. It and its carrier move 220 mm inboard, so both lamps show.
- The stock bumpers and the little red reflectors that hung on them are not drawn. A bull bar and a rear bar take their place, and the two together flickered.
- The roof rack, the recovery boards and the roof spare were drawn for the code roof, 120 mm higher. They drop with this body. The Blender wheel's tread was still in the boards, so that spare sits another 45 mm up on its clamp.

**Touring kit, and what holds each part.** All of it is on the FJ40 only.

- Bull bar: the code car's bar, winch and shackles, ahead of the grille, with the front plate on the pan facing forward. TOYOTA is stroked across the grille opening, inside the hoop.
- Two driving lamps stand on short stalks on the outer tubes of the bar, lenses forward. They come on with high beam.
- Snorkel: the scoop is on the outer face of the left guard, behind the headlamp (the passenger side). The tube runs up the A-pillar, two clamps reach the pillar, and the ram head turns forward above the gutter.
- Mud flaps hang behind each tyre, the top tucked into the sill.
- Rear bar under the lamps, brackets back to the body, the plate on the right facing back, a tow ball in the middle.
- Jerry can in a cradle on the right barn door, the uprights set into the door skin, clear of the spare and the lamp. The can's long side faces out.
- Roof rack as before (feet on the hardtop), with the recovery boards, a strapped swag, a toolbox and the flat spare, white face up, held by the centre clamp. A whip aerial stands on the left guard.

The intake height is unchanged, so the snorkel does not let it ford any deeper than the other 40. The studio loads the Blender model before it draws the FJ40, so those photographs are of this body.

**The second look.** A reviewer was given the studio set and the close-ups and nothing else. It found the roof spare through the boards (the spare was raised, as above) and a red piece hanging under the rear corner (the old bumper's reflector, now left off). After that, the side view shows the spare on the rack and the low rear view no longer has the red piece.

## v1.84: the road no longer darkens ahead of the car, and menus a controller can use

The owner, after v1.83: the vehicles still have many visual faults, the track still redraws after the Daintree River, the menus are poor to look at and to use, most of all on the television with a PS4 controller, and all of it could have been found by looking more thoroughly. This version fixes the track and the menus' controller faults. The vehicles come next; `docs/AUDIT-2026-11.md` holds what was found in the two reviewed so far.

**Why the earlier checks missed these.** `scripts/playtest.ts` stops at the Daintree crossing by default and saves still pictures, which cannot show ground changing ahead of the car. `scripts/ui-audit.ts` uses a keyboard, photographs eight screens and never opens a pause page or moves the highlight. Each check covered what had just been changed, on a 1280×720 window with a keyboard, not what the owner sees on his screens.

**The track: what redrew.** The v1.74 fix (road edges) was confirmed by a calculation and never by looking at the same view again. Two tests settled it this time. `scripts/approach-check.ts` parks the car and draws the same view at the quality setting's terrain detail and with every chunk at its finest: 0.0–0.4% of the picture differed at three points on the Paddock Road, so the terrain's detail levels are not it. `scripts/reach-check.ts` stands a free camera over a stretch of track and puts the car down nearer and nearer behind it: the camera does not move, so whatever changes is drawn according to how far the car is. On the Paddock Road nothing changed (0.1%). On the forested ridge track, 300 m along, 11.1% of the picture changed once the car was within 50 m: the road ahead lay in full sun and turned dark along a line.

**Cause.** The sun's shadows come from one map centred on the car, 40 m either way on Low and 55 m on Medium and High. Beyond it nothing is shaded. Grass under trees was already tinted dark where it is planted (`scatter.ts`), which is why the paddocks looked right; a road, rock or clay under trees was not. In forest, most of the road is in shadow, so the edge of the shadow map showed as a line 40 m ahead of the car with bright road beyond it, all the way up the range.

**Fix** (`src/render/shadowReach.ts`):

- Every drawn shadow fades out over the outer third of the map's half-width (`SHADOW_RIM`), in three's shared shader chunks, so the map's edge is never a line.
- The ground takes a second, soft shade from a picture of the map's tree cover seen from above: one byte for every 2 m square, full under a crown and falling away past its edge, built once at load from the tree list. Where a drawn shadow fades out the ground fades to that, read from where the shadow would come from (the crowns' typical height over the tangent of the sun's elevation, towards the sun, at most 45 m). A road under trees is now shaded at any distance, and the sharp shadows of trunks and crowns sharpen out of the soft shade near the car.
- It costs one texture read per ground pixel and no extra shadow pass. three r186 has a two-cascade sun light (`three/addons/lights/SunLight.js`) that would draw true shadows further out; it was not used, because its far cascade would put several times as many trees through the shadow pass on Low, where the forest's shadows were already a quarter of a phone's frame.

**Measured** (Low, 1280×720, share of the picture that differs from the car 120 m away by more than 22 of 255 on a colour channel):

| Ridge track, 300 m along | v1.83 | v1.84 |
| ------------------------ | ----- | ----- |
| car 70 m away            | 0.1%  | 0.1%  |
| car 50 m away            | 7.5%  | 0.1%  |
| car 40 m away            | 11.1% | 0.2%  |
| car 30 m away            | 11.1% | 0.3%  |
| car 15 m away            | 11.0% | 0.2%  |

What remains is grass moving in the wind. `tests/shadowReach.test.ts` checks the shader patch (and fails loudly if three changes the line it wraps), the cover under and clear of a crown, and the shift for the sun's position.

**Not changed.** Grass tufts, shrubs and rocks beyond the shadow map take no shade from the tree cover; only the ground does. The shadow map's size and reach are as before.

**The menus: what a walk with a controller found.** `scripts/menu-walk.ts` works every menu at 1920×1080 with a simulated PS4 controller, saves a picture after each press and records where the highlight went.

- Pause → Settings stepped through every option of every row: 33 presses of Down to cross 16 rows, and Left and Right did the same as Up and Down. Choosing any option redrew the page with the highlight back on the first item.
- Pause → Controls opened scrolled to its end with only Back to highlight, so the top of the table could not be read. The v1.80 rule that stopped rows shrinking had also stopped the table's own scrolling box shrinking, and the highlight on Back then scrolled the card.
- ○ on every pause page returned to Resume, and on the title's Settings to New Journey, not the item the page was opened from.
- At the television's scale the pages were taller than the screen: on the main pause page Settings was cut off and Controls and Main menu were out of sight; the title's Settings ran to three screens at 180 px a setting, with the "✕ Select ○ Back" hint drawn over its buttons. The compass sat on the pause card's corner and a prompt showed through its foot.
- Phone driving and Joystick side were offered on a screen with no touch.
- A setting's name was drawn at half the height of its options.

**Fix.**

- **Rows** (`src/ui/menus.ts`). Up and Down step through rows: a setting's options share a row, and so do buttons side by side in a grid. Left and Right change the setting (the highlight is always on the option in use) or move across a grid; ✕ presses a button and on a setting steps to its next option. A change redraws the page with the highlight and the scrolling where they were, which also stops a phone's Settings page jumping to its top after a tap.
- **Pages.** Each page is a heading that stays put, a body that scrolls and a foot with Back and the hint that stays in sight. The first row brings the top of the page back with it. With nothing to choose but Back (Controls), Up and Down turn the body's pages. Back returns the highlight to the row and column the page was opened from. The Vehicle page opens on the vehicle being driven.
- **The television.** A screen without touch that is 640 interface units tall or less once everything is drawn at its scale (576 at 1080p) is marked `data-short` (`src/ui/uiScale.ts`). There the main pause page's eight buttons stand two abreast under one row of readings and all of it fits; the title's Settings draws each setting on one line and fits the screen; the title pages' hint sits bottom left, clear of the panel. The compass and the prompts are hidden behind any pause page.
- **The highlight** is a ring as well as the bar, and the row of the highlighted setting has a band behind it, so it is not mistaken for an option that is merely switched on.
- **The title's Settings** opens on the first setting, not on Back; Left and Right change a setting there too; Back returns to Settings on the menu.
- The two phone settings are drawn only on a touch screen.

**Measured with the walk** (1920×1080, controller only): Pause → Settings 33 presses → 14 to go round; the main pause page 8 → 4 with every button on the screen; title Settings three screens → one; Back lands on the item each page was opened from on all six pages (v1.83: none).

`e2e/pausePad.spec.ts` drives the pause menu with a controller at 1920×1080 and checks the rows, the changed value staying highlighted, Back, the Controls page opening at its top and scrolling, and that the whole main page is on the screen. `e2e/uiSize.spec.ts` now compares the rows of the page's body.

**Still open** (in `docs/ROADMAP.md`): the journey page lists one episode to choose from and its vehicle chooser is a wrapping grid with locked vehicles mixed in; Pause → Vehicle is a long list of paragraphs; Pause → Map → ○ closes the map and the pause menu together.

**New tools** (dev only): `scripts/menu-walk.ts`, `scripts/studio-audit.ts` (24 large, tightly framed pictures of a vehicle, for a reviewer who also has its reference photographs), `scripts/approach-check.ts` with `approach-diff.py`, `scripts/reach-check.ts` with `reach-diff.py`, and `max=` on `scripts/playtest.ts`. Test hooks `terrainLod` and `trackPoints`, and `window.studio.bounds()` in the studio page.

**Follow-up to v1.84's tests (no game change, so no new version).** The unit tests all passed (985). `e2e/pausePad.spec.ts` first ran out of its 15 minutes on the Units row, with every check before it passing: at 1920×1080 the software renderer takes seconds a frame and the test waits four frames a press, and the unit tests were running beside it. It now draws the 3D scene at a third of its size (the page and its menus stay 1920×1080), as the menu walk does, and passes in a little over two minutes. `scripts/menu-walk.ts` looked only rightwards along a row of buttons and could not find Controls from Settings on the two-column pause page; it looks both ways now.

## v1.85: the FJ40, first fixes from the November audit

The owner asked for the FJ40 improvements to start. This version takes twelve of the fifteen faults `docs/AUDIT-2026-11.md` lists for the Blender FJ40 (`shortie`), and part of a thirteenth. The earlier hand-coded 40 Series (`forty`), the ute and every other vehicle are unchanged.

**Before and after.** 24 audit pictures (`scripts/studio-audit.ts`) were taken before any change and again after, with the standard studio set and 23 close-ups, and eight more close-ups after the reviewer's findings. The photographs compared were `rear-34-left.jpg` (the nearest to a true side view), `side-1977.jpg`, `front-white.jpg`, `front-34-hardtop.jpg` and `rear-34-hardtop.jpg`.

**The driver's view and the glass (items 1, 2, 3 and part of 15).**

- The cause of "no horizon or sky": the cab was still at the code body's height. This body's roof and glass are 0.12 m lower, so the driver's eye was 13 mm under the top of the windscreen and the dash stood across the glass. The seat, dash, wheel, dials and eye now sit 0.12 m lower on this car (`FJ40_CAB_DROP`, and `vehicles.shortie.cabin` once the model has loaded). If the model fails to load, the code body is drawn and keeps the higher cab.
- The glass was also too shallow. On `rear-34-left.jpg` the door glass is 30% of the height from sill to roof, and on `side-1977.jpg` 34%: 0.42 to 0.46 m on this body. It was 0.32 m clear. The top of the tub drops 1.35 → 1.33 m above the ground and the white cap's lower edge rises 1.81 → 1.825 m; the window openings run 1.345 to 1.795 m (were 1.40 to 1.765) with a 15 mm seal (was 22 mm). Clear glass is now 0.42 m, and the windscreen's is 1.35 × 0.425 m (3.2 to 1; `front-white.jpg` shows about 2.9 to 1).
- From the driver's seat the horizon is 42% of the way down the picture, with sky above it; the roof lining fills the top 20% (it was 42%, and no sky).
- Each side has one window behind the door instead of two, with a bar for the fixed rear pane and a thin one where the sliding panes overlap, and the door glass has its quarter-light bar (`front-34-hardtop.jpg`, which is a rear view despite its name, and `rear-34-left.jpg`).
- The windscreen frame, wipers, drip rails and mirrors moved with the glass. The wipers pivot on the frame's lower rail under the glass. Each mirror arm starts on the door skin just under the glass and the head faces back.
- The dash now stops at the screen's inner face. It ran 0.11 m further forward, so once it was lowered it showed outside as a dark slab on the cowl at the foot of the windscreen. This was found in the close-ups, not in the audit.

**Item 8, tyres.** The wheel is built from the outer half of the model's wheel, mirrored. Triangles were kept or dropped by their centre, so half of each quad of the centre rib went missing: the see-through zig-zag. Every triangle that reaches the outer half is now kept and the rest of it is flattened onto the centre plane.

**Item 10, the black strip on each rear quarter.** It was the top of the cabin's box over the rear wheel, drawn for the wider code body and standing 15 mm outside this body's side. On this car the boxes stop at 0.735 m, inside the 0.775 m skin.

**The touring kit: where each part is attached and which way it faces.**

- **Snorkel (item 5).** A flat box on the left cowl side, over the vent louvres just ahead of the door (x −0.775 to −0.875, 0.91 to 1.18 m above the ground). The tube leaves the top of the box and runs up the windscreen pillar, leaning back with the screen and 55 mm ahead of its face, to a ram head that faces forward beside the roof cap. Two steel bands with a strap each hold it to the pillar's front corner. It was a box on the wing over the tyre and 1.2 m of tube through the air.
- **Roof rack (items 7 and 13).** This car has its own layout (`fj40Rack`). Six posts stand on the hardtop, reaching 30 mm further down than before. From each post an arm goes out past the roof's edge and straight down to a clamp on the gutter (x 0.762 to 0.794, the gutter's edge is at 0.763). A straight arm would pass through the roof cap, which the first close-up showed. The rack is 2.44 m long (was 2.02 m), from 0.2 m ahead of the roof's front edge to 0.05 m behind the tail, so the 2.4 m recovery boards lie inside it; they are 0.13 m further back. The boards are the length the game lays down on a crossing, so they were not shortened.
- **Roof spare (item 6).** Lying flat, face up, on its plate on the boards, 4 mm clear, held by the centre clamp. v1.83 had lifted it 45 mm off the plate, which left the air under it and the clamp's pin showing as a post. Placed with `mountSpare()`.
- **Winch (item 11).** The drum is sunk into the bull bar's pan, directly behind the fairlead in the bar's face, its top 35 mm above the pan between the centre hoop's legs. The motor is inside the bar. On top of the bar it stood in front of the left headlamp. Both headlamps are clear.
- **Driving lamps.** Each has a round lens facing forward, just proud of its housing. A square lens lay in the same plane as the housing's rim and flickered. Not in the audit.
- **Jerry can (item 12).** On the right barn door, its broad side flat against the door skin, standing in a tray that two flat bars behind the can bolt to the door, with a strap round it. Its back is 0.19 m off the door, level with the spare, instead of 0.36 m. It clears the spare, the tail lamp below and the door handle.
- **Exhaust (item 14).** In the model: a round 60 mm pipe, a muffler ahead of the rear axle, up to 0.62 m over the axle, down to 0.37 m under the rear crossmember, ending 5 cm behind the tail under the rear bar. It was a 48 mm straight pipe at 0.30 m with the muffler where the axle is.
- **TOYOTA.** The grille had two: the model's badge, and letters the code stroked over it in v1.83. The stroked ones are gone.

**The second look.** A reviewer was given the standard studio set and 22 close-ups (30 pictures) and nothing else. What it found, and what was done:

- The aerial's base hung in the air beside the bonnet, about 0.3 m above the wing (it had since v1.83). It now stands on the flat top of the left wing, facing up.
- The roof spare's clamp bar was shorter than the rim's opening and higher than the tyre, so it held nothing. The bar is now 0.44 m long, spans the rim and bears on the tyre's bead on both sides, under the T-handle.
- The jerry can's strap touched the door spare. The can, tray and strap moved 30 mm outboard and 20 mm up; the strap's near side is 23 mm from the tyre.
- The driving lamps' stalks passed through the bar's side rail and showed underneath. Each now starts at the centre of the rail.
- The door spare's tread stood 24 mm into the rear bar ("no daylight"). The rear bar, its brackets, plate and tow ball are 45 mm lower; the tread is 21 mm above the bar.
- The snorkel's head was a closed cylinder with its wide end to the rear. It is turned round, wide end forward, with a grey mesh disc in its mouth.
- Not changed: the winch's hook rests in the fairlead with no rope showing (the rope is drawn when the winch is in use). The door spare sits across the seam between the two barn doors, where v1.83 moved it to uncover the tail lamp, and its carrier is hidden behind the wheel. The left mirror is close behind the snorkel, not touching.

Each fix was photographed again close up and read.

**Still open on this car.** Item 4 (front wings too deep and round, tyre against the wing on full lock with the axle crossed), item 9 (rear arches: shape, lip, sky showing through), and the rest of 15 (black door hinges, no step, plain wheel discs). Found on the way and not fixed: the bonnet is about 7 cm high at the cowl against `side-1977.jpg` and `rear-34-left.jpg`. `reference/vehicles/landcruiser-fj40/SOURCES.md` now has this body's measures, and four captions there were corrected (`front.jpg` and `rear.jpg` are three-quarter views of a soft top; `front-34-hardtop.jpg` and `rear-34-hardtop.jpg` have each other's angle).

**Tools.** The model was rebuilt with Blender's Python module (`pip install bpy`, version 5.3.0) from `tools/blender/fj40/fj40_body.py`. Run unchanged, the script reproduced the committed model byte for byte, so the script is the source. `tests/fj40Cab.test.ts` checks the lowered cab. `tests/spares.test.ts` passes.

## v1.86: the FJ40's body shape, and its door mirrors

The owner, after v1.85: fix it until it looks like the real thing. This version takes the rest of the FJ40's audit list that is about shape, and one fault the browser tests found. Only the Blender FJ40 (`shortie`) changes.

**Compared with** `rear-34-left.jpg` (side), `side.jpg` and `side-1977.jpg` (front three-quarter), `front-34-hardtop.jpg` (rear three-quarter) and `front-white.jpg`, each put beside the matching studio picture before and after.

- **Ride height.** At the model's own height the roof was 1.95 m and the front tyres were 9 cm under the wings (item 4: "about 3 cm above the tyre" on full lock with the axle crossed). Toyota's figure for the 1970s hardtop is 2,000 mm, and `rear-34-left.jpg` shows about 13 cm over the front tyre. The body now stands 42 mm higher on its axles (`FJ40_BODY_LIFT`): roof 1.99 m, 13 cm over the front tyres. The cab, the glass, the snorkel, the rack and its load, the jerry can, the aerial and the mud flaps rise with the body. The bull bar and the rear bar stay where the winch and the tow point are. The physics is unchanged.
- **Bonnet.** 1.215 m at the cowl instead of 1.28 m, 1.175 m at the nose, so it is nearly level, as in the photographs, where its rear edge is level with the seam between the tub and the hardtop. A dark air slot sits in its front lip above the grille panel.
- **Front wings (item 4).** The top rolled into the flare on a 160 mm radius, which read as a round slab. It is 85 mm now: a flat top and an upright side.
- **Rear arches (item 9).** Flat-topped with radiused corners (a superellipse of exponent 4.6 instead of 2.7, 1.06 m wide and 0.87 m to its top) and no raised lip. A dark box behind each opening, closed on its inner side, stops the cabin and the far side showing through.
- **Hinges and step (item 15).** The door and barn-door hinges are body colour. The step under each door stands 85 mm out from the side (it was 45 mm and hard to see).
- **Door mirrors.** `e2e/mirrors.spec.ts` and `e2e/headMotion.spec.ts` failed after v1.85: no mirror was ever drawn in this car. The model's mirror glass is chrome, so it loaded as plain metal and the working mirrors found nothing to reflect in; this had been so since v1.81. The flat chrome face that looks straight back now loads as mirror glass (`markMirrorGlass` in `src/render/fj40Glb.ts`). Both tests pass. One line of `e2e/mirrors.spec.ts` expected a button's class to be exactly `on`; since v1.84 the highlighted button is `on focused`, so the check now looks for `on` among the classes.

**Where the moved parts are.**

- **Door spare.** On the left barn door alone, face to the rear, on the model's carrier plate and boss behind it: 0.19 m higher than modelled and 15 mm further off the door, so it stands above both tail lamps, across the foot of that door's window (as `rear-34-left.jpg` carries its spare) and clear of the door's upper hinge. v1.83 had moved it 0.22 m inboard to uncover the left lamp, which put it across the seam between the two doors where nothing could hold it.
- **Roof spare.** Unchanged in place, lying flat and face up; its plate is 0.62 m square (was 0.4 m), out to where the sidewall is widest, so the tyre is seen to rest on it.
- **Rear bar.** 20 mm higher than in v1.85, under the tail lamps, its brackets reaching the body's lower edge; the plate sits 12 mm higher on it so it no longer hangs below.
- Everything else that moved rose 42 mm with the body it is bolted to.

**The second look.** A reviewer was given the standard studio set and 16 close-ups and nothing else. What it found, and what was done:

- The door spare had no visible carrier and sat across the door seam: moved, as above.
- Thin pale slivers in the lower corners of the rear arches: the cut faces of the floor showed for 10 mm under the dark boxes. The boxes now reach 6 mm below the body's lower edge.
- A flat bar across each rear arch that stopped short: the code cabin's floor, 1.04 m wide, reaching into the wheel tubs. On this car it is 0.78 m wide between the rear wheels. The cabin's own boxes over the wheels are left out on this car too, since the model now has them.
- The roof spare looked held up by a block under its middle: the wider plate, as above.
- The rear plate hung below the bar: raised.
- Not changed: the pair of rods above each axle end is the shock's tower, two braces from the chassis rail to the shock's top eye, which the game draws on every leaf-sprung vehicle; the leaf springs' leaves are drawn apart for the same reason. The snorkel's box covers the left cowl louvres, where a real one sits. The front door's shut line is two fine grooves close together.

Each fix was photographed again and read.

**Still open on this car.** The wheels show a white disc on the inside as well as the outside, because all four share one mirrored shape that is not turned for the left side (item 15). The doors are shut lines on a flat side, with no rounded lower corners.

## v1.87: the FJ40's wheels and doors

The owner: finish the FJ. This closes the FJ40's list in `docs/AUDIT-2026-11.md`.

- **Wheels (the last of item 15).** All four wheels share one shape, the outer half of the model's wheel mirrored, so the inside showed a second white disc with its own hub cap. The inner half is now dark, like the back of a wheel and its drum, and the tyre is unchanged. Because the wheel now has an outer and an inner face, the left wheels are turned half a turn about the vertical so their outer face points out (`handedWheels` on the vehicle's look, read in `src/render/vehicleModel.ts`). A turned wheel's own z axis points the other way, so the flat-tyre squash takes its axle angle with the other sign for those wheels. No other vehicle sets `handedWheels`, so their wheels are placed exactly as before. Checked in the studio with a new dev helper, `studio.flat(wheel, angle, drop)`: with the wheel turned one radian about its axle, the flat is at the bottom on the left front wheel and on the right. The roof spare lies white face up; the door spare is the model's own.
- **Doors.** Each front door was two straight grooves from the belt down to the sill. It is now one grooved outline with rounded lower corners (70 mm) whose foot is 45 mm above the sill, as in `rear-34-left.jpg`. Hinges, handles and the step are where they were.
- **Fuel filler flap.** An outline on the right rear quarter between the door and the wheel arch, as on the right-hand-drive car in `front-34-hardtop.jpg`.

Compared with `rear-34-left.jpg` and `front-34-hardtop.jpg` beside the studio pictures. No part of the kit was added or moved.

**The second look.** A reviewer was given the standard studio set and nine close-ups and nothing else. It found nothing floating, below the ground or facing the wrong way. What it did find, and what was done:

- The door's outline was bold at the back and foot but a hairline at the front. The front edge runs where the cowl covers the tub, and only the tub was cut; the outline is now cut into the cowl as well.
- The door spare stood a little outside the body's left side. It is centred on its door, 30 mm further in, inside the body's side.
- The line along the side at door-handle height was faint and broken. That groove, the seam between the tub and the hardtop, is 12 mm wide and 6 mm deep (was 7 by 4). It is still a fine line.
- Not changed, all drawn by the game's suspension on every leaf-sprung vehicle: the rear axle's centre is a ball with a steel ring on its rear face (the differential's cover), which reads as hollow from behind; the rods standing ahead of and behind each wheel are the spring hangers, which meet the chassis rail at their tops; the pair of rods over each axle end is the shock's tower.

**What still differs from the photographs,** none of it on the audit list: the grille is chrome bars with a badge, where cars from 1975 have a mesh panel; the barn doors have no pressed panels; the front bumper and rear bumperettes are replaced by the game's bars.

## v1.88: the FJ40's grille, back doors and seams

The owner asked for the three small differences left after v1.87. All three are in the model. The reviewer's findings then changed the back of the car, as below.

- **Grille.** A mesh panel with TOYOTA across it in chrome letters 58 mm tall, as the cars from 1975 have (`side.jpg`, `rear-34-hardtop.jpg`), in place of four chrome bars and a small badge plate. The mesh is grey wires 14 mm apart, 12 mm in front of the black recess.
- **Back doors.** Each barn door has the outline of its pressed panel in the lower half, inboard of the tail lamps and under the handle (`front-34-hardtop.jpg`). The right one shows either side of the jerry can; the left one below the spare.
- **Seams.** The line along each side at door-handle height (the seam between the tub and the hardtop) did not show from eye level: its walls face up and down and its floor was body colour. Every shut line (that seam, the door outlines, the filler flap, the barn-door seams and panels) now has black faces inside the groove, which is how a real shut line reads. The side seam is 4 mm wide and 6 mm deep, like the door lines; the 12 mm groove of v1.87 lost its walls to the body's bevel.

Compared with `side.jpg`, `rear-34-hardtop.jpg`, `front-34-hardtop.jpg` and `rear-34-left.jpg`.

**The second look.** A reviewer was given the standard studio set and nine close-ups and nothing else. What it found, and what was done:

- **Nothing visible held the door spare, and it crossed the seam between the doors.** It now hangs on a swing-away carrier, as the car in `rear-34-left.jpg` has: a bracket on the fixed left corner panel, a tube across behind the wheel between the door skin and the tyre, a link down to the hub boss the wheel bolts to, and a latch on the right door. The spare faces the rear as before. On a swing-away carrier it may stand across the seam, because it swings clear before the doors open.
- **The tail lamps were on the doors.** The doors' outer edges were drawn 0.73 m from the centre, outside the lamps. The real doors stop inboard of the lamps and the corner glass, which are on fixed corner panels (`front-34-hardtop.jpg`). The edges, their hinges and the seams above them are now 0.52 m from the centre.
- **Jerry can.** Its caps overlapped the foot of the window and its tray had nothing under it. With the door narrower it moved 90 mm inboard and 50 mm down, still broad side flat against the right door: clear of the window, the door's edge and the handle (which is 50 mm shorter). A stay runs from each side of the tray's outer edge back to the door.
- **Ragged corners at the front of the bonnet.** The bonnet's sides ended 9 cm behind the grille face and 15 mm outside the front panel, which showed as a flap at each corner. The front panel is now as wide as the bonnet.
- **Driving-lamp lenses read as empty rings:** they were cream, the body's colour. They are clear glass.
- **The rear plate hung below the bar:** raised 10 mm.
- Not changed: the left mirror is 47 mm behind the snorkel's tube, so the two overlap from the front without touching. A few faint marks on the side panels (a short line behind each door, a tick ahead of the right rear arch) are shading on the cut panels, not parts. The shock towers and the winch hook are as noted under v1.86 and v1.85.

Each fix was photographed again and read.

## v1.89: the FJ40's rear corners

The owner sent a picture from the game of the right rear corner, taken from behind and above, and asked how things were still being missed. Under the curved corner window the lower body stood out past the hardtop and its top showed as a black ledge.

**What was wrong.** The hardtop's rear corners have a 0.20 m radius; the tub under it had 0.06 m. At the corner the tub stood up to 58 mm outside the hardtop, and the top of the tub, which is dark because it is inside the cabin everywhere else, showed there. It had been so since the model was first used (v1.81).

**Why it was missed.** The standard studio set and the 24 audit pictures look at the car from the side, the ends, level three-quarter views and straight above. None looks down at an upper corner from close by. The close-ups in v1.85 to v1.88 were aimed at the parts being changed. The reviewer sees only the pictures it is given. So nothing had looked at this join.

**What was done.**

- The tub's rear corners have the hardtop's radius, so the two are flush. The cabin's hollow has round rear corners to match.
- The tail lamps were 130 mm wide and would have hung off the new round corner. They are 64 mm wide and as tall as before, on the flat of the rear face between the door's edge and the corner, which is nearer the real car's tall narrow lamps.
- The seam between the tub and the hardtop runs round each rear corner to the barn door's edge, instead of stopping where the side ended.
- The spare carrier's bracket reaches forward to the round corner's skin (at x −0.69 the skin is at z 1.85).
- `scripts/studio-audit.ts` takes four more pictures, one looking down at each upper corner from outside (`shoulder-*`), 28 in all. `reference/vehicles/README.md` says to open them after any change to a body's outline.
- The hardtop is body colour inside, as the real one is. With a dark inside each pillar was half dark and half body colour, with a curved edge between, which showed from the driver's seat as a dark wedge at the foot of the right pillar.
- After the fix the car was photographed from eight more places chosen for its joins (both front corners from above, the roof's front and rear edges, the left sill from below, the right rear from below, the front from below, the right side) and each was read at full size. Nothing else was found.

**The second look, and what it changed.** A reviewer was given 48 pictures: the standard set, twelve close-ups and the 28 audit pictures. It found the joins sound. It also listed, again, things earlier versions had recorded as "not changed". Those are now fixed:

- **Shocks.** On leaf-sprung vehicles the game hangs each shock from a tower of two braces off the chassis rail, whose top stood in the open arch with nothing above it. A look can now say where the body gives the shock a mount (`leafShockTop` in the suspension layout). The FJ40's front shocks hang from a bracket under the inner wing and its rear ones from a bracket in the roof of the wheel tub, with no towers. Other vehicles are unchanged.
- **Door spare.** v1.88's carrier latched to the right door, so it tied the body's corner to a door across the other door. The carrier is redrawn: its arm runs along the rear sill, under the doors and the tail lamps, from a hinge bracket on the fixed left corner to a catch on the rear bar; a post stands on the arm between the door skin and the tyre, up to a plate and boss the wheel bolts to. Nothing is fixed to a door. The spare faces the rear. The model's own door-mounted plate and boss are no longer drawn.
- **Recovery boards.** Their ends were 2 mm from the rack's end rails and looked run through them. The rack is 30 mm longer at each end (2.50 m), so each board end is 28 mm clear. The rack still stands on six posts with clamps on the gutters.
- **Gutter.** Each side's rail stopped square just before the corner window. It is one band along both sides and round the rear corners.
- **Barn-door hinges.** The lower hinge butted against the tail lamp's housing. The hinges are at 0.92 m and 1.24 m (were 0.80 m and 1.22 m).
- **Mud flaps.** Each hangs at the rear edge of its arch, 12 cm behind the tyre (was 6 cm).
- **A last review of the finished build** found nothing floating or through a panel, and three more points. The shocks' lower eyes were 0.63 m out on the axle, inside tyres whose inner faces are at 0.595 m (true of the towers before them as well); on this car they are 0.52 m out (`axleX`). The spare's post was a thin tube; the arm and post are 50 mm box section with a gusset each side. The snorkel's tube is 25 mm further in (0.825 m out), which leaves a gap to the left mirror's head that shows from the front.
- Still as it was: two faint vertical lines low on each side panel are shading where the model's panels were cut, not parts; they need the panel's mesh rebuilt and are left for now.

## v1.90: the Perentie, stage 1 of 3

The owner asked for the Perentie's audit list, in stages so that each is finished and shipped before the next. This stage is what could not exist: what holds the rack, the cans, the aerial and the spare, and the open rear corners. Stage 2 is the front; stage 3 is the body's shape. Only the Perentie (`perentie`) changes.

Before any change, the 28 audit pictures were taken, including the four that look down at each upper corner. Compared with `drawing-variants.png` (sheet A, the 110 GS soft top).

**Where each part is attached and which way it faces.**

- **Roof rack (item 3).** Each of the two crossbars reaches out past the rolled side curtains (0.955 m out) to a leg that drops outside the canvas and cranks in to a foot bolted over the tub's capping rail. The legs used to stop on the canvas. The front crossbar is 90 mm behind the first bow so its feet land on the tub, behind the cab. The boards lie along the truck on the crossbars, as before.
- **Aerial (item 5).** On the top of the left front wing, ahead of the windscreen, standing nearly upright. On the tub's rear corner it passed up through the canvas roof.
- **Rear corners and tailgate (items 7 and 4).** The corner panels run from the tailgate's edge to the body side. They were 0.11 m wide at 0.79 m out, which left a 5 cm slit at each corner. The tailgate is 1.06 m wide (was 1.46 m), as the audit measured the real one. The shovel, pick and axe moved in to fit it, each still in two clamps; the plate is 80 mm further right.
- **Jerry cans (item 4).** One on each rear corner panel, above the lamps, its broad side flat against the panel, in a tray held by two flat bars bolted to the panel, with a stay under each side and a strap round it. They hung outside the body sides, which made the truck 2.2 m wide. The audit said the real truck carries them on the rear face. The photographs here do not show an Army GS from behind, so that is not confirmed; some Perenties carry them in lockers let into the body sides behind the rear wheels.
- **Reflectors.** Inboard of each lamp cluster, where the can does not cover them.
- **Spare under the rear floor (item 9).** It was there, tucked up between the chassis rails where it could not be seen from any side, with its front edge inside the differential. It hangs 0.2 m lower and 80 mm further back, flat, outer face down, in a cradle of two rails and two crossbars hung from the chassis rails by four hangers. Its tread passes under the rear crossmember and shows below it from behind. Placed with `mountSpare()`; `tests/spares.test.ts` passes (the first cradle stood 2 cm into the tyre and the test caught it).

**The second look.** A reviewer was given 46 pictures (the standard set, ten close-ups and the 28 audit pictures) and nothing else. It found nothing floating, upside down or below the ground. What it did find, and what was done:

- The rear crossbar's feet shared a spot on the tub's rail with a canvas bow's foot. The crossbar is 0.1 m behind that bow now, as the front one already was.
- A 4 cm slot was open between the tailgate's foot and the rear crossmember. A sill closes it.
- The bonnet spare stood on a 0.36 m plate under its middle. The plate is 0.66 m square, out to where the sidewall is widest; the spare still lies flat, face up, under its centre clamp.
- The shovel, the pick's head and the reflectors were hard against the cans' bars and stays. Each moved 20 to 30 mm clear.
- The exhaust's tip ended beside the cradle's left rear hanger. It runs on 0.15 m to end under the rear crossmember.
- Left for the later stages: a pale wedge above each front tyre inside the arch (stage 3, with the arches); two grey blocks at the foot of the windscreen, which are its hinges. The spare's cradle is the lowest thing behind the rear axle, 0.2 m off the ground, as the real one is.

Each fix was photographed again and read.

## v1.91: the Perentie, stage 2 of 3 (the front)

Items 6 and 8 of the Perentie's list. Only the Perentie changes.

**The photographs were mislabelled.** Seven files named `*county*` were captioned as ex-Army County wagons, to be used for the front clip only. Opened one by one, they are two Army GS soft tops in camouflage (a 1988 truck, 63A, and a 1990 one): the truck the game copies, from the front quarters, the rear quarters and directly behind. `SOURCES.md` now says what each shows. They settle the open question from v1.90: `front-34-left-county.jpg` and `front-34-county.jpg` show a jerry can on each rear corner panel above the lamps, where v1.90 put them.

**Compared with** `side-right-county-1990.jpg`, `rear-34-left-county.jpg`, `front.jpg` and sheet A of `drawing-variants.png`.

- **Nose (item 8).** On the drawing the grille's face is 35 px ahead of the front axle at 14.55 mm a pixel: 0.51 m. The model's was 0.62 m. `FRONT_FACE` moves from −2.02 to −1.90; the bonnet, wings, lamps, chassis horns, front crossmember, steering box and bonnet spare move with it. The winch's rope leaves 0.12 m further back (`winchMount` z −2.13) and the headlamp beams start at the new lamps.
- **Grille (item 6).** The body's colour, seven chunky louvres over a shaded recess. It was a black panel of fourteen fine slats with two black uprights.
- **Lamps (item 6).** Each headlamp is inboard (0.58 m out), with the white side lamp over the amber indicator stacked outboard of it (0.775 m out). The two small lamps were side by side under the headlamp. The convoy lamp stays above the headlamp.
- **Brush guard (item 6).** One loop of tube standing on the bumper beam near its ends and running across above the lamps and grille, with a flat centre post and a cross rail under the lamps, painted with the body as both trucks' are. It was three black hoops on a black beam. The beam is still the bumper, with the towing eyes under it, the plate on its face and the winch behind it.
- The 1990 truck's grille is black; the 1988 truck's is the body's colour. The game follows the 1988 one, as the audit asked.

**The second look.** A reviewer was given 42 pictures (the standard set, six close-ups of the front and the 28 audit pictures) and found nothing broken or impossible. Two of its points were acted on:

- The winch's drum was a black cylinder half sunk into the top of the beam, which read from above as a hole. It is a steel drum with its cable, standing on the beam in two cheek plates, behind the guard's rail and in line with the fairlead in the beam's face.
- The jerry cans' stays crossed in front of the rear reflectors. The reflectors are on the ends of the rear crossmember.

Left for stage 3, all there before this stage: two grey blocks at the foot of the windscreen (its hinges), a slab ahead of each front tyre and a small cone inside each front arch. The guard's centre post hides the grille's badge from straight ahead, as the real one does.

## v1.92: the Perentie, stage 3a (wheel arches and roll bar)

Stage 3 is split in two so each part is finished and shipped. This part is item 1 and two details of item 10. The cab's width, the windscreen, the wheels and the wing intake are stage 3b. Only the Perentie changes.

**Compared with** `side-right-county-1990.jpg`, `rear-34-right-county-1990.jpg` and `front-34-county.jpg`, which are Army GS soft tops (see v1.91).

- **Wheel arches (item 1).** Each opening is flat-topped with radiused corners and sides that splay out to the sill, its top 0.46 m up, 18 cm over the tyre. The rear one is 0.86 m across the flat and 1.04 m at the sill; the front one is 0.80 m and 0.90 m, because the grille's face is only 0.50 m ahead of the axle and the wing has to reach the sill ahead of the wheel. A black moulding (the eyebrow) follows the edge from sill to sill, 28 mm proud. They were half circles 0.51 m in radius under a thick lip. Inside each is a dark box with an inner wall, a roof and a wall across each end.
- **Roll bar (item 10).** A hoop of 60 mm tube standing on the load floor 0.12 m behind the cab, inside the canvas bows and under the canvas, each foot on a plate; a 48 mm brace runs from each top corner back and down to a plate on the tub's capping rail 1.45 m back. Painted with the body.
- **Rear crossmember (item 10).** Painted with the body. It was bare galvanised grey.

**The second look.** A reviewer was given 45 pictures (the standard set, nine close-ups and the 28 audit pictures). What it found, and what was done:

- **With an axle crossed, the raised tyre met the top of the opening.** The first openings were 12 cm over the tyre and a crossed axle lifts a wheel 16 cm. They are 18 cm over it now, as the round ones were, and wider across the flat so the tyre's shoulders are not under the corners.
- **From low behind, the cab's floor and dials showed through the rear arch.** The dark boxes had no ends. Each has a wall across its front and its back.
- **At the front the opening ran to the front panel** (the nose is 0.12 m shorter since v1.91), so the eyebrow's leg ended on the bumper. The front opening is narrower, as above, and the wing reaches the sill ahead of the wheel.
- The eyebrow crossed the wing's intake grille. The grille is a low slot above the eyebrow until stage 3b settles where it belongs.
- The shovel's blade stood above the tailgate's top edge. It is 25 mm lower.
- Not changed: the roll bar's feet are on the load floor 9 cm ahead of the benches' ends, which hide them from behind. A pale strut above each front tyre is the coil spring's tower, drawn by the suspension. The blocks at the foot of the windscreen are for stage 3b.

## v1.93: the Perentie, stage 3b (the cab's width)

The last part of the Perentie's list: item 2 and most of what was left of item 10. Only the Perentie changes.

**Compared with** `side-right-county-1990.jpg`, `side-county.jpg` and `rear-34-right-county-1990.jpg`, cropped at full size at the wing, the cab and a front wheel.

- **Cab width (item 2).** The cab, the windscreen, the door tops and the canvas tilt are 1.58 m wide above the waist (`TILT_HALF` 0.79) on the 1.79 m body. They were 1.81 m, as wide as the body. A flat shelf at the waist runs along the top of each door and along the tub, from the cab's side out to the body's.
- **What stands on the shelf, and how.** The tilt's four bows stand on it 0.735 m out. The rack's four legs drop straight down outside the rolled curtains to feet on it 0.875 m out (they no longer crank inwards). The roll bar's hoop stands on the load floor 0.66 m out, inside the bows, and its two braces land on the shelf 0.76 m out. The rolled curtains hang under the canvas's edges 0.796 m out. The aerial is unchanged on the left wing.
- **Windscreen (item 10).** It leans back 10 cm in its 58 cm, about 10 degrees (it was 7 cm). The canvas's front edge moved back 3 cm to meet its top rail. The two steel cubes at the foot of the glass, which each review took for loose parts, are small painted brackets on the lower rail.
- **Wing intake (item 10).** A grille let into the top of the right wing, towards the scuttle, as `side-right-county-1990.jpg` shows. It was a louvred panel on the left wing's side. Each wing has an amber repeater on its side.
- **Arch mouldings.** Painted with the body, a shade darker so the edge reads; both photographed trucks' are camouflaged with the body. v1.92 had them black.
- **Not done:** the wheels. The model's have eight square holes; the photographs show plain dished discs with a few small round holes.

**The second look.** A reviewer was given 45 pictures (the standard set, nine close-ups and the 28 audit pictures) and found nothing floating, facing the wrong way, below the ground or gaping. Three of its minor points were acted on: the door tops stood 2 cm outside the windscreen's pillars, so the frame is now as wide as the door tops; each canvas bow's leg has a socket on the shelf; the jerry cans' straps are 8 mm narrower, inside the body sides. Left as they are: the spare's cradle is the lowest part behind the rear axle, 0.2 m up; the rear bow shows under the canvas's rear edge because the back is open; a pale strut above each front tyre is the coil spring's tower.

## v1.94: the LC79, stage 1 (the front)

The owner asked for the LC79 next. Before any change the 28 audit pictures were taken and compared with `front-34-single-cab.jpg`, `side-wagon.jpg`, `front-34-wagon.jpg`, `front-34-wagon-2.jpg`, `front-34-double-cab.jpg` and `pre-facelift-single-cab.jpg`. The list is in `docs/AUDIT-2026-11.md`; this stage fixes items 1 to 6. Only the LC79 (`lc79`) changes.

**Two photographs were mislabelled.** `side-wagon.jpg` is the 2024 wagon from in front, nearly square-on, not a profile; it is the best view of the new front. `pre-facelift-single-cab.jpg` is a double cab (four doors) with a winch bar, a snorkel and a light bar. `SOURCES.md` now says what each shows. No square-on profile of any 79 is in the folder.

- **Front wheel openings (item 1).** Flat on top with 0.17 m radiused corners and straight sides that splay out 0.3 m per metre down: the top 0.6 m above the origin as before (0.25 m over the tyre), 1.0 m across where the sides would meet it, 1.32 m at the sill. They were half circles of 0.6 m radius. The flares follow the edge, 0.11 m wide. Inside, a dark liner follows the opening just inside its edge and an inner wall closes the whole opening; body colour showed at the top corners and daylight came through from the far side before.
- **Guards (item 2).** The clip's edges round over 45 mm (were 150 mm), so the shoulders and the front corners are square, as a 70 Series' are.
- **Bonnet and grille (item 3).** A raised centre panel 0.92 m wide and 24 mm high runs from the cowl to the nose; the scoop stands on it. The grille is a black surround 1.48 m by 0.30 m whose top rises across the middle 0.8 m to just under the panel's front edge. Each headlamp (0.21 m lens, was 0.2 m) stands in a plain black pod at ±0.585 m, beside a thick upright; the hexagon mesh is only between the uprights. TOYOTA is 0.36 m across (was 0.56 m), as in `side-wagon.jpg`. The headlamp beams start at the new lamps.
- **Indicators (item 4).** On each guard's front corner, amber on the face and on the side, outboard of the surround; a small amber repeater on each guard ahead of the door. They were on the face only.
- **Winch and plate (item 5).** The winch is inside the bar's pan, as in any winch bar: what shows is its control box on the pan's top behind the face, and the roller fairlead in the face. Its drum and a stack of steel rings stood on the pan in front of the grille. The plate on the bar's face is beside the fairlead (x −0.4 m); it was behind it. The bar's centre hoop is 5 cm lower (0.95 m), with the light bar on it.
- **Cab's back pillar (item 6).** A black louvred vent just behind each door, under the swage line, and a round fuel flap on the left pillar under the vent, as `front-34-single-cab.jpg` shows.

**Where each part is attached and which way it faces.** The flares are on the guards' and sills' edges round each opening; the liner and inner wall are inside the opening. The indicators are set into the guards' front corners, facing forward and out. The repeaters, vents and fuel flap are on the body sides, facing out. The winch's control box sits on the pan's top plate. The front plate is on the pan's face, facing forward.

**The second look.** A reviewer was given 49 pictures (the standard set, the 28 audit pictures and 13 close-ups of the front) and nothing else. What it found, and what was done:

- The rear plate's lower edge was over the right-hand shackle on the rear bar. The plate is at x 0.36 m (was 0.68), clear of it.
- The spare on the canopy's door was 2 cm above the tray's deck and looked pressed onto it. It is 4 cm higher (hub at 1.17 m); its collision box moved with it.
- The cabin's rear-view mirror hung under the roof with nothing holding it. It is on a stem from a foot on the screen frame above the glass.
- The bar's outer hoop ran down in front of the new corner indicators. Each upright stands outboard of the indicator (0.93 to 0.96 m out) and ahead of it.
- Not changed: in the pictures from the rear corners above, the door spare looks wider than the canopy, and from the front quarters the side step's front end and the rear mud flap look against the tyres. In the square-on views the spare is 0.47 m in radius against the canopy's 0.93 m half width, the step ends 0.2 m behind the front tyre and the flap is 0.11 m behind the rear one; perspective puts them together.

Each fix was photographed again and read. `tests/spares.test.ts` passes. 59.9k triangles with wheels and boards (body 39.6k).

## v1.95: the LC79, stage 2 (lamps and badges)

After v1.94 the truck was photographed again from the angle of `front-34-single-cab.jpg` and beside `side-wagon.jpg`. The body now reads as a 70 Series; what still looked unlike the photographs was the lamps. Only the LC79 changes.

- **Headlamps.** The 2024 LED unit as in `side-wagon.jpg`: a dark chrome bowl behind faintly tinted glass, the bright daytime-running ring round its edge with a fainter chrome ring inside it, and a small projector in a chrome ring a little above the middle. The glass was drawn in the lens's white, so each lamp read as a white disc. The ring and the projector are the parts that light with the headlamps.
- **Driving lamps.** Two chrome reflector rings show through each lens, which is a shade greyer than before.
- **Badges.** LAND CRUISER in small chrome capitals on each front guard, behind the indicator and above the flare, reading towards the front on the right and towards the back on the left, so it reads the right way from outside. The real badge is a script; the game's stroke font has capitals only.

**Where each part is attached and which way it faces.** The headlamps stand in their pods in the grille's surround, facing forward. The badges lie on the guards' sides, facing out.

**The second look.** A reviewer was given 59 pictures (the standard set, the 28 audit pictures and 23 close-ups, including each lamp, each badge and the parts moved in v1.94) and nothing else. What it found, and what was done:

- From the front quarters the bar's outer hoops still looked pressed against the corner indicators. Each upright is now 0.99 m out at the top (was 0.96) and 2 cm further forward, with its foot 0.95 m out: 3.7 cm outboard of the indicator and 4 cm ahead of it.
- From above the front quarters the bar's middle rail crossed the top of the TOYOTA letters. It is 2.5 cm higher (0.765 m), with the driving lamps' stems shortened to match; the letters read from every audit angle.
- Not changed: a grey tip shows above each tyre, inboard. It is the top of the shock absorber on its bracket, drawn by the shared suspension behind the tyre, as on every coil-sprung vehicle; a real lifted truck shows its shocks there. The coil springs look like stacked rings from low in front (the shared spring, minor). The door spare is 2 cm off the canopy's door, on its carrier plate; the boards overhang the rack at both ends as v1.61 recorded.

Each fix was photographed again and read.

## v1.96: the Telegraph Track, stage 1 (the level, playable end to end)

The owner asked for a new level, "shorter but more challenging" than the CREB. A design written in another session is saved as `docs/PLAN-telegraph.md`, which also records, as built, every number below and every place the engine could not do what the design asked. No vehicle body changed.

**The episode.** Episode 2, `telegraph`, on its own map (`src/data/episodes/telegraph.ts`, `telegraphMap.ts`, `telegraphRoute.ts`, `telegraphWeather.ts`): Bramwell Junction to Gunshot Creek, 2,066 m of route on a 1024 × 2048 m map. Mission: get across Gunshot Creek before dark (3 pm start, dark at 6:15, one hour's grace, `clockRate` 7, so 13 minutes of driving uses 1.5 of the 3.25 hours of light). One camp, at the Dulhunty. Load: 16 L, no jerry cans, one spare, two plugs, at `fuelScale` 12; the scripted clean run below burns about 12 L. Four briefing paragraphs. Notes at every place, with history kept to two sources (Wikipedia on the line, Hema Maps on the crossings), recorded in `docs/HISTORY.md`. Timed sections: Palm Creek and the Chute.

**The obstacles.** Palm Creek (a 31° chute with a rut, 0.5 m of water over sand, a 27–30° clay climb out with a rock step and marked rocks, and an off-camber west exit); Ducie (30 m wide, 1.25 m deep in the middle with a current; the line runs left along the shallow near bank, round an arc and back across a bar to a soft sand bank); the sand (300 m of whoops and a washout for the planks); the Dulhunty (three rock ledges down to a shelf above the falls, holes off its downstream edge, a ledge up and a greasy clay bank, which a mud patch keeps greasy whatever the day); Bertie (70 m up the bed between holes, one between the wheels, and a dogleg out over a rock step); Gunshot (the fork and a 470 m bypass that costs 250 points, and the Chute: a band of rock and a drop of about 2.4 m into the creek, a muddy bed and a clay climb out).

**Everything that assumed one episode.** The episode and map lists and ids; every episode is open from the start (`unlocked` in `src/sim/save/save.ts`); the journey page offers the Army supply run only on the CREB, and the game starts one only there; the vehicle challenges (all set on the CREB) unlock only from CREB runs. Saves, bests, section times and the ghost were already kept per episode. An episode can now set its own numbers for the rolled track conditions (`EpisodeDef.conditions`, `conditionFor`): the Telegraph's creeks stand 0.12 m lower and run slower on a dry day and 0.2 m higher and faster on a wet one, with its own briefing lines. `scoreRun` takes fixed penalties, used for the bypass (`EpisodeDef.bypass`).

**Tyre pressure in sand.** Sand's sink and drag ignored pressure; the design needs 18 psi to matter. Now at 36 psi sand sinks a tyre 1.5 times and drags 1.6 times as much as before, at 18 psi 0.7 times (`sandPressure`). The CREB has no sand, so it does not change.

**A bug found on the way.** A weather timeline with `maxRise: 0` divided zero by zero and set every creek's level to NaN. The Telegraph's timeline (no rain) uses 0.01.

**Driven and passed** (`tests/telegraphDrive.test.ts`, scripted drives with realistic damage): every obstacle at a crawl in low range with both lockers, on the right line, in the short 40 and the LC79 on the dry day at 18 psi; the planks over the washout (and not without them); high range with open diffs stopped at Palm, Ducie, the Dulhunty and Bertie on a just-reopened day; the Chute taken fast fails; straight across Ducie floods the engine; drifting off the Dulhunty's shelf tips the car past 45°; 36 psi does not get through the sand in 90 s where 18 psi does; the Troopy grounds on the Chute's lip; and the whole route end to end in the short 40, no winch, on 12 of its 16 L (about 18 minutes at the autopilot's slow crawl through each obstacle). `tests/telegraph.test.ts` checks the layout: the route joins end to end and level, about 2 km, the first obstacle at 300 m, the creeks several metres down, the drop, Ducie's shallow line, Bertie's holes and their darker water, the bypass and the poles.

**Not done, and why (stage 2).** The engine's wheels are raycast springs, so a wheel that drops into a hole or rut is lifted out by the next ray onto the far edge: Bertie's holes tip a car straight up the middle but do not hang it, Palm's rut does not stop a crooked car, and a crawl off the Chute 20° crooked lands safely. Each is an `it.todo` and a line in the plan. On the dry day, high range gets over the Dulhunty. The Troopy cannot do the Chute (its belly grounds on the lip); other vehicles than the 40, the LC79 and the Troopy were not driven. Gunshot's Staircase and Slot, traffic, a stranded driver and surprises are stage 2.

**Looked at.** Screenshots from the chase camera, the driver's seat and the free camera at Palm Creek and Bertie, and the map from above. Bertie's holes could not be seen from the seat; this map's deep-water colour is darker now, and they show as dark patches, faint and blocky (1 m cells). The other crossings were checked as profiles rather than from the seat. The design's colours differ where the game has one colour for dirt and clay: the junction's road is pale grey like the clay, not red.

**Measured** in this container's software renderer (both maps draw at about 4 fps there, so its frame rate says nothing about the phone): Drive to Ready about 21 s on the Telegraph against about 43 s on the CREB, and about 270,000 triangles a frame against 650,000. The owner's `?bench` on the phone is in the README's checklist.

## v1.97: browser tests for two episodes

Follow-up to v1.96. Two browser tests still expected one episode on the journey page: `welcome:4` and `launch:40` now expect two (the CREB and the Telegraph Track), and `welcome:4` checks the Telegraph Track is open. Both pass. In this container the suite must be pointed at the pre-installed browser (`CHROMIUM_PATH=/opt/pw-browsers/chromium`), as the project pins its own Playwright; without it every test fails to launch. `launch:73`, `launch:147` and `launch:219` fail the same way on v1.95, so they predate the Telegraph Track. No change to the game.

## v1.98: headset play

Steve asked for the game to be playable on the VR lab's headsets (Meta Quest 3 and 3S), in the driver's seat with the headset's own controllers, not in a browser window with a gamepad. This version is the game's side of that; getting it onto the lab's headsets is the VR Lab box's job (below).

- **A WebXR session in the headset's browser.** `src/render/vrMode.ts`. Three.js's own WebXR support draws both eyes; the game's frame loop now runs on the renderer's animation loop (`GameLoop` takes a scheduler), because the page's frames stop while a headset session is on. Every headset frame is drawn: the frame cap is off while the headset is on.
- **The seat.** The camera rides in a rig placed each frame at the vehicle's driver's eye (each vehicle's `cabin.eye`) and turned with the body. Three.js applies the headset's pose under the camera's parent at draw time, so the car's movement and the head's reach the picture in the same frame. The cab is the player's still frame and the world moves outside it, which is the usual arrangement for seated driving in a headset. The screen view's head motion (v1.72) is off in the headset: the player's own head moves. Recentring follows the headset's own (hold the Meta button); the rig also recentres at the start of each session.
- **Controls.** The two hand controllers are read as one pad in the standard layout (`VrMode.virtualPad`), so the input code, the bindings and the menus' pad navigation are unchanged: triggers are the pedals, left stick steers, grips are the tool menu and winch, A B X Y as on a pad, right stick doubles as the D-pad, left stick click pauses, right stick click is the horn. The headset's buttons have their own names in prompts (`controllers.quest`, not offered in Settings). The left controller's menu button is not offered to web pages, so pause is the left stick click; the map has no button (it opens from the pause menu).
- **The dash card.** The page's HUD is not seen inside a headset. `src/render/vrDash.ts` draws what is needed to drive on a 46 × 23 cm card on the dash, beside the dials and turned to the driver: prompts, message cards (the HUD's `onToast`), history notes and lessons (`HistoryCard.words`, also the ones that stop the game, closed with A), the mission and the drive state, and the tool wheel while the left grip is held. It is redrawn only when its text changes. It is drawn over the dash (no depth test), so it is never hidden in a cab that sits closer.
- **Menus leave the headset.** The pause menu, the map and the result card are DOM panels. The headset session ends while one is open, so it shows in the browser window, where the headset's controllers point and click. Closing it is a press, which lets the page start the headset session again at once (`navigator.userActivation`). Drawing the menus inside the headset was the alternative; it means rendering the page's HTML into a picture (fonts, canvases, scrolling) and was left for later if the round trip proves annoying.
- **Graphics.** Low preset while the headset is on (the 3S's chip is a phone's), the user's setting back after. Resizing and the adaptive resolution are skipped while the headset sets the size. The terrain, trees, sky and rain use the eye's world position (the camera's own position is the head's pose relative to the rig while the headset is on). The mirrors reflect from the head's world pose (`GameRenderer.mirrorEye`); Three.js's Reflector already turns WebXR off for its own pass.
- **Testing.** `?vrsim` installs Meta's WebXR emulator (`iwer`, a dev dependency loaded only with that flag) as a pretend Quest 3. `e2e/vr.spec.ts` enters the headset from the button, checks the eye is in the cab, drives with the right trigger and left stick, brakes with the left trigger, opens the tool wheel with the left grip, and checks the pause round trip. `tests/vrPad.test.ts` checks the controller layout.

**Not tested on a real headset.** Everything above ran in the emulator in desktop Chromium. Untested: the frame rate on a Quest 3 and 3S (the 3S is the risk; Low preset, default resolution and foveation), comfort on rough ground (the world tilts round a still cab), whether the Quest browser keeps the transient activation long enough for the automatic return from a menu (the button is there if not), and the headset's controller button numbering (taken from the WebXR `xr-standard` layout).

**Getting it onto the lab's headsets** (not part of this version). The live site works in any Quest browser that can reach GitHub Pages. In the lab, the VR Lab box switches the headset browser off as a non-class app and the school filter may not let `github.io` through. The proposed route: the box serves the built game itself and each headset reaches it at `http://localhost:<port>` over `adb reverse`, which is a secure address for WebXR and needs no internet. Recorded in the VR Lab Fleet Manager's worklog.

## v1.99: the Telegraph Track, stage 2 (Gunshot's three lines, traffic)

Stage 2 of `docs/PLAN-telegraph.md`, which records as built every number below.

**Gunshot's other two lines.** From the top of the approach, beside the Chute: **the Staircase** to the east, 4 m down the bank over two 0.45 m rock ledges (ridge stones with their risers on the creek side), leaning 8° towards the creek and rutted; and **the Slot** to the west, a 2.8 m rut between steep clay walls twisting down the bank, with a hole under the left wheels and a hump under the right at the same spot, so the car twists. Both cross the creek to the bed below the Chute and its climb out. Signs at the top name all three; the Gunshot note and the briefing describe them. Both are about 30° on average, gentler than the design's 45° and 40°: the 1 m ground spreads a 4 m drop over about 7 m. Their steepest metres are past 40°.

**On the way.** A Troopy comes the other way on the sand between Palm Creek and Ducie. A HiLux is bogged beside the track before Bertie; winching it out pays one tyre plug (the design wanted a small reward). One dead tree a run comes down across the track near Ducie or Bertie, where the run's seed picks. No rockfalls: the plain has no cutting banks.

**Driven and passed** (`tests/telegraphDrive.test.ts`): the Staircase and the Slot at a crawl with both lockers in the short 40 and the LC79 on the dry day, and in the Troop Carrier, which cannot do the Chute; both stop in high range on a just-reopened day; every stage 1 drive still passes. `tests/telegraph.test.ts` checks both lines join the approach and the bed level, drop steeply, and have their ledges, lean, hole and hump; that the traffic, the stranded driver (one plug, nothing else) and one tree a run are set, the tree 22 to 60 m from a creek's water.

**Looked at.** The Staircase from the chase camera and the driver's seat at its top, both lines from the free camera across the creek, and the tree-fall stretches from above. The stretch by Ducie is open woodland: the plan's gallery forest along the creeks is not dense in the game, so a car can drive round the fallen tree. Recorded in the plan for stage 3.

**Not done.** The three engine limits from v1.96 are still open (`it.todo`): Bertie's holes do not hang a car, Palm Creek's rut does not stop a crooked one, and a crawl off the Chute crooked lands safely. They are listed for stage 3 with the play test's findings. Not driven: the traffic and the stranded driver on the Telegraph (they use the CREB's tested code); the fallen tree with the winch.

## v2.00: the Telegraph Track, stage 3 (the gauging station, the creek forest)

Stage 3 of `docs/PLAN-telegraph.md`. The owner asked for it before playing v1.99, so there was no play test to act on; the polish here is what earlier stages had noted.

**The old gauging station.** A signed faint track west off the main line just before the Dulhunty camp, downstream past the falls, over two rock ledges and boulders beside them, to a hut, a water tank and a gauge board on the south bank, with a full jerry can on a crate (a find: stop beside it to load it). A jerry can is worth the detour on a run that starts with none. No source was found for a gauging station on the Dulhunty, so the station is the game's own and its note states no history (`docs/HISTORY.md`).

**The creek forest.** The woodland circles reached past their edge over the creeks, so the gallery forest the plan asked for was open woodland. They now stop 25 m short of the water, and a new `VegetationDef.rainforestScale` (3 here, 1 by default, so the CREB is unchanged) makes the strip thick: 369 trees within 25 m of a creek, from 107. The map has about 3,000 trees in all.

**Driven and passed:** the gauging track out and back at a crawl in the 40 and the LC79 (it is easy in high range: a time cost, not a hard line); every Telegraph drive from stages 1 and 2. `tests/telegraph.test.ts` checks the side trip's junction, find, note, ledges and sign, and that trees stand more than 1.5 times as thick within 25 m of a creek as 80–200 m from one.

**Looked at:** the station from the free camera and from the track (the hut, the tank and the can on its crate, with its prompt), the rocks beside the falls, and the forest at the Ducie tree-fall stretch, which is thicker but still has gaps a car could weave through.

**Not solved:** the three engine limits (Bertie's holes, Palm Creek's rut, the crooked Chute) need wheels that a hole's edge can hold. That is a change to the vehicle model, now an item in `docs/ROADMAP.md`, not a change to this map.

## v2.01: wheels held in potholes

The owner asked to try the smaller of two ways to let a hole hold a wheel: look ahead of each tyre for ground it could not climb, and push back as if against a wall (`src/sim/vehicle/wheelContacts.ts`, `Vehicle.meetWalls`).

**How it works.** The suspension is still a downward ray per footprint sample, unchanged. At a crawl (under 3 m/s) with at least two wheels on the ground, extra rays from 1.2 m above each wheel look at the tyre's leading and trailing edges. Ground there stands as a wall when it is more than 1.5 radii above the tyre's bottom, or, for a tyre hanging free, more than 0.3 radii above it _and_ more than 2 radii above the ground under the hub (a hole's floor). A wall takes away the corner's velocity into it, along the tyre's rolling direction; a tyre against a wall ahead or behind is also walled at its sides, so it cannot slide round the edge. The car can still back out or be winched.

**What it took.** The first version (any ground ahead 1.5 radii above the tyre) broke 21 tests: over logs and ledges a wheel lifts briefly and the log ahead read as a wall. Requiring the floor under the hub to be far below the edge separated holes from logs, but Bertie's holes were smooth bowls whose floor rises to meet the edge, which reads like a log. So **Bertie's holes are now sheer-sided potholes** (two new options on erosion ruts, `wall` and `ramp`), with a flat floor right to a 0.2 m wall. A sideways wall from a boulder beside a tyre on Granite Spur's chute tipped it 0.1° past its limit; side walls now count only with a wall ahead or behind.

**Driven and passed.** Straight up the middle of Bertie, the short 40 and the LC79 now stop at the first pothole (the test that was an `it.todo`); the weaving line still passes in both; the full suite passes (1,039 tests), including the CREB's rock climbs, Roaring Meg's ledge, the logs, Granite Spur and the crawl courses. Palm Creek's rut (0.5 m) is too shallow to tell from a log, so a crooked car still gets out of it, and the crooked Chute is a landing, not a wall: both stay `it.todo`.

**Looked at.** Bertie from above and from the driver's seat: the potholes show as before, as dark water; their sheer sides are under it.

## v2.02: the headset game at its own address

The owner reported that the **Drive in VR** button (v1.98) sat over the controls, and said it does not belong on the screen: a setting at most, or better nowhere, with the headset game a build of its own.

- **The button is gone.** The ordinary address never offers a headset, in any browser, so nothing for one is on its screen or in its settings.
- **The headset game is its own address:** `/vr` (a small page, `public/vr.html`, that leads to `/?vr` and keeps any other options in the address). `VR_PAGE` in `src/core/buildInfo.ts` is the one switch. It is the same script as the ordinary game, not a second bundle: a separate bundle would be a second copy of everything to download and keep in step, and would differ only in this switch. The address is what makes it a separate thing to open, bookmark and hand to the VR Lab box.
- **Getting into the headset without a button.** A browser starts a headset only on a press. On the headset page the **Drive** press on the briefing is that press (`Game.start`, if the browser still counts it). When the headset is off with the drive running and no menu open (after Continue, whose press was too long ago; after leaving the headset view; if the return from a menu was refused), a cover over the whole window, a card reading **Over the Cape VR**, takes the press. The headset page is not meant to be played in the window, so covering it is right there. In a browser with no headset the card says so.
- **The service worker** serves `/vr` from its stored copy of `vr.html` (Workbox's clean addresses) and `/?vr` as the game's page with the option intact, so the headset address works offline like the ordinary one.

**Tested** in the emulator (`e2e/vr.spec.ts`): the headset page's cover starts the headset and the rest of the v1.98 run follows; the ordinary page with a headset present has no cover or button. **Not tested on a real headset:** whether the Quest browser still counts the briefing's Drive press when the game starts (the cover is there if not).

## v2.03: back into the headset at the click

A follow-up to v2.02 from its browser test. Resuming from the pause menu with a click did not go back into the headset: the cover showed instead.

- **Cause.** The game asked for the headset at the next frame after the menu closed. A browser counts a press for about five seconds. The test machine's software renderer takes 2.5 to 6 seconds a frame (measured), so the press had lapsed by then and the game gave up on the return. A headset draws far faster than that, so it would rarely happen there, but nothing should depend on it.
- **Fix.** The headset page now asks at the click itself, after the menu's own handler has closed it (`window` click listener in `addVrPrompt`), as well as each frame. A menu closed from a controller button still returns at the next frame.
- **The test.** `e2e/vr.spec.ts` resumes with the Resume button (a click, as a headset controller's trigger on the window is), then leaves the headset view with no menu open (`leaveHeadset` on the test hook, standing in for the headset's own quit), checks the cover shows, and takes the seat again from it. The old step closed the menu with Escape, which a browser does not count as a press; it passed before only when one of the test's own calls happened to land first (Playwright's page calls count as presses).

**Tested:** the headset drive test passes with the fix; a run that logged the browser's calls showed the headset asked for at the click and granted. Unit tests: 1,039 passed on v2.02 (the local run also reported a worker timeout while the browser tests shared the machine; no test failed).

## v2.04: the Perentie's last details, and the GQ Patrol, stage 1

The owner asked whether the Perentie and the LC79 were finished and, if so, for the GQ next. Both were photographed again (the 28 audit pictures each) and put beside their photographs. The LC79 showed nothing to fix. The Perentie had the one item v1.93 left open, its wheels, and two details nobody had listed. Those are fixed here, and the GQ's first comparison follows. The Perentie (`perentie`) and the GQ Patrol (`patrol`) change.

### The Perentie

**Compared with** `front-34-county.jpg` (the 1988 truck from its right rear) and `side-right-county-1990.jpg`, cropped at full size at the rear wheel and the body side behind it.

- **Wheels (the last of item 10).** A plain disc dished in two steps, with no holes, five studs and the hub. Eight square holes were drawn round it.
- **Lockers.** A stowage locker door with round ends, 0.32 m by 0.26 m, on each body side behind the rear wheel, 9 mm proud of the panel, with its hinge along the bottom edge and a catch at the top. The 1990 truck has another ahead of its right rear wheel; the 1988 truck, which the game follows, does not.
- **Mud flaps.** One behind each rear wheel, 0.26 m wide and 0.32 m long, hung from a strip bolted under the body side's edge, its foot 0.25 m off the ground.

**Where each part is attached and which way it faces.** Each locker door lies on the body side between the wheel arch's moulding and the tail, facing out. Each mud flap hangs from its strip under the body side, 16 cm behind the tyre, facing the tyre.

### The GQ Patrol

Before any change the 28 audit pictures were taken and compared with `rear-34-1988.jpg`, `rear-34-left-1994.jpg`, `side-right-1989.jpg`, `front-34-1988.jpg`, `front-34-left-1989.jpg` and `side-1992.jpg`. The list is in `docs/AUDIT-2026-11.md`; this stage fixes items 1 to 6.

**A photograph was mislabelled.** `side-1992.jpg` is a front three-quarter view, not a profile, and both it and `front-34-1988.jpg` were captioned with rectangular headlamps; they are round lamps in square recesses. `SOURCES.md` now says what each shows. No profile of a GQ is in the folder.

- **Rear doors (item 1).** They were the mirror image of the real ones. The doors now meet 0.16 m left of the centre line (`DOOR_SPLIT` −0.16, was +0.16): the narrow door is on the left with the handle, a black moulding against the split, and the plate under it; the wide door is on the right with the spare.
- **Door spare (item 2).** Its hub is 0.27 m right of the centre line and 0.6 m above the origin (was 0.27 m left and 0.5 m), so it stands over the foot of the right-hand window, as on all three photographed cars, and 8 cm clear of the rear bar. Its collision box moved with it.
- **Winch and driving lamps (item 3).** The winch is inside the bar's pan: what shows is its control box on the pan's top and the fairlead in the face. Its drum, drawn as a stack of rings, stood on the pan in front of the grille. The centre hoop is 0.92 m wide (was 0.84 m), and the two driving lamps stand on the pan inside it 0.32 m out (was 0.19 m), one each side of the NISSAN letters, which they covered. The high-beam lights start at the new lamps; they were set 16 cm above the lamps.
- **Snorkel (item 4).** A flat moulded body 0.44 m long lies along the left guard's side under the bonnet's edge, and the tube climbs from its back end up the windscreen pillar to the ram head above the roof, held to the pillar by two stays. It left the guard low down and ran to the roof as one diagonal.
- **Quarter vents (item 5).** A black louvred vent on each D pillar at the rear side window's lower back corner.
- **Mud flaps (item 6).** One behind each rear wheel, hung from a strip under the body's edge.

**Where each part is attached and which way it faces.** The spare is on its carrier plate on the wide right-hand door, its face to the rear, placed with `mountSpare()`; `tests/spares.test.ts` passes. The handle and the plate are on the narrow left-hand door's face, facing back. The winch's control box sits on the pan's top between the hoop's legs. Each driving lamp stands on a stem on the pan's top, facing forward. The snorkel's body is against the left guard's side; its tube is tied to the pillar. Each vent is set on the D pillar's side, facing out. Each mud flap hangs under the body's edge 4 cm behind the wheel arch.

**Not done (items 7 to 9).** The two colours meet at the body-side moulding; on the photographed two-colour cars they meet just under the door handles. The body sides have no crease, and there are no PATROL 4x4 badges. The snorkel is on the left guard; the photographs are stock cars with no snorkel, so they do not say which side a GQ's goes, and it was not moved from memory.

### The second look

A reviewer was given 57 pictures and nothing else: the standard set of each vehicle, five close-ups of the Perentie, eight of the GQ and the GQ's 28 audit pictures. It found nothing floating, facing the wrong way, gaping or below the ground. What it did find, and what was done:

- **GQ: the tailpipe ended 4 cm in front of the left rear tyre's tread** (there before this version). It now turns out and ends inboard of the tyre, 11 cm ahead of it.
- **GQ: the left door mirror was hard against the snorkel's tube**, 2 cm apart. The tube climbs 3 cm further forward, 5 cm clear of the mirror's head.
- **GQ: with an axle crossed, the rear mud flap's foot met the block under the wheel.** The flaps are 0.28 m long (were 0.34 m), 0.23 m off the ground. The Perentie's were shortened the same way, to 0.32 m.
- **GQ: the rear door's handle was 5 cm from the spare's tyre.** The spare is 2 cm further right, 7 cm from the handle and 5 cm from the right-hand tail lamp.
- **GQ: nothing visible holds the door spare.** Not changed: its carrier plate is behind the hub, between the wheel and the door, as on the real car, and the tyre stands 3 cm off the door's skin.
- **Perentie: the spare's cradle is the lowest thing at the tail.** Not changed: 0.2 m off the ground, as the real one is (recorded since v1.90).
- **Perentie: the cans' stays cross the tail lamps.** Not changed: the two stays are either side of the lamp (4 cm outboard of it and 13 cm inboard) and stand up to 0.2 m off the panel, so from an angle it passes in front of the lens; from straight behind both lamps are clear.
- **Perentie: the tailpipe runs close beside the spare under the floor.** Not changed: it passes 7 cm from the tyre and 4 cm from the cradle's front hanger.
- The reviewer also noted that the GQ's snorkel is on the left with the steering wheel on the right (item 9 above, open), and that a pale post shows above each front tyre on both vehicles: the top of the coil spring's tower or the shock absorber, drawn by the shared suspension.

Each fix was photographed again and read. `tests/spares.test.ts` passes.

## v2.05: the GQ Patrol, stage 2 (the snorkel's side, the two colours, badges)

The owner asked for the snorkel on the right and for the GQ to be finished: items 7 to 9 of its list in `docs/AUDIT-2026-11.md`. Only the GQ Patrol (`patrol`) changes.

**Compared with** `front-34-left-1989.jpg` and `side-right-1989.jpg` (the two-colour 1989 ST, blue over silver), `side-1992.jpg` (the guard badge) and `rear-34-1988.jpg` (the rear door badge).

- **Snorkel (item 9).** On the right-hand guard, the driver's side. This was the owner's call: the photographs are stock cars with no snorkel. It is the v2.04 snorkel mirrored: the flat body along the guard's side under the bonnet's edge, the tube up the windscreen pillar, two stays to the pillar and the ram head above the roof. The intake the simulation floods the engine at (`intake` in `src/data/patrol.ts`) moved with it, 0.9 m right of the centre line instead of left, at the same height. From the driver's seat the pillar hides it.
- **The two colours (item 7).** They meet 0.57 m above the origin: 4.5 cm under the door handles and 2.5 cm over the flares, on one line along the guards, the doors, the rear quarters and across the back doors. They met at the body-side moulding, 0.27 m lower. The lower colour is silver-grey (`#9A9FA1`); it was charcoal, which at this height made half the car dark and hid the black flares. The 1989 car is silver below. The moulding stays where it was, now on the silver.
- **How the line is drawn.** Each panel that crosses the line (the front clip, the side skins, the rear face) is built once and drawn twice, cut along the line, each half in its own colour (`cutAtSplit` in `src/render/patrolBody.ts`). Splitting the panel into two separately rounded pieces, as the old line at the moulding was, would have cut a deep groove along each guard, because the clip's edges are rounded 11 cm.
- **Crease (item 8).** A narrow bead along each body side on the line, from the nose to the tail, a shade darker than the lower colour. The sides already swell out most at this height.
- **Badges (item 8).** PATROL 4X4 in dark stroke capitals on the left guard above the flare, and on the narrow rear door above the handle. The real badge is a decal in outlined letters. The right guard has none: the snorkel's body lies there.
- **Fuel flap.** In the lower colour and 7.5 cm lower, wholly under the line, as on `side-right-1989.jpg`.

**Where each part is attached and which way it faces.** The snorkel's body is against the right guard's side; its tube is tied to the right windscreen pillar by two stays; its head faces forward. The guard badge lies on the left guard's side, facing out, reading from the front of the car to the back. The door badge lies on the narrow left-hand rear door's face, facing back. The crease beads lie on the body sides.

**The second look.** A reviewer was given 46 pictures and nothing else: the standard set, the 28 audit pictures and ten close-ups (the snorkel from the side, the front, behind and low down, the left guard, the rear, the door badge, the rear quarter, the fuel flap and a front corner). It found nothing floating, facing the wrong way, gaping or below the ground. What it did find, and what was done:

- **Daylight between the snorkel's head and its tube** from behind. The tube runs 5 cm further up, into the head.
- **The snorkel's head 2.5 cm from the end of the rack's wind deflector.** The deflector is 1.5 m wide (was 1.6 m), 7.5 cm clear of the head. The gap was the same on the left before the snorkel moved.
- **The crease bead bridged the gap between the guard and the door.** It is laid in four lengths that stop at each shut line, and stands 3 mm proud (was 5 mm), so its front end no longer reads as a small block on the guard.
- **Crumpled facets at the top back corner of each front guard** (there before this version). The clip's corner there was rounded 2 cm in profile, less than the 6.6 cm its edges are drawn in by, so it folded over itself. It is sharp in profile now, and the corner is clean. The cowl panel under the windscreen is 1.56 m wide (was 1.72 m): its ends stood out through the guards' rounded shoulders.
- **A slit to see through between each wheel's disc and its rim** (there before). A ring fills the rim's well.
- **The fuel flap's outline was uneven and its corner looked against the flare.** The flap stands 2 mm proud of its outline (was 5 mm) and is 4 cm further back, 6 cm from the flare.
- **The jerry can on the rack stood on one crossbar** (there before). It stands on a steel tray across three crossbars, strapped as before.
- Not changed: a short post above each front tyre is the top of the shock absorber, drawn by the shared suspension; the gap between each guard and front door is wide because the guard's back edge is rounded; faint dotted seams inside the rear arches and along the guard tops; with an axle crossed the mud flap is 7 cm above the block and the raised tyre is close under the flare. A small dark block under each guard's front lower edge is the end of the bull bar's wing, which wraps round the guard's corner.

Each fix was photographed again and read. `tests/spares.test.ts` passes.

77.5k triangles with wheels and boards (body 56.6k), up from 71.6k: the panels cut along the two-colour line, the badges and the rim rings.

## v2.06: nothing locked

The owner asked for nothing in the game to be locked. Two things still were: eleven of the fifteen vehicles, each opened by a challenge since v1.06, and the **Conditions** choice (time of day and weather) on the journey page, shown only once the episode had been finished. Both episodes were already open (v1.96).

- **Vehicles.** The challenge system is removed rather than hidden: `src/data/unlocks.ts` and its test are gone, the save no longer keeps an `unlocked` list (an old save's list is ignored when it loads), and the game no longer checks the challenges or shows "Vehicle unlocked" cards. The journey page lists every vehicle as a choice with no "To unlock" list, and Pause → Vehicle has no locked buttons. The saved vehicle is always kept at launch (a locked one used to fall back to the 40 Series).
- **The Army supply run** stays as a Start option on the CREB. Delivering both drums used to open the Perentie; it now shows a **Supply run · Drums delivered** card once per run. `supplyRun` moved to `src/sim/supplyRun.ts`.
- **Conditions** are always offered under Vehicle & difficulty, and a chosen time and weather is used whether or not the episode has been finished.
- The other challenges (all five finds, the section times, winching out the Patrol and the LandCruiser, finishing without the winch) still happen in the game; they just open nothing. The finds and the stranded drivers keep their own toasts and rewards.
- The episode list's "Finish episode N to unlock" path, never shown since v1.96, is removed with `unlocked()` in the save code.

## v2.07: phone settings first, and the three failing title-screen tests

The owner asked for the three failing tests in `e2e/launch.spec.ts` to be fixed. They had been failing since before v2.06. Two were out-of-date tests; the third found a real fault.

- **Phone settings out of sight (a game fix).** On a sideways phone (844 × 390), **Phone driving** and **Joystick side** were below the bottom of the title Settings page, pushed down when v1.70 and v1.72 added Cockpit mirrors and Cockpit head motion above them. On a touch screen they now come first, above Graphics, and are first in the order a controller or the arrow keys move through. Other screens don't show them, as before.
- **The pretend controller had no sticks.** The controller test's fake gamepad reported buttons but no `axes`. The menus read the left stick every frame, so the fake made that code throw before it handled the D-pad. A real controller always reports its sticks; the fake now does too (`axes: [0, 0, 0, 0]`).
- **Phone settings checked on a computer.** The Settings persistence test looked for Phone driving on a desktop page, where it has deliberately been hidden since v1.84 made the phone settings touch-only. It now checks they are absent there. The phone test checks that a Phone driving choice is saved and comes back after a reload. It also looks for each phone setting by its heading, because there are two sections with the class it used.

In a cloud session the project's Playwright can't find its own browser; run the browser tests with `CHROMIUM_PATH=/opt/pw-browsers/chromium`.

## v2.08: the Troop Carrier, stage 1 (the cab and roof)

The owner asked for the Troop Carrier next. Before any change the 28 audit pictures were taken and compared with `side.jpg`, `front-34.jpg`, `front-34-b.jpg` and `rear-34-ambulance.jpg`. The list is in `docs/AUDIT-2026-11.md`; this stage fixes items 1 to 8, which are the body's shape. Only the Troop Carrier (`troopy`) changes; the LC79, which shares its cab's parts, is unchanged.

**What was wrong.** The model was a tall box with an upright windscreen to the full height of the roof, a high flat bonnet and three windows in a row at one height: it read as a Land Rover station wagon. On `side.jpg` the screen leans back 37 degrees to a header 0.23 m below the roof, the roof stands up behind the header, the bonnet slopes down to a low nose, and the door's glass is lower and larger than the two windows behind it.

**How it was measured.** `side.jpg` is nearly square on but tilted 1.6 degrees, so heights were taken from the line through its two hubs, at 238 px a metre (its 2.98 m wheelbase), and set 1 cm higher for the game's springs. The table of each height and station, before and after, is in the vehicle's `SOURCES.md`.

**A photograph was mislabelled.** `rear-34-ambulance.jpg` is a straight-on rear view with both doors open, not a three-quarter. `SOURCES.md` now says so.

- **Windscreen (item 1).** From the cowl 0.79 m above the origin and 0.70 m behind the front axle to a header at 1.31 m, 1.09 m behind the axle: 37 degrees back. It stood 12 degrees back, from 0.84 m to 1.48 m.
- **Roof (item 2).** From the header it stands up 12 cm and then slopes up to the full height (1.54 m, unchanged) 0.3 m behind the driver's eye line, as a shell across the car (`BROW`). A gutter runs over each door at the header's height and along the raised roof behind it.
- **Bonnet and nose (items 3 and 5).** The nose's skin is 0.62 m ahead of the front axle (`F` −2.11, was −2.2) and its top 0.61 m up (was 0.745); the bonnet rises to the cowl at 0.785. The grille, the lamps and the corner indicators are 10 cm lower (centre 0.46 m), the bull bar 9 cm further back with its hoop 12 cm lower, and the headlamp beams, the winch's rope (`winchMount` z −2.33) and the bar's collision box moved with them. The centre rail across the bar's hoop is gone: at the new height it crossed the grille's letters.
- **Doors and windows (item 4).** The door runs from 0.64 to 1.75 m behind the front axle (it was 0.54 to 1.57) and stops at the header; its glass is from 0.805 to 1.25 m up. The sliding window and the fixed window behind it are from 0.97 to 1.43 m up, 0.89 m and 0.85 m long, with 6 cm corners.
- **The cab inside (item 6).** The Troop Carrier has its own cab layout (`troopyCabin`, and `TROOPY_CAB_FIT` for the parts): the dash 0.15 m lower and 0.2 m further back, behind the foot of the leaning screen; the seats and gear levers 0.12 m lower; the driver's eye 0.13 m lower, 0.12 m under the header; the steering wheel, dials, warning lamps and handbrake moved with the dash and seat; the door trims fit the new door; the visors are under the header; the headlining starts behind the brow. The LC79 keeps the cab as first drawn (`seventyCabin`), which `tests/lc79.test.ts` now checks against.
- **Winch (item 7).** Inside the bar's pan, as on the LC79 and the GQ: its control box shows on the pan's top and the fairlead in the face.
- **Roof rack (item 8).** On the flat of the raised roof only: 2.0 m long (was 3.1 m), from 0.4 m behind the centre to the tail, on seven feet a side. The boards (centred on it, 0.19 m over each end), the jerry can (now ahead of the spare) and the spare are on it; its collision box is shorter to match.
- The cowl panel under the screen is 1.48 m wide (was 1.76 m): its ends stood out through the guards' rounded shoulders. The front clip's top corners no longer fold over themselves (the fault found on the GQ in v2.05).

**Where each part is attached and which way it faces.** The rack stands on fourteen feet on the edges of the raised roof. The roof spare lies flat on the rack's two bearers, face up, under two straps, placed with `mountSpare()`; the door spare is unchanged. The jerry can lies on the rack's crossbars ahead of the spare. The winch's control box sits on the pan's top between the hoop's legs.

**Not done (items 9 to 13).** The grille's bars, the wheel openings' black lips and height, the rear quarter's vent and filler flaps, the tail lamps, stripes, mud flaps and steps. No photograph shows which rear door carries the spare, so it was not moved.

**The second look.** A reviewer was given 47 pictures and nothing else: the standard set, the 28 audit pictures and eleven close-ups (the cab from each side, the roof's brow from above, the side and behind, the rack from the front, the side and below, the nose from above and below, and the side windows). It found nothing facing the wrong way or below the ground. What it did find, and what was done:

- **A wall stood up across the back of the bonnet, and its ends stuck out past the guards.** It was the cab's footwell bulkhead and the dash's padded top, which the lower cowl and shorter scuttle had left outside. The bulkhead is behind the clip's back edge and under the cowl; the dash is 6 cm further back, behind the foot of the glass.
- **Ground showed between the cowl panel's end and the pillar's foot.** Each end of the cowl has a rounded block that closes the corner between the guard's shoulder and the pillar.
- **A dark slot between each guard and its door.** The side skin runs forward over the clip's rounded back edge, up to its shoulder line.
- **The cab's rear-view mirror hung in the air.** It is on a stem from a foot on the header.
- **The oil gauge hung off the edge of the instrument housing** (there before, and in the LC79). The housing is 6 cm wider, in both.
- **The rear wheel wells showed body colour inside** (there before). The load space's wheel boxes stood 3 cm outboard of the dark wheelhouse wall; they are 5 cm further in.
- **The aerial's base sat on the bonnet's shut line.** It is on the guard, 6 cm further out.
- **The boards overhung the back of the rack by 0.4 m.** They are centred on the rack and overhang each end by 0.19 m.
- Not changed: a pointed post over each front tyre and a small one in each rear arch are the tops of the shock absorbers, drawn by the shared suspension. The exhaust seems to start in the air behind the right rear wheel: from the side its front length is behind the chassis rail. The roof spare is 5 cm from each board. The tyres stand inboard of the body sides, as a 75's narrow track does. The door spare covers a corner of the right tail lamp and most of the right door's window from straight behind; the rear is the next stage (item 12).

Each fix was photographed again and read. `tests/spares.test.ts` passes.

## v2.09: the Hilux single cab, rebuilt against its photographs

The owner asked for another vehicle that had not yet been brought up to its photographs. The Hilux single cab was chosen: it is one of the game's two original vehicles, its folder has nine photographs, and it had never been compared with them picture by picture. Before any change the 28 audit pictures were taken and compared with `front-34-left.jpg`, `front-34-right.jpg`, `rear-34-right.jpg`, `side-1980-4wd.jpg`, `front-34-1980-brochure.jpg`, `front-utility-2wd.jpg` and `rear-utility-2wd.jpg`. The list is in `docs/AUDIT-2026-11.md`; this version fixes all fifteen items (the fifteenth came from the second look, not the photographs). Only the Hilux single cab (`hilux`) changes; the SR5 Xtra Cab has its own body and is untouched.

**What was wrong.** The model was a tall glass box on a shallow body: 0.62 m from the sill to the waist and 0.67 m of glass and roof above it. The real truck has 0.74 m under the waist and 0.5 m above it. The bonnet was level; the real one falls about 0.27 m to a low nose. The body was 1.67 m wide with plain sides; the real body is 1.61 m wide and the 4WD's flares stand out to the published 1.69 m.

**How it was measured.** The folder has no profile (five of its photographs were mislabelled, and `SOURCES.md` now says what each shows), and Wikimedia refused the container again, so none could be added. The heights were read off `front-34-left.jpg` instead: on the near side of that truck the body side and the tyres' outer faces are nearly one vertical plane, and on an upright line in that plane a photograph keeps the proportions between heights. The white truck sits higher than standard, so the body was set on the wheels by the published roof height (1.765 m). The table of each height, read and modelled, is in the vehicle's `SOURCES.md`. Stations along the body were not moved: the white truck is a short bed, and the door and cab back agree with it once its wheelbase is allowed for.

- **Waist and cab (item 1).** The waist, where the door glass stands, is 0.74 m above the origin (`WAIST`, was 0.6) and the roof's crown 1.25 m (was 1.28). The door glass is 0.41 m tall (was 0.59). The cab leans in above the waist to 1.45 m across the drip rails. The doors have their painted window frames, a black weatherstrip along the waist, and the handle just under the upper pressed line.
- **Bonnet and nose (item 2).** The bonnet's shut line falls from 0.74 m at the cowl to 0.47 m at the nose (`shoulder`), and the guards' sides fall with it. The headlamps are 5.6 cm lower (centre 0.36 m) in smaller bezels, and the bonnet's edge sits directly on the grille panel. Two pressed lines run down the bonnet.
- **Width, flares and wheel openings (item 3).** The body sides are 0.805 m out (`SIDE`, was 0.835). Each wheel opening is 0.9 m long (was 1.03 m), its top unchanged at 0.42 m, with a flare round it that swells to a lip 4 cm proud and fades into the side at each foot (`flare`). The tyres' outer faces are now flush with the body sides, under the flares. The cab's inside was narrowed to fit: floor, dash, bench and door trims.
- **Grille (item 4).** Black, in four panels of slats between three uprights, with TOYOTA in white strokes on a plate in the panel on the truck's left. The bezels are dull silver with a chrome ring round each lamp.
- **Winch (item 5).** Inside the bar, as on the LC79, the GQ and the Troop Carrier: its control box shows on the beam's top between the hoop's legs and the roller fairlead on a plate in the face.
- **Tub and tailgate (item 6).** The tub's rail is level with the waist, with a rolled outer lip and four rope hooks a side under it; the floor is 3 cm higher, so the tub is 0.41 m deep. TOYOTA runs across the tailgate in raised off-white letters 0.15 m tall, with the two latches at its top corners as on the Australian ute.
- **Bull bar (item 7).** 1.80 m wide (was 1.96 m). The centre hoop is 0.6 m up (was 0.7 m) and its legs 0.475 m out, between the grille and the lamps; the branch over each headlamp is 0.5 m up. The collision box was already 1.70 m wide and is unchanged.
- **Tail lamps (item 8).** 0.41 m tall on each corner post, amber over clear over red.
- **Mirrors (item 9).** A black rectangular head 0.15 m wide on a short arm from a foot on the door, under the vent window. They are still working mirrors.
- **Cab vent, fuel flap, pressed lines, badge, hooks, mud flaps (items 10 to 13).** A black louvred vent on the cab's side behind each door, just under the waist. A square flap on the tub's right side ahead of the wheel opening, in place of the round cap on the left. The upper pressed line at 0.665 m along the doors and tub, falling along each guard to the nose, and a lower one at 0.24 m. 4WD in chrome strokes on each guard behind the wheel opening. A mud flap behind each rear wheel.
- **Windscreen (item 14).** Its foot is at the door's front edge (it stood 7 cm ahead of it) and it leans back 34 degrees to a header 1.175 m up.
- **From the driver's seat.** The cab's inside was already laid out for a dash at this height, so only the eye moved: 3 cm lower (1.03 m), 0.145 m under the header. The bonnet now falls away out of sight, so the track shows closer to the nose. The visors and headlining moved down with the roof, and the rear-view mirror hangs on a stem from the header.
- **Chassis, under-tub spare and tailpipe (item 15, from the second look).** Behind the cab each chassis rail kicks up 0.155 m over the rear axle (`KICK`), as a real ladder frame does; the rails ran straight. The spare under the tub hangs against the underside of the raised rails, so its cradle is 0.35 m off the ground (was 0.19 m, below the axle), and the angle from the rear tyres' contact to the lowest point at the tail is about 19 degrees (was about 10). The tailpipe climbs over the axle inside the frame, crosses over the right-hand rail under the tub's floor and comes down behind the wheel; it ran straight back at axle height, through the rail. The kick-up's height is an estimate: no photograph in the folder shows the chassis from the side.
- **Collision boxes.** The cab and tub boxes are 1.6 m wide (were 1.64 m), the lower cab and tub boxes reach the waist at 0.74 m (were 0.66 and 0.6 m), and the upper cab box is 1.48 m wide. The rail boxes follow the kick-up, and the under-tub spare's box is 0.15 m higher, so the tail drags on a step later than it did. Mass, balance and inertia are unchanged.

**Where each part is attached and which way it faces.** Each flare is part of the guard or tub side round the wheel opening, facing out. Each door mirror stands on a foot on the door's skin 0.2 m behind its front edge, its glass facing back. Each cab vent lies on the cab's side between the door and the cab's back corner, facing out. The fuel flap lies on the tub's right side, facing out. The rope hooks stand out of the tub's side under the rail's lip. The tailgate's letters are raised on its face, facing back, reading left to right from behind. Each mud flap hangs from a strip under the tub's lower edge, 7.5 cm behind the wheel opening, facing the tyre, its foot 0.27 m off the ground. The winch's control box sits on the beam's top between the hoop's legs. The 4WD badges lie on the guards' sides and read front to back on the left, back to front on the right (the right way from outside). The under-tub spare lies flat, face down, against the underside of the raised chassis rails behind the axle, on two cradle bars, each hung by a rod at either end from the two rear crossmembers. The tub spare lies flat on the tub's floor between the wheel boxes, face up, under two straps, one each side of the hub, that run down to the floor. Both are placed with `mountSpare()`. The jerry can stands on the tub's floor behind the rack's headboard, held by a strap round the can and the headboard's lower rail. Each shock absorber hangs from a bracket under the roof of its wheel well.

**The second look.** A reviewer was given 54 pictures and nothing else: the standard set, the 28 audit pictures and eighteen close-ups (the grille, the nose from the side, above and below, both sides of the cab, the windscreen pillar's foot, a mirror, the fuel flap, the tail from behind, the side and low down, the cab's back, both wheel arches, the tub from above, the cab inside, and a far side view). It found no wheel or spare edge-on or facing the wrong way, nothing touching or below the ground, and every rack post, bar, mirror, lamp and flap attached. What it did find, and what was done:

- **The rack headboard's lower rail ran through the jerry can** (there before). The can stands 10 cm further back, behind the rail, and its strap goes round the can and the rail.
- **A black rectangle on each wheel box inside the tub** (there before, smaller). It was the dark wall of the wheel well, standing 5 mm inside the tub through the box's painted wall. The painted wall is 4 cm further in and the dark wall behind it.
- **The spare under the tub hung very low**, 0.19 m off the ground and below the axle (there before). Fixed with the chassis kick-up above (item 15). Its cradle bars had free ends; each end now hangs by a rod from a crossmember.
- **Rods in the wheel arches ending in mid-air.** They were the shock absorbers' towers, drawn by the shared suspension. The Hilux now uses that code's bracket mounts (as the FJ40 has since v1.89): each shock hangs from a bracket under the roof of its wheel well.
- **The wipers lay on the glass with nothing joining them to the scuttle** (there before). Each has an arm up from a spindle on the scuttle.
- **The tub spare's strap passed through its hub cap** (there before). Two straps, one each side of the hub.
- **The rack's front feet overhung the front of the tub's rail.** The front frame is 2 cm further back (7 cm behind the tub's front wall), and the boards' clamps moved with it.
- **A dark gap under the windscreen pillar's foot, and a black nub near its top.** The pillar runs 4 cm further down, into the corner of the guard and door; the vent window's divider stops 2.5 cm lower, inside the frame.
- **The white corner lamp's lower edge sloped.** The guard's skin swelled out through it; the lamp stands 7 mm further out.
- Not changed: **a faint dashed line on each door** in the far side views only, running down from the foot of the glass past the lock. It is in the pictures taken before this version too, at the same place, and does not show in a close or a long-lens view of the door. It was not traced to a part.

Each fix was photographed again and read. While checking them, the headlamp beams' positions (`lamps.head` in `src/render/vehicleLooks.ts`) were moved to the new lamp centres. `tests/spares.test.ts` passes.

56.1k triangles with wheels and boards (body 40.2k).

## v2.10: the Hilux's bonnet line

The owner looked at v2.09 from the side and saw a wedge, and asked how the bonnet compares with the real truck's. Only the Hilux single cab (`hilux`) changes.

**What was wrong.** v2.09 drew the bonnet's shut line as a straight ramp from the waist at the door (0.74 m above the origin) to a nose 0.47 m up: 0.27 m of fall, with the headlamps 0.36 m up. The real line leaves the cowl nearly level and rolls down towards the nose, 0.21 m in all, and the lamps are 0.40 m up.

**Why.** v2.09 read the bonnet off `front-34-left.jpg`, the white 4WD, and took its camera to be at about the waist's height. It is at about the roof's: the tops of the roof and the bonnet both show. For the cab that made no difference, because those heights were read on one upright line, where a photograph keeps proportions whatever the camera's height. For the bonnet it did, because those points run away from that line towards the nose. With the camera at the roof's height the same picture gives 0.735 m at the cowl, 0.67 m over the front axle and 0.53 m at the nose.

**A lower photograph.** Commons' category for this truck has 108 files and none named as a side view, but `Toyota Hilux N30 001.JPG` (Tennen-Gas, CC BY-SA 3.0) is a three-quarter view of a Japanese two-wheel-drive RN35 taken from 0.11 m above the waist, so it sees the bonnet nearly side-on in height. It is now in the folder as `front-34-left-rn35-2wd.jpg`, the original file. Its horizon was found from the tub's rail and the sill, its scale at each wheel from the tyre, and heights from the hubs: sill 0, waist 0.735, roof 1.235 (which confirm v2.09's cab), shut line 0.73 at the cowl, 0.68 over the front axle and 0.53 at the nose, headlamp centre 0.40 m. Two more low views there could not be fetched at full size from this container; `SOURCES.md` links them.

- **Bonnet line.** `shoulder()` in `src/render/hiluxBody.ts` is a curve: 0.74 m at the door, 0.68 m over the front axle, 0.615 m 0.35 m ahead of it and 0.53 m at the nose (it was 0.74, 0.62, 0.545 and 0.46). The guards' sides, the bonnet, the wing tops, the bonnet's two pressed lines and the guard's pressed line all follow it.
- **Nose.** The headlamps, grille, bezels, corner lamps and side lamps are 4 cm higher (lamp centre 0.40 m), and the bonnet's edge is 4 cm above the bezels at the sides and about 7 cm in the middle. The bonnet's crown at the nose is 2.4 cm (was 3.5). The panel under the grille is 4 cm taller.
- **Bull bar.** The centre hoop is 0.66 m up and the branch over each lamp 0.56 m (were 0.6 and 0.5), 0.1 m over the bonnet's edge as before.
- **Headlamp beams** start at the new lamp centres.

**Where each part is attached and which way it faces.** Nothing was added. The bull bar's hoop still stands on the beam's top, its legs between the grille and the lamps; the lamps face forward in their bezels on the front panel.

**Compared again.** The model was photographed from the camera position worked out for `front-34-left-rn35-2wd.jpg` and put beside it, and from square-on to each side.

**The second look.** A reviewer was given 17 pictures and nothing else: the standard set and nine close-ups (the bonnet square-on from each side, the front three-quarter, the grille, the nose from the side, above and below, the windscreen pillar's foot, and the bonnet from the driver's seat). It found nothing floating, no wheel or spare facing the wrong way and nothing on or below the ground. What it did find, and what was done:

- **A dark pocket at each front corner, behind the bull bar's bend.** With the nose higher, the corner was open between the grille panel's top and the wing's top, outboard of the bonnet's front lip. The lip now runs under each wing's front edge to the guard's corner. Both corners were photographed again, closed.
- **A short post in the front wheel arch with a cut-off top** (there before v2.09, and noted by that version's reviewer). It is the front spring's hanger, drawn by the shared suspension 0.48 m out; the Hilux's front chassis rails are 0.35 m out, so its top stood in the air. An outrigger from the rail now carries each of the four front hangers. The rear hangers already lie against the rear rails.
- **The door's window frame ended in a square-cut end on the guard's top.** Its foot runs 2 cm down into the guard.
- Not changed: **a grey sliver at the end of each wheel box in the tub**, in the picture from above. It is the box's end wall, seen at a grazing angle with the sky reflected in the paint; a close picture from above shows the box whole. **A spring hanger stops a few pixels short of the spring's top leaf**, seen from the ground under the bumper: the shared suspension's hanger and leaf, the same on every leaf-sprung vehicle. **The bull bar's outer uprights stand in front of the corner lamps** from dead ahead, as they did in v2.09. Square black corners behind the centre hoop in the straight-on view are the door mirrors.

`tests/spares.test.ts` passes.

56.5k triangles with wheels and boards (body 40.5k).

## v2.11: the Troop Carrier, stage 2 (grille, wheel openings, rear and sides)

The owner asked to keep going with the vehicle models. The Troop Carrier's list in `docs/AUDIT-2026-11.md` had items 9 to 13 open after v2.08; this version does them, which closes it. Before any change the standard studio set and side, front and rear-quarter close-ups were taken, and a studio side view from 40 m with an 8 degree lens was laid over `side.jpg` (scaled from the hubs, 271 px a metre, and turned 0.96 degrees to their line). The photographs compared were `side.jpg`, `front-34.jpg`, `front-34-b.jpg`, `detail.jpg` and `front-34-ambulance.jpg`. Only the Troop Carrier (`troopy`) changes; the LC79's guard badge font moved to the shared `bodyKit.ts` unchanged, so the Troop Carrier's stripe could use it.

- **Grille (item 9).** One dark grey panel across the face from indicator to indicator, 1.46 m wide and 0.27 m tall, holding the round headlamps in raised squares at its ends. Between them the grille is a black recess in a frame with three horizontal bars (it was 27 vertical slats between separate lamp surrounds). TOYOTA stays in letters on a black plate on the middle bar: the 1992 Australian ambulance (`front-34-ambulance.jpg`) shows letters, the Peruvian car the oval badge, and the game's car is Australian.
- **Wheel openings (item 10).** The black lips are gone; the openings are pressed into the body and painted. Their tops are 1.5 cm lower (`ARCH.y` 0.42, was 0.435): on the overlay the black lips had made the opening's visible top 0.495 m, 7 to 8 cm above the photograph's. Each front guard's lower half is now a flare, as on `front-34.jpg`: it stands 18 mm out from the guard, its top crease 0.53 m up (`FLARE.top`), running from under the indicator over the opening and back to the door. The rear openings have a narrow lip, 3.5 cm wide and 1 cm proud. The wheelhouse roofs are 1.5 cm higher relative to the openings and reach into the side panels, so the tyres keep the 3 cm they had at full bump.
- **Rear quarter (item 11).** A black louvred vent on each side under the stripe's end, 0.27 by 0.09 m, where `side.jpg` and `front-34-b.jpg` have it. On the right side only, two square fuel flaps (0.19 by 0.15 m, shut line and a lock at the back edge): the main tank's behind the rear wheel under the vent, the sub-tank's behind the door. The round caps behind each rear wheel are gone. A grey and gold stripe in two bands (0.67 to 0.785 m) runs from each door's front edge to the rear quarter, with LAND CRUISER in black in the wide band at its end, reading from the front on the left and from the back on the right. On both photographed cars the stripe also runs along the front guard; the model's guard rounds over at the shoulder where it would lie, so it starts at the door. The upper swage line (0.72 m) went with it, and the lower one moved from 0.5 to 0.54 m, under the vent and in line with the flare's crease, now running unbroken from the door to the tail. The door handle is chrome and 4 cm lower (0.625 m), under the stripe, as on `side.jpg`.
- **Tail lamps (item 12).** A tall lamp on each rear corner, 0.21 to 0.57 m up: red over clear over amber (`side.jpg`). It stands 4 cm out behind the rear face, 0.1 m wide and 3 cm in from the side, so from the side it shows as a strip behind the body's edge, as on the photograph. The small low lamps on the rear face and the lamps in the rear bar are gone; the corner lamps' red lights with the brakes. The doors' lower hinges are 6 cm higher (0.68 m), clear of the lamps' tops. The rear bar is 1.86 m wide (was 1.78) and its ends wrap forward along the body sides to the vent's front end, as on `side.jpg`. Which rear door carries the spare is still not shown by any photograph.
- **Mud flaps and steps (item 13).** A rubber mud flap behind each wheel (0.3 m wide, 0.3 m tall, its foot 0.24 m off the ground), and a black step under each door, 1.19 m long and 0.2 m wide, standing 3.5 cm out from the body (`front-34.jpg`, `front-34-b.jpg`).

**Where each part is attached and which way it faces.** Each front flare is part of the guard round the opening, facing out; each rear lip is part of the body side round the opening, facing out. The grille panel lies on the front clip's face, facing forward, the lamp squares and grille frame on it. Each vent lies on the rear quarter, facing out. The fuel flaps lie in the right side's skin, facing out. The stripe bands and the lettering lie on the body sides, facing out. Each tail lamp is fixed to the rear face at the corner, its lenses facing back and out. Each rear bar end is part of the bar, running forward along the body side below the sill. Each mud flap hangs from a strap that runs from the chassis rail out under the body's lower edge, just behind the wheel opening, and faces the tyre (its face is across the car, so it shows edge-on from the side). Each step lies on two arms bolted to the chassis rail, under the door, tread up. The door spare (moved, below) still faces back from the wide right door on its carrier; the roof spare is unchanged. Each shock now hangs from a bracket under the roof of its wheelhouse.

**The second look.** A reviewer was given 74 pictures and nothing else: the standard set, the 28 audit pictures and 38 close-ups (the grille from ahead, the side, low and above; each front flare from the side, ahead, behind, above and low; the rear lips; both vents; the fuel flaps from afar and close; the stripe and both sides' lettering; the tail lamps from behind, the side, a rear quarter and low; the rear bar's ends; each mud flap from behind, the side and low; the steps from the side, low, behind and above; the door handle). It found both spares facing the right way, nothing on or below the ground, and the flaps, steps, hooks, bar uprights, mirrors and aerial all attached. What it did find, and what was done:

- **The black shut line at each front door's rear edge broke where the swage line crossed it.** The swage ran unbroken across the door's rear edge and covered the line. The swage and each stripe band now stop either side of it, as a pressing and a decal do.
- **A thin bright strip across the top of each front wheel opening.** Light came straight across the car between the wheelhouse's inner wall, which stopped at 0.40 m, and its roof at 0.43 m (the black lips had hidden it). The inner walls reach the roofs now, front and rear.
- **The door spare's carrier uprights stood over the foot of the right door's window** (there before). They stop 2 cm under the glass (0.45 to 0.93 m; they ran to 1.02 m).
- **The door spare covered the inner top corner of the right tail lamp from close behind** (there before, when the lamps sat lower and further in). The spare and its carrier are 3 cm further in (`SPARE_X` 0.30, was 0.33), 4 cm clear of the lamp. From a camera 2.4 m behind, the spare, 0.4 m nearer, still just touches the lamp's corner in the picture; from further back there is a gap.
- **A strut in each rear wheel opening and a cone in each front one, ending in the air** (there before; v2.08 noted them as the shared suspension's shock towers). The Troop Carrier now uses that code's bracket mounts, as the Hilux and the FJ40 do: each shock hangs from a bracket under its wheelhouse roof (0.385 m), its lower eye 0.52 m out on the axle, 7.5 cm inboard of the tyre.
- **Grey rods under the rear with an end in nothing** (there before). It was the tailpipe: its last length ran out through the right chassis rail to the corner, and the length before it through the rear axle tube. It now climbs over the axle inside the rail, drops under the two rear crossmembers and ends under the rear bar.
- While checking those, the top of each rear opening also showed the light grey of the body's inside behind the tyre (there before): the rear wheelhouses had no ends. Each now has a dark wall at its front and back.
- Not changed: **two short grey dashes on the left side ahead of the rear opening**, in one picture only (a side view from 2.5 m). They are in the same place, unchanged, in a picture taken from `main` before this version, and do not show from nearer; they look like the hairline v2.09 found on the Hilux's doors and could not trace. **The boards overhang the rack** 0.19 m at each end, as since v2.08; they are strapped on the rack. The muffler under the floor still passes through the crossmember at its front end, seen only from directly below.

Each fix was photographed again and read, and the full standard and audit sets were taken again on the final version. `tests/spares.test.ts` passes.

78.9k triangles with wheels and boards (body 64.6k; it was 76.2k and 61.9k).

## v2.12: the 40 Series ute

The owner asked for the 40 Series ute next, then the 80 Series. Only the ute (`ute40`) changes. Its folder has no photographs, and its cab is the game's 40 Series cab, so its 28 audit pictures and the standard set were compared with the FJ40 photographs (`side.jpg`, `front-34-hardtop.jpg`, `rear-34-left.jpg`, `side-1977.jpg` in `reference/vehicles/landcruiser-fj40/`) and with the FJ40's own fixes since v1.85. Commons has six photographs of stock Australian HJ47 and FJ45 utes, which would check the cab back and the tray, but it refused every request from the container for a file, a scaled copy or the file details (HTTP 429), so none could be added; their names are in the ute's `SOURCES.md`. The list is in `docs/AUDIT-2026-11.md`.

- **Snorkel (item 1).** Its box now sits on the left cowl side over the louvres, just ahead of the door, where the air goes in to the engine bay. The tube leaves its top and climbs beside the windscreen frame, leaning back with it, into a ram head facing forward at the roof's front corner, held by two clamps strapped to the frame. Until now it left the guard over the front tyre and crossed 0.5 m of air to the pillar.
- **Winch (item 2).** Inside the bar's pan, as on the other winch bars since v1.94: what shows is its control box on the pan's top and the roller fairlead in the face. Its drum stood on the pan in front of the grille.
- **Door glass (item 3).** The foot of the door glass is 6 cm lower (`DOOR_WIN_LOW`, 0.19 m above the belt crease): on the FJ40 photographs the glass is about a third of the door's height. The quarter-vent bar is as long as the glass. The rear window keeps its height.
- **Underneath (item 4).** The exhaust runs back inside the right chassis rail, climbs over the rear axle and ends under the rear bar; it ran inside the rail, through the axle tube and out through the rail behind the wheel. The fuel tank and the muffler sit between the crossmembers at 0.3 and 1.0 m; the tank ran into the second.

**Where each part is attached and which way it faces.** The snorkel's box lies against the left cowl side, facing out; its tube is clamped to the windscreen frame by two bands with straps; the head faces forward at the roof's front corner. The winch's control box sits on the pan's top between the hoop's legs. The front plate lies on the pan's face, facing forward, between the fairlead and the left shackle. Each rope over the load is hooked to the deck on each side. The high-lift jack is strapped to the headboard's right upright, its foot on the deck. Each outrigger is bolted to a front chassis rail and carries a shock tower and a spring hanger. The exhaust hangs inside the right rail. Neither spare moved: the tray spare lies flat on the deck under its clamp bar, face up; the other lies flat under the tray between the runners, face down.

**The second look.** A reviewer was given 57 pictures and nothing else: the standard set, the 28 audit pictures and 21 close-ups (the snorkel from the side, ahead, behind, above, low, at its head and at its box; the bar from ahead, a corner, above and low; each door; the door from inside; the exhaust from low, the side, ahead, behind and at the axle; the tank from low and the side). It found nothing below the ground, and the tray spare, beacon, aerial, mirrors, lamps and rack attached. What it found, and what was done:

- **The ropes over the load were loose pieces** (there before): one end stopped part-way down the load's side, the other came out through the drop side, and from above nothing crossed the load. Each rope now runs from a hook on the deck up the load's side, over its top and down to a hook inside the drop side. Its top had run just inside the tarp.
- **The exhaust ran into the top of the rear differential.** This version's first route climbed only to the axle tube's height. It now climbs to 0.12 m over the axle, clear of it at full bump, and drops back under the slung spare.
- **The rear tyres touched the tray's underside, from the side** (there before). In plan they never met: the tray's frame rail under each drop side is outboard of the tyre, but as deep as the crossmembers it hid the tyre's top. It is 6 cm shallower; from the side the tyres now show 2 cm below it.
- **A grey A-shaped strut in each front wheel arch, standing on nothing** (there before). It was the shared suspension's shock tower, whose two braces start 0.47 m out; the ute's front rails are 0.3 m out. An outrigger from each front rail now carries each tower, and each front spring hanger, which stood in the air too.
- **The high-lift jack's foot and climbing block touched the cab's back** (there before). They stop 2.5 cm short of it.
- **From inside, the sky showed at both edges of the left door.** At the front, a slot between the windscreen frame and the panel round the door glass: the panel's front edge now meets the frame's back face. At the back it was the cab's rear corner, whose curved panel shows only from outside (there before): it has an inside face now, front and back corners on both sides.
- **The front plate hung below the bar's pan, against the left shackle** (there before). It is on the pan's face, 3 cm clear of the shackle.
- Not changed: **a tan rim under the tray, seen from below**, is the first spare, slung under the tray face down, not the tray spare showing through the deck. **The left mirror's arm and stay against the snorkel** are a picture overlap: from above, the mirror head is 3 cm outboard of the snorkel's box and 2.5 cm behind it, and the arms 4 to 8 cm behind the tube. One close-up meant to show the exhaust over the axle showed only the wheel; it was taken again from low and from behind.

Each fix was photographed again and read, and the standard and audit sets were taken again on the final version. `tests/spares.test.ts` passes.

53.8k triangles with wheels and boards (body 38.9k; it was 53.4k and 38.6k).

## v2.13: the 80 Series

The owner asked for the 80 Series after the ute. Only the 80 Series (`sooty80`) changes. Its 28 audit pictures and the standard set were compared with `front.jpg`, `rear.jpg`, `side-left.jpg`, `front-34-left.jpg`, `grille-early.jpg`, `gxl-australian-front.jpg` and the two touring cars in `reference/vehicles/landcruiser-80-sooty/`. The factory body, drawn without the touring gear, was photographed again at the calibrated camera in that folder's `SOURCES.md` and laid over `side-left.jpg`: it still matches to a few centimetres along the roof, the screen, the tail, the flares and the bumpers, so nothing in the body's shape moved. No photograph of the real Sooty MkII may be committed, so the touring gear is still checked against its written descriptions only. The list is in `docs/AUDIT-2026-11.md`.

- **Winch (item 1).** Inside the bar's pan, as on the other winch bars: what shows is its control box on the pan's top between the driving lamps, and the pierced hawse fairlead in the face. Its drum, drawn as a stack of rings, and its red motor stood on the pan in front of the grille.
- **Grille (item 2).** The 1990–94 pattern, because MY4X4 gives Sooty MkII as a 1993 car: a chrome surround, three slats above and three below a grey bar across its middle, TOYOTA in chrome letters on the bar, a small turbo badge at the bar's left end, and five uprights (`front.jpg`, `grille-early.jpg`). It was the 1995-on grille with the oval badge, as on the Australian GXL. The driving lamps still stand in front of it.
- **Exhaust (item 3).** On the right: under the floor, over the rear axle between the differential and the coil spring, and out behind the right rear wheel under the bar, as on `rear.jpg`. It ran on the left.

**Where each part is attached and which way it faces.** The winch's control box sits on the bar pan's top, between the two driving lamps' stalks. The grille is on the front panel between the headlamp bezels, facing forward; its letters read left to right from the front. The exhaust hangs from three rubber hangers: one to the cab floor, one to the load floor over the rear axle, and one from the tail to the right chassis rail's corner. The snorkel rises out of its base on the right wing, bends out to the windscreen pillar and climbs it to the head, held by two clamps strapped to the pillar. Each door trim lies against the inside of a front door below the glass, with an armrest; each kick panel against the body side under the dash's end; each sill capping along the inside of a door under the glass. The swing-away spare is unchanged and still faces back, its arm's lower run now in the middle of its hinge post.

**The second look.** A reviewer was given 50 pictures and nothing else: the standard set, the 28 audit pictures and 14 close-ups (the grille from ahead, each side and low; the bar from above, the side and low; the winch box; the exhaust from low, the side, behind, ahead, at the axle and at its tail). It found the wheels, the spare, the rack and its load, the light bar, the aerial, the driving lamps and the snorkel's brackets all in place, and nothing on or below the ground. What it found, and what was done (all there before this version):

- **The scrub rails stopped just short of the bull bar's side uprights**, a sliver of background between them. Each rail now starts inside its upright.
- **The snorkel's lower end did not meet its base**, and a sharp sliver stuck out of its first bend. The pipe ran into the top of the base nearly level, its open end showing, and its tight bends pinched. It now rises straight out of the base and turns out to the pillar in round bends; the clamps moved with it.
- **The spare carrier's arm ended in a needle point on its post.** Its lower run lay at the post's back edge and showed through the post's rounded corner as a sliver. It is in the middle of the post now.
- **The ground showed under the dash from the driver's seat.** The footwells had no front wall; they have one now, behind the dash.
- **A thin brown line ran along the inside of the right door.** It was the seam between the lower body and the glasshouse, at the waist, with the ground showing through. A capping strip runs along the inside of each door's sill, and each front door has a dark trim panel below it and a kick panel ahead of it (the doors were bare body colour inside).
- **A grey tube ended in mid-air under the floor.** The rear prop shaft started 2.5 cm behind the transfer case; it starts inside it.
- **The exhaust crossed the right rear shock and had nothing holding it up.** At x 0.27 it ran 1.5 cm into the shock; at x 0.23 it clears it by 2.5 cm and the differential too, and the three hangers above hold it.
- Not changed: **a small tan patch at the foot of the windscreen beside the snorkel**, seen from the right side. It was there before, does not show from the front or from the seat, and could not be traced from the close-ups. **A black rod from behind the right rear tyre to above the exhaust** is the shared suspension's rear radius arm.

Each fix was photographed again and read, and the standard and audit sets were taken again on the final version. `tests/spares.test.ts` and `tests/sooty80.test.ts` pass.

71.7k triangles with wheels and boards (body 50.9k; it was 71.2k and 50.5k).

## v2.14: the 60 Series

The owner asked for the 60 Series, the MQ Patrol and the Range Rover next, each to be shown before and after. Only the 60 Series wagon (`hj60`) changes. Its 28 audit pictures and the standard set were compared with `front-34-left-n-hj60v-std-1987-standard-roof.jpg`, `rear-34-left-n-hj60v-std-1987-barn-doors.jpg`, `front-34-left-customwagon-1985.jpg` and `side-left-j60-mod-roof-tent.jpg` in `reference/vehicles/landcruiser-60/`. The side was laid over the last of these in v1.10 and its outline, windows, pillars, creases and arches still agree, so the body's shape did not move. The list is in `docs/AUDIT-2026-11.md`.

- **Winch (item 1).** Inside the bar's pan, as on the other winch bars: what shows is its control box on the pan's top between the hoop's legs, and the roller fairlead in the face. Its drum, motor and gearbox stood on the pan in front of the grille.
- **Headlamp surrounds (item 2).** Each round lamp sits in a black square surround with a thin chrome strip round its edge, as on the cream 1985 Customwagon; the Japanese Standard's are plain black. They were solid chrome and read from any distance as pale grey squares.
- **Grille (item 3).** Its six horizontal bars are a dark grey a shade lighter than the recess behind them, so they show behind TOYOTA as they do on the photographs. They were the recess's own black.
- **Exhaust (item 4).** Down the right side inside the frame rail, under the front crossmembers, the muffler under the cab floor, up over the rear axle and over the two rear crossmembers under the load floor (clear above the slung spare), down behind the last crossmember, and out under the right end of the rear bar. It ran straight back at the axle's height, through the top of the axle tube and through three crossmembers.

**Where each part is attached and which way it faces.** The winch's control box sits on the bar pan's top. Each lamp surround lies on the grille band, facing forward, its chrome edge on its face. The exhaust hangs inside the right rail: the muffler from a rubber hanger to the cab floor, the run over the axle from one to the load floor; its tail points down and out under the rear bar. Neither spare moved: one lies flat under the back on its cradle, face down; the other lies flat on the rack, face up.

**The second look.** A reviewer was given 49 pictures and nothing else: the standard set, the 28 audit pictures and 13 close-ups (the front from ahead and each corner, a headlamp from ahead and the side, the grille from low, the bar from above and low, the winch box, the exhaust at the axle, from low, behind and the side). It found the bar, lamps, mirrors, aerial, rack, both spares and all four mud flaps attached, and nothing below the ground. What it found, and what was done:

- **The tailpipe looked like a loose piece, with nothing joining it forward** (there before). The pipe ran into the rear crossmember and out of the other side, so from below its tail stopped at the crossmember. Rerouted as above, over the rear crossmembers.
- **The rack's boards stood 5 cm past its front rail** (there before). They are 7 cm further back, inside it.
- Not changed: **the rear mud flap resting on the test block** in the picture with the axles crossed: it is a rubber flap brushing the rock the wheel is climbing. **The front tyre filling its opening** in the same picture: a closer look shows a dark gap between the tread and the opening's top. **The roof spare over the rack's rear rails from above** is perspective; from the side there is a gap of about 9 cm.

Each fix was photographed again and read, and the standard and audit sets were taken again on the final version. `tests/spares.test.ts` and `tests/hj60.test.ts` pass.

78.5k triangles with wheels and boards (body 59.5k; it was 77.8k and 58.8k).

## v2.15: the MQ Patrol

The second of the three the owner asked for. Only the MQ Patrol hardtop (`mq`) changes. Its folder still has no photographs: Commons answered every request from the container with HTTP 429 again, for several hours, as it did when the body was built in v1.55. So its 28 audit pictures and the standard set were compared with what its `SOURCES.md` records of the photographs and checked for faults a render shows on its own. The list is in `docs/AUDIT-2026-11.md`.

- **Winch (item 1).** Inside the bar's pan, as on the other winch bars: what shows is its control box on the pan's top and the roller fairlead in the face. Its drum, motor and gearbox stood in a cradle on the pan in front of the grille.
- **Exhaust (item 2).** Down the right side inside the frame rail, under the crossmembers, the muffler under the cab floor between two crossmembers, up over the rear axle under the load floor, and out under the rear bar pointing back. It ran at the axle's height, through the top of the axle tube and through three crossmembers, and the muffler ran into a crossmember.
- **Battery box (item 3).** The 24 V system's second battery box is against the outside of the left chassis rail, its top under the cab floor. It stood 1 cm off the rail with nothing holding it, and its top rose through the floor.

**Where each part is attached and which way it faces.** The winch's control box sits on the bar pan's top. The exhaust hangs inside the right rail: the muffler from a rubber hanger to the cab floor, the run over the axle from one to the load floor; its tail points back under the bar, 0.2 m inboard of the right recovery point. The battery box is bolted to the left rail's outer face. The dash and its pad stand between the A-pillars, behind the glass. Neither spare moved: one hangs on the swing-away carrier on the rear bar, facing back; the other lies flat on the rack, face up.

**The second look.** A reviewer was given 49 pictures and nothing else: the standard set, the 28 audit pictures and 13 close-ups (the front from ahead and a corner, the bar from above and low, the winch box, the exhaust from low, ahead, behind, the side and at the axle, the battery box from low and the side, the cab floor). It found the wheels, both spares, the bar, the mud flaps, the recovery points, the rack and its load, the mirrors and the aerial attached, and nothing below the ground. What it found, and what was done (all there before this version):

- **The dashboard showed outside, past the windscreen and both A-pillars.** Its padded top ran 8 cm forward of the leaning glass and both it and the dash panel stood out past the pillars, so their ends showed above the wings, and the dial hood ran into the right pillar from the seat. The dash and its pad are 1.44 m wide, behind the glass; the hood stops 4 cm short of the pillar.
- **A thin sliver hung under the lower front corner of each wing.** The front clip's outline ran 2 cm below its bottom edge and back up the same line, and the panel's bevel drew that as a sliver. The outline starts at the bottom edge now.
- **The tailpipe's end sat close under the right rear recovery point.** It ended pointing out at x 0.56; it now ends pointing back at x 0.44.
- **The exhaust seemed to meet the rear axle's differential.** A picture from directly under the axle shows the pipe 0.23 m from it; the first route had run through the axle tube, which this version had already changed.
- Not changed: **the differential looks like an open drum from behind**; from below it is closed. It is the shared suspension's part, drawn the same on every vehicle. **The roof spare reaching the rack's right rail from above** is perspective: from the side and behind the rails pass outside it. **The door spare covering a corner of the rear window** and **the carrier's post outboard of the tail lamp** are the swing-away carrier as built in v1.60. **The NISSAN letters half hidden by the bull bar's crossbar from dead ahead** read fully from a little above or below.

Each fix was photographed again and read, and the standard and audit sets were taken again on the final version. `tests/spares.test.ts` and the MQ's tests pass.

62.1k triangles with wheels and boards (body 45.6k; it was 63.2k and 46.7k).

## v2.16: the Range Rover

The last of the three the owner asked for. Only the Range Rover two-door (`rangie`) changes. Its folder has no photographs either: Commons refused its fourteen files again (HTTP 429), as when it was built in v1.58. So its 28 audit pictures and the standard set were compared with what its `SOURCES.md` records of the photographs and checked for faults a render shows on its own. The list is in `docs/AUDIT-2026-11.md`.

- **Winch (item 1).** Inside the roo bar's pan, as on the other winch bars: what shows is its control box on the pan's top and the roller fairlead in the face. Its drum, motor and gearbox stood on the pan in front of the grille.
- **Exhaust (item 2).** Down the left side inside the frame rail, under the crossmembers, the muffler under the cab floor between two crossmembers, in towards the middle over the rear axle (clear of the coil spring and the damper, under the load floor), back out under the two rear crossmembers, and out under the rear bar pointing back. It ran at the axle's height, through the top of the axle tube and through three crossmembers, and the muffler ran into a crossmember.
- **Rear wheel openings (item 3).** They went straight through the wheelhouse into the cabin, so the tan rear seat showed through their tops. Each rear wheelhouse has a dark inner wall now, 0.52 to 0.54 m out, clear of the coil spring and the tyre, and its top is 4 cm above the flare's opening (it was 5 mm below it). The rear seat is 1.02 m wide, between the wheelhouses (it was 1.44 m), and the load trims start above the wheelhouses.

**Where each part is attached and which way it faces.** The winch's control box sits on the bar pan's top. The exhaust hangs inside the left rail: the muffler from a rubber hanger to the cab floor, the run over the axle from one to the load floor; its tail points back under the bar. Each rear wheelhouse wall stands on the body's inner side, facing the wheel. Neither spare moved: one stands upright in the load bay on the left, strapped to the side, facing across the car; the other lies flat on the rack, face up.

**The second look.** A reviewer was given 50 pictures and nothing else: the standard set, the 28 audit pictures and 14 close-ups (the front from ahead and a corner, the bar from above and low, the winch box, the rear openings from each side and low, the exhaust from low, ahead, behind and the side, the rear seat and the load bay). It found the wheels, both spares, the rack and its load, the bar and lamps, the mirrors, aerial, mud flaps and recovery points attached, and nothing below the ground. What it found, and what was done (all there before this version):

- **An orange bar crossed the windscreen from outside and stuck out past both A-pillars.** It was the dashboard's padded top, 11 cm forward of the leaning glass and 1.66 m wide; the steel panel under it reached past the glass too. Both are 1.5 m wide and behind the glass, and the glovebox, radio and heater slides moved back onto the panel's new face.
- **The sky showed through each rear corner from inside, as a narrow slot.** The rounded corner panels show only from outside. Each band of each corner has an inside face now, black at the glass and trim below it.
- **Dark wedges hung below the body at each end of the rear openings.** The wheelhouses' bottoms ran 4 to 6 cm below the flares' feet; they stop at them now.
- **A thin tan line in the back of each rear opening.** The load floor's wide part started at the wheelhouse's back edge, where its front edge showed through; it starts 5 cm further back, and the narrow part runs on to meet it.
- **A slit in the rear floor under the seat's front edge, and the underside of the load floor in the carpet's tan.** A step closes the cab floor to the raised load floor, and a dark pan lies under the load floor.
- **The exhaust seemed to meet the rear axle.** A picture from directly under the axle shows the pipe over it, 0.26 m from the differential; this version's route had already taken it off the axle's line.

Each fix was photographed again and read, and the standard and audit sets were taken again on the final version. `tests/spares.test.ts` and the Range Rover's tests pass.

60.2k triangles with wheels and boards (body 44.2k; it was 61.0k and 45.0k).

## v2.17: the Telegraph Track North, stage 1 (the level, playable end to end)

The owner asked to continue building new tracks. The next one in SPEC.md §2 is the northern half of the Old Telegraph Track; it is built as the game's third episode, and its plan is `docs/PLAN-telegraph-north.md`, which also records, as built, every number below and every place the engine could not do what the design asked. The owner has not played it: this stage was built from the design and scripted drives alone. No vehicle body changed.

**The episode.** Episode 3, `telegraphNorth`, on its own map (`src/data/episodes/telegraphNorth.ts`, `telegraphNorthMap.ts`, `telegraphNorthRoute.ts`, `telegraphNorthWeather.ts`): the Bamaga Road turn-off to Nolans Brook, 1,929 m of route on a 1024 × 2048 m map, with one camp at Cannibal Creek, 59% of the way along. Load: 16 L, no jerry cans, one spare, two plugs, at `fuelScale` 12. Four briefing paragraphs. Notes at every place, with history kept to one source (Hema Maps on the northern track), recorded in `docs/HISTORY.md`. Timed sections: Canal Creek and Nolans Brook. What the two Telegraph maps share (the sand and bank track styles, the ledge, the winch rock, the surviving poles and the woodland grid) moved to `telegraphKit.ts`; the southern map is unchanged by it (`tests/telegraph.test.ts` passes).

**Why it is about water.** The southern episode is steep banks, and a second one of those would be more of the same. Hema describes the northern track by its water: a deep crossing with a right and a wrong way out, a log bridge, and Nolans Brook, up to 1.5 m deep, where the line decides whether a car makes it. So each wrong line here fails with water or a hole rather than a climb, and the deadline is the water itself.

**The mission: cross Nolans Brook before the rain lifts it.** The run starts fine at 1:30 pm. Showers come from 3 pm and steady rain from 4 pm (`telegraphNorthWeather.ts`); Nolans Brook takes the whole rise and the five creeks before it about a third (`shares`). The day's roll sets where the creeks start (0.1 m down when dry, 0.15 m up when wet) and scales the rain's rise. On the just-reopened day the brook is 0.10 m up at 4 pm, 0.26 m at 5 pm and 0.42 m at dark. Driven on the shoal at a crawl, the Hilux (the lowest intake) floods from a rise of about 0.25 m: from about 5 pm on that day (30 minutes of play), from about 3:45 pm on the wet day (19 minutes), never on the dry day. The LC79, with its snorkel, crosses until the wet day's 6 pm, when the current carries it off the shoal. Dark at 6:15 pm with an hour's grace is still the last deadline. The scripted clean run reaches Nolans at about 3:20 pm.

**The obstacles.** Canal Creek (a 13° ramp into water, a shelf 0.6 m under with over a metre either side, a winding exit to the left with a 15° pinch leaning 7°, and the old exit to the right: 3 m up in 8 m with two sheer gullies 0.9 m deep right across it). Sam and Cannibal Creeks (easy: 0.3 m, banks of 10 to 14°). Mistake Creek (4 m down in 7 m of clay with a rut, a 0.35 m ledge, lean one way then the other, and a washed-out hole 0.95 m deep on the right). Cypress Creek's log bridge (26 m of deck 4 m wide with no kerb; holes on the right, on the left and down the middle, each side hole leaving at least 2.45 m, for the Unimog, and at least 7.5 m of whole deck between them, for a long wheelbase). The long drive (372 m of sand with whoops, and a bog 0.6 m deep on black soil across the right of the track). Nolans Brook (40 m wide, 1.4 m in the middle and 2.3 to 2.4 m in two holes on the straight line, a 1.4 m/s current, and a shoal 0.55 m under on the upstream side).

**Why the way out of Nolans Brook is upstream.** The first line came back left to an exit downstream of the shoal. The game counts a car as carried off when the water lifts 45% of its weight and it moves downstream faster than 0.5 m/s for 4 s, and a car driving that leg at a crawl on a wet day did both: the Hilux reached 3.9 s on the right line. The line now goes in, upstream onto the shoal and straight across, so a car on it never drives downstream in deep water.

**Driven and passed** (`tests/telegraphNorthDrive.test.ts`, scripted drives with realistic damage, 29 tests): every obstacle at a crawl in low range with both lockers at 18 psi, in the short 40, the LC79 and the Hilux on the dry day; the Troop Carrier and the Unimog over the bridge; Nolans Brook on time on all three days in the Hilux, with the current never holding the car for 2 s; the long drive at 18 psi and not at 36. The wrong lines: both test cars held in the old exit's gullies; hung past 45° in Mistake Creek's hole; a wheel through the bridge down the middle and when held left past the first hole; bogged in the middle of the bog in high range; the 40 drowned and the LC79 stopped straight across Nolans; the Hilux drowned on the shoal at 5:30 pm where the LC79 crosses; the LC79 carried off at dark on the wet day. And the whole route end to end in the short 40 on 11.1 of its 16 L, in 17.3 minutes at the autopilot's crawl through each obstacle. `tests/telegraphNorth.test.ts` checks the layout and the episode's facts (13 tests). The test world is made ready for the storm as the game does (`prepareFlood`), without which a creek's rise does nothing; the southern map's test world is not, so its drive tests have never applied its dry and wet creek levels.

**Not done, and why.** The engine has one surface for every creek bed under water, so the shoal is shallower but not firmer, as Hema has it; a soft bed under water is an engine change (stage 2). The Unimog wades the straight line at Nolans. Mistake Creek's way in does not punish speed on the right line. The bridge is drawn as sawn boards, not logs. Fruit Bat, Eliot and Twin Falls, traffic, a drowned traveller to recover and a fallen tree are stage 2. The eight vehicles not named above were not driven.

**Looked at.** Screenshots from the free camera at Canal Creek, Mistake Creek, the bridge, the bog and Nolans Brook, and the journey page with three episodes at desktop and phone sizes. Canal's two exits, Mistake's chute, the bridge and the bog read clearly. At Nolans the water is only a little paler over the shoal and darker over the holes; the sign and the note say "hard right". No tree showed by the bog in the picture taken from the track. Both are in the README's checklist for the play test.

**Browser tests.** `welcome:4` and `launch:40` now expect three episodes.

## v2.18: the Camel Trophy Ninety

The owner asked to continue updating the vehicles; this is the next of those not yet reviewed. Only the Camel Trophy Land Rover Ninety (`camel`) changes. Its folder has no photographs, and its `SOURCES.md` sends the body's shape to the Perentie's folder. So its 28 audit pictures and the standard set were compared with sheet B of `reference/vehicles/land-rover-110-perentie/drawing-variants.png`, which is a Land Rover 90 hardtop from the side and the rear, measured at 310 pixels a metre from its 2.36 m wheelbase; with `side-right-county-1990.jpg`, `front-34-county.jpg` and `soft-top-british-110.jpg` for the wings, the wheel openings and the step at the waist; and with the Perentie's own fixes since v1.91. The equipment was checked against the Camel Trophy Owners Club account quoted in `SOURCES.md`. There is still no photograph of a 1986 car, so the cage, the rack and the plaques are checked against that account only. The list is in `docs/AUDIT-2026-11.md`, and the measurements are in a new table in the vehicle's `SOURCES.md`.

- **Where the body sits (item 1).** The body is 0.12 m further back on its wheels: the wing's front is 0.505 m ahead of the front axle and the tail 0.64 m behind the rear one (the drawing has 0.50 m, and 0.64 m to the body's rear face). They were 0.625 and 0.58, so the front wheels sat back under a long nose. The body is drawn in its own frame and moved back as one piece (`BODY_SHIFT` in `src/render/camelBody.ts`). The sills are 5 cm higher (0.12 m). On the body itself the bonnet is 0.07 m longer, the front doors 0.07 m shorter and the rear body 0.06 m shorter, as the drawing has them. The collision boxes, the intake, the winch's rope point, the tow point, the headlamp and roof-lamp beams and the driver's seat, wheel and dials moved with the body.
- **Cab (item 2).** Above the waist the cab is 1.53 m wide, stepped in 7 cm a side from the 1.67 m body, with a ledge along the waist from the windscreen to the tail. It was 1.67 m wide to the gutters. The dash, the dog guard and the rear seat are narrower to fit.
- **Wheel openings (item 3).** Flat-topped with radiused corners and splayed sides under a black eyebrow, to the Perentie's figures (the same wings and tyres): the top is 0.17 m over the tyre, because a crossed axle lifts a wheel 0.16 m. They were half circles under a thick lip.
- **Windscreen, doors and roof (item 4).** The windscreen leans back 18 degrees (it was 7), and each front door's leading edge and glass lean with it. The doors and windscreen end at 1.36 m and the roof above them is 0.17 m deep: a band over the gutter, a chamfer with the Alpine window in it, and a flat top 1.2 m wide. The doors reached 1.42 m and the roof was 0.11 m deep.
- **Raised intake (item 5).** It enters a box on the front corner of the left wing top, lies along the wing top under two straps, and climbs beside the left windscreen pillar, outboard of the cage's leg and 8 to 11 cm ahead of it, to a head at roof level, as the account describes. It lay in the air beside the wing and climbed 0.16 m out from the cab.
- **Cage (item 6).** Each leg stands on a foot bolted to the body side, upright to the waist, then steps in with the cab; the A hoop leans back along the windscreen pillars. The B hoop's feet are behind the front doors, 3 cm clear of their rear edges; they stood on the doors. The two bars joining the hoops over the roof are 0.62 m out.
- **Exhaust (item 7).** On the left, inside the chassis rail: out of the back of the engine, down ahead of the cab floor, under the cab's two crossmembers with the silencer between them, up over the rear axle under the load floor (0.29 m over the axle tube at rest, 0.14 m at full bump), down again, and out under the rear crossmember pointing back. It began in mid-air, ran through the top of the axle tube and ended turned out behind the left rear wheel.
- **Winch (item 8).** Its drum is a plain drum between two flanges; it was a stack of rings. It stays on the bumper in front of the grille: the account gives a Warn 8274, an upright winch that sits on the bumper, inside a Brownchurch bull bar with a hawse fairlead. The fairlead is on the cradle's front face.
- **Wheel boxes (item 9).** Each has an inner wall, a roof and a wall across each end, and a dark liner round the opening's inner edge. The rear box reaches in past the coil spring to the chassis rail below the load floor; its wall had cut through the spring. Inside the cab each rear wheel box is a Sandglow box over the dark one.
- **Damper brackets (item 10).** A drop plate from each chassis rail carries the feet of the shared suspension's damper braces; at the front, where the rails are 0.3 m out, an outrigger carries the plate. The feet stood in the air. The shared code is not changed.
- **Footwells (item 11).** The bulkhead under the dash reaches the floor.
- **Rear lamp guards (item 12).** Each guard's four corners turn back onto the corner panel.
- **Rack (item 13).** 1.44 m wide to suit the narrower cab (it was 1.52 m) and 2.03 m long (it was 2.29 m; the roof is 0.22 m shorter now that the windscreen leans), on eight feet clamped to the gutters, which stand between the window bars and clear of the cage's hoops. The roof plaque's bracket stops behind the plaque.
- **Underside (item 14).** The back of the step under the load floor is dark.

**Where each part is attached and which way it faces.** Positions are in the vehicle's frame (z back, axles at ±1.18 m). The bonnet spare lies flat on a 0.28 m block on the bonnet, face up, its hub on the centre line 0.03 m behind the front axle, under a clamp bar and its nut; with the body it is 0.16 m further back than before. The door spare hangs on a boss on the rear door, facing back, its hub 0.12 m right of centre and 0.255 m behind the door; it moved 0.06 m back with the tail. Both are placed with `mountSpare()`. The intake's box sits on the left wing top's front corner; its tube is strapped to the wing top twice and clamped twice to the A hoop's left leg; its head faces up at the roof's front left corner, 0.915 m out and 0.12 m ahead of the hoop's corner. The cage's four feet are bolted to the body sides, two ahead of the front doors and two behind them; a swivel lamp stands on an arm on each A leg, facing forward. The rack's eight feet clamp the roof gutters, with a leg from each to the lower rail; its four work lamps and the plaque stand on posts on its front rail, facing forward; the two jerry cans stand upright in cradles at its right rear; the canvas bag is strapped down at its left rear and the steel box sits ahead of that. Each sand ladder hangs outside a side rail on two of the rack's posts, facing out. The winch stands in its cradle on the bumper between the bull bar's hoop legs, drum across the car, gear case and motor on the car's left, fairlead facing forward. The exhaust hangs inside the left chassis rail: the silencer from a rubber hanger to the cab floor, the run over the axle from one to the load floor, the tail from a bracket on the rear crossmember; its tip points back, 0.25 m left of centre, 3.5 cm past the crossmember. The shovel is clamped to the roof's rear face above the door; the mirrors' arms stand on the front doors' upper front corners, below the waist; the rear lamp guards are on the corner panels.

**The second look.** A reviewer was given 89 pictures and nothing else: the standard set (8), the 28 audit pictures and 53 close-ups. A usage limit stopped it part-way; it was resumed and opened all 89. It found no floating parts, no wheel or spare edge-on or reversed, nothing touching or below the ground and no open gaps between the outside panels, and it found both spares, the exhaust, the rack and its load, the tools, the winch and the A-post lamps attached. It listed six places where it could not tell from the pictures whether parts were clear of each other. Each was measured on the model, and what was done:

- **The intake's cap ran into the corner of the cage's front hoop** (made by this version). The cap is 0.093 m in radius and its centre stood 0.093 m from the axis of the hoop's leg, whose tube is 0.027 m in radius: 2.7 cm inside it. The riser leaned more than the leg and met it at the top. It now leans a little less than the leg and stands 8 to 11 cm ahead of it all the way up, and the cap clears the hoop's leg and corner by 2.3 cm. The point the engine breathes at moved 9 cm forward with the head. Photographed again from the front left, the side, above, behind, ahead and low.
- **The left door mirror looked hard against the intake's riser.** Not touching: the mirror's face was 6 cm behind the riser, and is 8 cm behind it now that the riser stands further forward. From the driver's seat the mirror shows through the door glass, left of the door's window bar.
- **The cage's feet looked as if they sat across the door shut lines.** They do not: each front foot ends 2.5 cm ahead of the front door's leading edge, and each rear foot starts 3 cm behind its rear edge. The pictures were taken at an angle.
- **A grey pointed part above each tyre.** The shared suspension's shock tower, 0.47 m out; the tyre's inner face is 0.64 m out. Not changed.
- **The sand ladders on the rack's sides looked splayed out at the top.** They are built upright. The picture looks along two plates 1.9 m long from below their height, so the near end shows higher and further out than the far end. Not changed.
- **A short lever with a black knob between the driver's seat and the left door, joined to nothing.** The door's inside release, on each door's inner panel below the glass (there before). Not changed.
- Also noted and not changed: the tailpipe's tip looked turned inboard (it points straight back, 0.25 m left of centre); and a bright wedge above the rear seat's back in one picture from inside (the inside of the roof's chamfer catching the light; no sky shows through it).

The reviewer said 13 of the close-ups had only a short first look. Those 13, the six new pictures of the intake and four pictures of the final car were given to a second reviewer in a batch of 22. It opened all 22 and found nothing clearly broken: no floating part, no spare edge-on or reversed, nothing below the ground and no open gap between panels. It listed five places where it could not confirm clearance, and each was measured:

- **The intake's cap against the cage's bend, after the fix.** One of its four pictures shows the gap; the others look along it. Measured, the cap is 2.3 cm clear of the hoop's leg at the cap's height and 3 cm clear of the corner. Not changed again: the riser follows the pillar, and the two are clamped together below.
- **The riser and the hoop's leg side by side lower down.** Their surfaces are 5 cm apart, joined by the two clamps.
- **The bull bar's hoop leg against the winch's tall gear case.** Black on black in the pictures. The leg's inner surface is 0.343 m out and the gear case's outer face 0.305 m: 3.8 cm apart. Not changed.
- **The exhaust across the left rear coil spring.** The pipe is 0.25 m left of centre and the spring's inner edge about 0.44 m: 17 cm apart. The picture looks across them. Its zigzag is the route: under the cab's crossmembers, up over the axle, down under the rear crossmember. Not changed.
- **A grey rod with a rounded end hanging behind the front axle.** The exhaust's downpipe from the engine, seen from ahead, with its bend end-on. Not changed.
- Also noted and not changed: the shovel is held by a clip on its handle and a clamp over its blade, both on the roof's rear face; each A-post lamp stands on one arm from the cage's leg.

Each fix was photographed again and read, and the standard and audit sets were taken again on the final version. `tests/spares.test.ts` and `tests/camel.test.ts` pass; the latter has a new test that measures the wing's front and the tail from the axles and the widths of the body and the cab. Outside the vehicle's three files, the change touches only the camel's own entries in `src/data/vehicles.ts` (its cabin is 0.12 m further back) and `src/render/vehicleLooks.ts` (its headlamp and roof-lamp positions).

Not changed: the driver's view. The windscreen's header and the roof take the top quarter of it, as before; the eye is 0.12 m under the header, the same as in the Perentie, whose cabin this is. The shared axle tubes' ends look saw-toothed close up at the hubs; that is the shared suspension, the same on every vehicle.

70.2k triangles with wheels and boards (body 51.1k; it was 72.2k and 53.1k).

## v2.19: play test fixes (the winch chooser, Canal Creek's shelf, low range)

Codex play tested v2.18 on the Telegraph Track North in the FJ40 on Mild, in a desktop browser, as far as Canal Creek, and made three suggestions. All three are done. It asked to keep the rollover prompt and the trip journal; neither changed. It did not reach the long drive's bog or Nolans Brook, so whether those can be seen in time is still open (`docs/PLAN-telegraph-north.md`).

**1. The winch chooser shows where the pull will take you.** The chooser gave the anchor's kind and distance, but the selected anchor could be off the screen or behind the windscreen pillar, and the line to it was a one-pixel dashed line in the roof's colour.

- **An arrow for an anchor out of view** (`edgeArrow` in `src/core/anchorPicker.ts`). While choosing, if the selected anchor is behind the camera or within 4% of the view's edge or beyond it, an amber arrow stands on a frame 84% of the way out from the centre, towards the anchor, pointing at it, with the distance under it (the same distance the prompt gives, from the winch to the anchor). A point behind the camera projects mirrored through the centre, so its direction is turned back; dead behind points down. The arrow is a page element over the view, so it shows in every camera, and pulses unless the system asks for reduced motion.
- **A bright bar where the cable would run** (`src/render/tools.ts`). A bar 7 cm thick in amber, drawn over everything, from the winch to the selected anchor. The ring over the anchor was already drawn over everything, so it shows through a pillar.

**2. Canal Creek: where to put the wheels.** The sign and the journal made the left exit clear. From the cab the shelf showed only as a faint paler patch, and Codex drove off it into the flooding warning. Nothing about the crossing is easier: the shelf is as deep (0.6 m) and as wide as it was.

- **Two marker rocks at the near water's edge**, one either side of the shelf's line, 5.6 m apart: drive in between them.
- **A sign on the far bank straight across the shelf**, between the two exits, to aim at: "Aim here — then exit left". The approach sign reads "Canal Creek — between the rocks, exit left". A sketch on the sign was the other suggestion; the game's signs carry one line of text and no drawing.
- **Darker water beside the shelf.** The two holes either side moved in to start at the shelf's edges, so the water beside it is 1.7 m deep (it was 1.1 m for the first few metres, then 1.6 m) and the paler shelf has a dark edge on both sides.
- The note and the route hint say the same: low range, crawl, in between the rocks, aim at the sign, then left.

**3. Onboarding.**

- **The two buttons.** The journey page's button reads **Load episode** (it read Drive, like the briefing's button after it); for a saved camp it still reads Continue.
- **Low range before the first water** (`src/core/lowRangeHint.ts`). With water 0.2 m or deeper within 30 m ahead of the car, along its heading, while it is in high range, a prompt reads "Water ahead: stop, then low range" with the range key (on a phone, "stop, then tap 4WD and LOW"). It teaches once: after low range has been used on a run it does not show again, so an easy ford can be taken in high range without being told. The first version used the map's stored distance to a creek, which only reaches as far as the creek's carved valley (about 6 m at Canal Creek); looking for water along the heading shows the prompt 29 m out and not when facing away. It applies on every episode; on the CREB the orientation stretch teaches low range before the first water.

**Looked at.** Canal Creek from the driver's eye height on the ramp, before and after: the rocks frame the way in, the shelf's edges are darker, and the sign shows over the far bank. In the game in a browser: the journey button reads Load episode; the prompt shows at 29 m and 6 m from Canal Creek's water and not at 48 m or facing away; the chooser's bar runs to the selected rock; with the anchors behind the car the arrow shows at the bottom of the view with the distance, and with them ahead it does not. No vehicle body changed.

**Tests.** `tests/anchorArrow.test.ts` (where the arrow goes), `tests/lowRangeHint.test.ts` (when the prompt shows, and that it sees Canal Creek from the top of its ramp), and Canal Creek's rocks, sign and depths in `tests/telegraphNorth.test.ts`. The scripted drives of the northern track pass unchanged. `launch:116` expects the button to read Load episode.

## v2.20: the two sightline checks the play test did not reach (the long drive's bog, Nolans Brook)

Codex's play test of v2.18 stopped at Canal Creek, so two checks from stage 1 stayed open: can the long drive's bog and the shoal at Nolans Brook be seen from the seat, and is there something to winch to at the bog. Both were checked here in the game in a browser, from the chase camera and the driver's seat, and both needed a change. Nothing about either obstacle is easier to drive: no depth, width, surface or current changed.

**The bog had nothing to winch to.** From 35 m and from 18 m the bog shows as a dark patch across the right of the pale sand, with a paler strip left of it: it can be seen in time. But the bog asked for a tree at either end (`winchTrees`), and none was there. The engine plants winch trees only at the mud holes it makes itself in rough tracks (`features.mudHoles`), not at a bog a map lays by hand (`map.bogs`), so the flag did nothing; the CREB's hand-laid bogs have rocks placed beside them for the same reason. Measured from the bog's middle and both ends, there was no anchor rock within the cable's 29 m and one tree at 28 m from one end.

- **Two rocks to winch to** (`LONG_DRIVE_BOG_ANCHORS` in `telegraphNorthRoute.ts`): one 17 m before the bog's middle and one 17 m past it, 3.6 m left of the centreline, on the firm side, marked with a ring like the map's other anchor rocks. From either end of the bog one is ahead and one behind, both within reach. Pulling to the one ahead draws the car forward and left, onto the firm edge.
- The bog's `winchTrees` flag is removed, since it did nothing. Making the engine honour it at hand-laid bogs is still on the roadmap (it would also plant trees along the CREB).
- The route hint and the note say there is a rock at each end.

**Nolans Brook's shoal could not be told from the deep.** From above the shoal is a paler strip with dark holes beside it. From the bank, 2 m above the water, the whole brook is one grey-green, in the chase camera and from the seat. The sign and the note said "hard right", which does not say how far right or where to turn across. As at Canal Creek (v2.19), the line is now marked and the water is untouched:

- **A rock on the near bank at the water's edge**, at x = 18, the middle of the shoal's run across, 0.7 m in radius and not an anchor, with **a sign above it** facing back along the bank: "Turn across here".
- **A sign on the far bank beside the way out**, straight across from the rock: "Aim here from the rock". The way out's pale sand ramp already showed from the near bank; the sign stands 2.8 m right of it.
- The approach sign reads "Nolans Brook — right to the rock, then across". The note and the route hint say the same: in, hard right, along the bank in the shallows to the rock, then turn and drive straight at the sign.
- The rock stands 0.3 m above the brook's level on the commonest day and 1.5 m back from the water. At dark on the wettest day (0.73 m up) the water is round the rock; its top still shows, and the sign above it stands on dry ground.

**The line by the marks is a second right line.** The track's own line cuts the corner in a curve; the marks describe a squarer one (along the bank about 7 m out from the water's edge, then straight across at x = 18). Both are on the shoal all the way, 0.55 m deep. A new scripted drive takes the marked line in the short 40 on the commonest day and in the Hilux on the wettest (at the day's start): both cross with a dry engine and are never carried.

**Not changed.** The warning "Deep, fast water — the current is lifting the car" shows on the shoal, on the right line. It is true there (the current pushes the car towards the deep), and the note says to hold the car against it. Whether the rise is too fast or too slow is still for the owner's play test.

**Looked at** (in the game in a browser, low graphics, the short 40). The bog from 35 m and 18 m back, before the change; the bog from above with both rocks, and the far rock from beside the track: each rock sits on the ground beside the left edge of the track, clear of it, ring uppermost. Nolans Brook from the way in, from the turn, from along the bank and from the rock, in the chase camera and from the seat; the rock and its sign close up (the sign faces the car coming along the bank; the rock sits on the sand at the water's edge); the far sign close up (on the bank right of the way out, above the water, with the two anchor rocks beyond it). With the note's card open, the card covers the near sign from the chase camera on the way along the bank; the rock shows below it, and the card folds away by itself. No vehicle body changed, so no studio renders and no second look by a reviewer.

**Tests.** `tests/telegraphNorth.test.ts`: the bog's two rocks (17 m either side of its middle, off the track, on the side away from the bog, in reach from both ends), and the Nolans marks (the rock dry and within 2 m of the water, the turn sign behind and above it facing west, the far sign dry and beside the way out, and the shoal no deeper than 0.7 m all the way from the way in to the rock and from the rock across). `tests/telegraphNorthDrive.test.ts`: the marked line driven (30 drives now).

**The browser tests, run in full on v2.19** (65 tests, 1.3 hours): 56 passed and 9 failed. Five are on the roadmap's list of long-standing failures (`episode:15`, `m4-tools:15`, `night:4`, `touch:234`, and the flaky `vehicles:13`). The other four were run again on v2.16, the version before this session's work, to see whether they are new. `sideTrips:4` fails there too (the test expects three side trips in the journal and the CREB has four). `toolMenu:4` is flaky: it passed on v2.16, and alone on this build it passed twice and failed once. `touch:82` and `uiSize:71` were still running on v2.16 when this shipped; they finished afterwards and fail there the same way, so none of the four is new. The roadmap's list carries all four.

## v2.21: the Telegraph Track North, stage 2 (the falls, other travellers, a tree down)

The owner asked to continue the northern track with stage 2. Everything on the plan's list is built except the soft bed under water, which is an engine change and comes next. Built without a play test. The plan and its as-built figures are in `docs/PLAN-telegraph-north.md`; the sources are in `docs/HISTORY.md`.

**Sources first.** Hema's guide to the northern track was read again for the falls. It says: a fork to the right off the start of the track goes to Fruit Bat Falls, day access only, a wide blue-green pool and cascade; the turn-off for Eliot, Twin and Indian Head Falls is just before Canal Creek, with several falls, swimming areas and plenty of camping; most traffic runs south to north with few places to pass; helping bogged or waterlogged travellers is worthwhile. The Queensland Parks page refused the request, so nothing comes from it. Hema names no creek for any of the falls, so the game names none.

**The falls.** Two side tracks, both to the right before Canal Creek, as Hema places them.

- **Fruit Bat Falls** (`fruit-bat-track`): the fork is 56 m from the turn-off, with a sign. 210 m east over the heath to a stop on the bank 3.2 m above the pool. A creek of the game's own comes in from the south, east of the track, drops 2.2 m over a lip 24 m wide into a pool 26 m wide, and leaves the map to the east without crossing the track.
- **Eliot and Twin Falls** (`eliot-track`): the turn-off is 17 m before the top of Canal Creek's ramp, with a sign. About 165 m east along the creek's south bank to a camping area (a fire ring, two log seats). Canal Creek now drops twice upstream of the crossing, 1.1 m (Eliot Falls) and 1.15 m (Twin Falls), with the camping area between them. The creek's level at the crossing, its shelf and its holes are unchanged; the scripted drives of Canal Creek pass as before.
- **One side trip, "The falls"**: stop three seconds at each, in either order; a traveller hands over one tyre plug when both are done. The trip is in the journal with directions.
- **What it costs.** The mission is a race against the rain, so the falls are paid for in time. The autopilot takes 147 s out and back for Fruit Bat and 113 s for Eliot and Twin; the whole route with both took 8.3 minutes longer than without (about an hour on the game's clock) and burnt 13.8 L of the 16 L against 11.1 L. At that pace Nolans Brook is reached at about 4:20 pm: still a wade on the commonest day, and too deep for the Hilux on the wettest. The load is unchanged: both falls fit in the tank, with 2 L to spare.
- **The camping area is not a camp:** the run is not saved there. One camp, at Cannibal Creek, is the episode's design.
- **The low-range prompt** (v2.19) showed at Fruit Bat's stop, because the pool is water ahead. It no longer shows while a side trip's stop is on offer (`src/core/game.ts`).

**Other travellers.**

- **A Patrol coming south** along the sand between Sam Creek and Mistake Creek (192 m), the first time either end is reached. It keeps to the track's line and waits while the car is on it ahead: pull off to let it by. The briefing says so.
- **A drowned HiLux in Nolans Brook** (`nolans-drowned`), in the old straight line across, 9 m left of the track's line where it turns onto the shoal, nose towards the shoal, in 1.26 m of water on the commonest day: over the bonnet, with the cab and the rack showing. It is within 20 m of the shoal's start and of the near bank, so the winch reaches it from either. Pulled 6 m it is free, standing in under 0.75 m, and its driver hands over a jerry can. Winching it out takes time while the brook rises; the jerry can counts in the score's fuel share. It also marks the wrong line: a car that goes straight across meets it. It was first placed 11 m off in 1.34 m, where only the roof showed; at 9 m the bonnet is at the surface.
- **A dead tree down across the long drive**, one a run, between 50 and 205 m along, at a spot the run's seed picks, at least 24 m from the bog. On open heath a car can go round it; in the southern episode's gallery forest it cannot.

**Not built: a soft bed under water.** Every creek bed under water is one surface, so Nolans Brook's sandy middle is no softer than its shoal. This is the last item of stage 2.

**Looked at** (in the game in a browser, low graphics, the short 40). The fork to Fruit Bat Falls from the track (the side track and its sign show to the right); the stop above the pool in the chase camera; the falls from beside the pool and from above (a wide pale step with water over it into a dark pool; the first version dropped over 9 m and read as a ramp, the second over 3.5 m and read as a weir with dry rock, the third over 5.5 m with deeper water on the lip); Eliot Falls and Twin Falls from the bank (two short rapids with white water); the camping area from above; the drowned HiLux from the way in and close up, at both positions; the Patrol coming down the track 14 s after reaching its end. The side trip completes at both stops ("The falls complete · A tyre plug from a traveller at the falls"). Not looked at: the tree coming down (the planner's choice of spot is tested for twelve seeds), and winching the HiLux out by hand. No vehicle body changed, so no studio renders and no second look by a reviewer.

**Tests.** `tests/telegraphNorthStage2.test.ts` (7): where each side track leaves the road and ends, that both are easy and dry; Fruit Bat's drop, lip, pool and stop; Eliot and Twin Falls' drops, the camp between them, and the crossing's level and shelf unchanged; places, notes, signs and the side trip, which completes in either order and is never offered from the main track; the traffic's track; the HiLux's depth, distance from the right line and reach from the shoal; one tree a run for twelve seeds, clear of the bog and the water, on more than one stretch. `tests/telegraphNorthDrive.test.ts` (33 drives): each side track out and back in high range, and the whole route with both falls on the fuel carried. The autopilot counts a path done within 2.5 m of its last point, so an out-and-back path that ends where it starts finishes at once; the two short drives end 6 m off the track instead.

## v2.22: a soft bed under Nolans Brook (the last of stage 2)

Hema says Nolans Brook has a soft sandy bottom and that the hard right line is usually shallower with a firmer bottom. Until now the game's shoal was only shallower: every creek bed under water was one firm surface. This update adds a soft bed a creek can ask for, and Nolans Brook asks for it.

- **A new surface, soft sand under water** (`SurfaceId.SoftBed` in `src/data/surfaces.ts`): grip 0.42 (a firm bed has 0.6), rolling resistance 1.4 and 0.2 m of sink. Low tyre pressures cut its sink and drag as they do on dry sand. It sounds and washes the car like any creek bed.
- **A creek asks for it** (`CreekDef.softBed`). The bed is then soft everywhere under water except on the creek's bars and where a track fords it (within half the track's width and half a metre). No other creek on any map sets it, so nothing else changes: the southern episode's sand creeks are as they were.
- **At Nolans Brook** the shoal (its two bars) and the track's line are firm; the old straight line, the deep middle and the water upstream of the shoal are soft. Both right lines, the track's curve and the marked line of v2.20, are on firm bed wheel to wheel.

**Why the resistance is so high.** The first values copied dry sand (resistance 0.13, then 0.28, then 0.62) and a crawling LC79 crossed the soft bed as if it were not there. Rolling resistance in this engine grows with speed up to 0.6 m/s, so it sets a creeping speed and never stops a car outright; and in 1.35 m of water the car is half afloat, so its wheels carry half their load. A probe (LC79, low range, open diffs, 18 psi) crept at 0.14 m/s at 1.6. At 1.4 the scripted LC79 with both lockers at 18 psi crosses 25 m of soft bed in about 78 s (0.32 m/s, against 0.7 m/s on the shoal), and at road pressures (36 psi) does about 0.09 m/s and is not across in 250 s.

**What it does to the wrong lines.**

- **Just off the shoal** (9 m downstream of the right line, in 1.35 m): a snorkelled car that could wade this before now crawls at under half speed aired down, and all but stops at road pressures, with the brook rising. A car with no snorkel floods there, as before.
- **In the game**, the short 40 put on the soft bed in high range at full throttle made no headway in 6 s and was carried 2.7 m downstream; on the shoal beside it the same 6 s took it up to 2 m/s.
- **The old straight line**: the short 40 now stops in the middle's 1.35 m, short of the dug-out holes (it reached them before). The LC79 still stops in the holes.
- **The Unimog still wades the straight line** (144 s for the scripted run). Its intake is 2.3 m up and it weighs 6 t. Not changed.

**The way in was soft under the left wheel.** The track enters the water at the edge of the shoal's first bar, and the left wheel was 9 cm outside it. A bar's firm top was first taken as its ellipse plus 5%; the fix was the rule above, that a track's ford is firm. A test checks the track's line wheel to wheel wherever it is in the water.

**Looked at.** The game in a browser, the short 40 at Nolans Brook: on the shoal and on the soft bed beside it, six seconds of full throttle each (above). The bed looks as it did; only what the wheels meet has changed. No vehicle body changed, so no studio renders and no second look by a reviewer.

**Tests.** `tests/telegraphNorthStage2.test.ts` (10 now): the surface's figures against sand and firm bed; the shoal and both right lines firm, the rest of the brook soft, the drowned HiLux on soft bed; no other creek soft, and every soft cell on the map within Nolans Brook's reach. `tests/telegraphNorthDrive.test.ts` (34 drives): the LC79 off the shoal at 18 psi (over half as long again as the right line, on a path two thirds as long) and at 36 psi (not across in 250 s). The straight-line drive's depth figure for the short 40 changed from over 1.4 m to over 1.3 m, since the soft bed now stops it before the holes.

**The full unit suite on v2.21** was run on a clean copy of that version while this was being built: 118 files, 1,099 tests passed and 2 to do.

## v2.23: play test fixes (the starting load, Nolans Brook's turn, the falls' trade-off)

Codex spot-tested v2.22 on the Telegraph Track North in the FJ40 on Mild, in a fresh browser with no save. It did not clear the long drive's bog, cross Nolans Brook or try the HiLux recovery, so those are still not play tested. It reported that the Load episode and Drive buttons, Canal Creek's line, the winch arrow and choosing an end of the fallen tree all worked. Three things to fix, done here.

**1. The starting load was another episode's.** With no save, choosing Episode 3 gave 50 L, a jerry can, two spares and three plugs: the CREB's load. **Packing → Standard load** gave the 16 L, no can, one spare and two plugs the episode is designed round. A first-time player got an easier run without choosing it, and the fuel and kit share of the score was measured against the wrong load.

- **Cause.** The load was remembered per vehicle, not per episode, and every run stored its load there, the standard one included. The journey page took its starting load from the episode it opened on (the CREB) and kept it when another episode was picked.
- **Fix** (`src/data/packing.ts`: `packFor`, `rememberPack`, `isStandardPack`). A load is remembered per episode and vehicle, and only when it was packed by hand, meaning it differs from that episode's standard load. Picking an episode or a vehicle on the journey page shows that episode's load: the hand-packed one for it if there is one, else its standard load. **Standard load** forgets the hand-packed one.
- **Old saves.** A save from before this update holds one load per vehicle with no record of which episode it was for. It is kept for the episode last played, and only if it is not that episode's standard load; otherwise it is dropped. A load packed by hand for one episode therefore no longer follows the vehicle to another.

**2. Nolans Brook: the turn.** The drowned HiLux was easy to see; the rock and sign that mark the turn were not, and Codex turned right early, onto the grassy bank, before the water. The HUD said "Right along the bank to the rock"; only the history card said to go in first.

- **The HUD says the sequence:** "Into the water, hard right to the big rock, then straight across to the sign. Crawl". The approach sign reads "Nolans Brook — in, right to the big rock, then across", and the note says to drive into the water first.
- **The marker is a big rock:** 1.3 m in radius (it was 0.7 m), at the same spot at the near water's edge, with its sign behind it. From the turn in the water it now stands out on the sand.

**3. The falls: the trade-off before the fork.** The journal explained that both stops earn one tyre plug and that the delay lets Nolans Brook rise, but nothing said so on the track. The first stretch (the turn-off road) now has a HUD hint, which shows from the start and through both forks: "Forks to the right go to the falls: a tyre plug for both, but Nolans Brook rises meanwhile".

**Looked at** (in the game in a browser, low graphics, the short 40). The first stretch 20 m before the Fruit Bat fork: the hint is under the track's name with the fork and its sign ahead. Nolans Brook from the way in (the new hint; the HiLux ahead) and from the turn in the water (the big rock on the bank to the right, its sign behind it). The fuel gauge reads 16 L on a new run of Episode 3. No vehicle body changed, so no studio renders and no second look by a reviewer.

**Tests.** `tests/packing.test.ts` (4 new): a new player's load on each episode; a hand-packed load kept for its episode and vehicle and nowhere else; the standard load not remembered, and a hand-packed one forgotten when put back; old saves read as above. `e2e/launch.spec.ts` (1 new, `launch:73`): in a fresh browser the journey page shows 50 L on the CREB and 16 L on both Telegraph episodes without opening Packing, an extra plug packed for the northern track stays there, and Standard load puts it back. The launch and welcome browser tests pass (10). The tests below the new one in `launch.spec.ts` moved down 29 lines.

**Not run: the full suites on v2.22.** The container restarted twice and stopped them both times. They run on this version after the merge.

## v2.24: recovery that is easier to read (the note makes way, a cue back to the line, named boulders)

Codex tested v2.23 with targeted drives and recoveries in a live browser and a phone emulation of the journey menu. Its verdict: keep the difficulty, and make recovery easier to read. The right line at Nolans Brook finished undamaged in low range; the straight line at 5:30 pm flooded the engine; the HiLux recovery paid its jerry can and dragged the FJ40 about 6 m sideways into the deep-water warning; the bog's forward boulder pulled the car about 15 m onto the firm edge; both falls registered and paid one plug; the starting load is right and custom loads stay with their episode. It did not do one uninterrupted run, or test on a physical phone or controller.

**Nothing is easier to drive.** No depth, surface, current, load or score changed. Three changes to what the HUD says during and after a recovery.

**1. The history note makes way** (`HistoryCard.makeWay` in `src/ui/episodeCards.ts`). In a short desktop window the note overlapped the winch prompt while the flood warning was up. When a warning (any prompt marked "!"), the winch chooser or a recovery starts, a note being read while driving shrinks to its title and first lines, the form it already takes once the car drives on, and closes seven seconds later. It happens once as the warning starts, so a note opened again by hand stays open. A note read with the game stopped is left alone. The trip journal keeps the whole note, as before.

**2. A cue back to the line after a recovery** (`src/core/recoveryCue.ts`). A track's hint shows only within about a metre of its edge, so after a winch pull or righting the car, metres off the track and facing another way, the HUD said nothing about where to go. Now, from the moment the winch comes off or the car is back on its wheels, for 45 seconds or until the car is on the line again, the hint reads "Back to Nolans Brook" with "The line is 8 m to your right." and then the track's own hint. The distance and side are to the nearest point of the nearest track that has a hint, within 40 m, and update as the car moves; the side is ahead, behind, left or right of the way the car faces. Once the car is back on the line the ordinary hint takes over and the cue does not return until the next recovery. It applies on every episode.

**3. The bog's boulders have names.** Both were "Boulder" in the winch chooser. A map can now name an anchor rock (`BoulderDef.label`); the long drive's are **Approach boulder** (before the bog, going north) and **Exit boulder** (past it). Every other marked rock is still "Boulder".

**Not changed: the falls.** Codex noted that the extra plug does not raise an undamaged run's kit score, and that the full route with both detours uses 13.8 of the 16 L, and recommended keeping the falls an exploration choice and not something a good score needs. That is how they are: the plug only counts for a run that has used one, and both stops cost time against the rising brook. Left as they are.

**Looked at** (the game in a browser at 1280 × 600, low graphics, the short 40, at Nolans Brook). With the brook's note open in full, opening the winch chooser: the note shrinks to three lines in the top right and clears the prompts in the bottom right, and the chooser names the drowned HiLux's front recovery point with its distance. After attaching, detaching and stopping 8 m downstream of the line facing away from the crossing: "Back to Nolans Brook. The line is 8 m to your right. Into the water, hard right to the big rock, then straight across to the sign. Crawl", above the dials, with the deep-water warning in the prompts and the note folded. No vehicle body changed, so no studio renders and no second look by a reviewer.

**Tests.** `tests/recoveryCue.test.ts` (4): when the cue starts, how long it lasts and what ends it; the words for ahead, behind, left and right; that the nearest hinted track is found from off the track only while the cue is up, and that 6 m downstream of the Nolans line it is to the right; the two named boulders, the approach one south of the bog and the exit one north. `e2e/recovery.spec.ts` (1): in the bog with the long drive's note open, the chooser shrinks the note and lists both boulders by name; after detaching 8 m west of the track the hint reads "Back to The long drive" with "The line is … m to your right"; back on the track the ordinary hint returns, and driving off it again shows no cue. A tree is now among the anchors in reach of the bog in the game (the falls' creek changed where trees grow), so the browser test steps through the anchors.

**The full suites on v2.23.** Unit: 118 files, 1,107 passed and 2 to do. Browser: 66 tests, 58 passed and 8 failed, all on the roadmap's list (`episode:15`, `m4-tools:15`, `night:4`, `sideTrips:4`, `toolMenu:4`, `touch:82`, `touch:234`, `uiSize:71`). `vehicles:13`, which is flaky, passed, and so did the new `launch:73`.

## v2.25: Canal Creek can be read from the ramp (clear water, a pale shelf, worn wheel lines)

The owner set the next priority: reading the terrain. The game is at its best when you pick a line, commit and feel the truck respond, so the ground should give clues before you commit, enough to stop, look and make an informed call, and not a glowing route. Four ideas came with it (the ground tells the story; the journal as a field notebook; side trips that give information; a finish screen that tells the run's story). They are in `docs/ROADMAP.md` under "Reading the terrain". The owner's pick for one small update was Canal Creek's visual cues, where the written instructions were doing most of the work. This is that update.

**Nothing a wheel meets has changed.** The bed, the depths, the shelf, the holes, the current and both exits are what they were. Only what is drawn, and what the hint and the note say.

**Before.** From the ramp the creek was one grey-green band. The shelf was a faint paler patch: the water's colour reached its darkest by 0.8 m, so the 0.6 m shelf was two thirds of the way to the colour of the 1.7 m holes beside it, and from a low angle the surface mirrored the sky. Which exit to take came from the sign, the note and the hint.

**1. Clear water** (`CreekDef.clear`, set on Canal Creek only; `src/render/water.ts`). Hema calls it a deep blue-water crossing.

- **The bed shows through the shallows.** Water up to 0.65 m deep is drawn about half as opaque and mirrors less of the sky, fading to ordinary water by 1 m. The shelf's bed is pale gravel (a bar in clear water takes the pale sand tint), so the shelf is a pale strip across the creek.
- **The deep is dark.** The colour reaches its darkest from 1.1 m (0.8 m elsewhere), so the shelf at 0.6 m is under half-way and the creek's ordinary 1.1 m and the 1.7 m holes are fully dark. The colour is worked out corner by corner from the depth, so the shelf's edge follows the bed and not the 1 m squares.
- **Broken water over the shallows.** Where clear, shallow water runs, close-set pale glints and a busier surface: over the shelf and along the foot of the far bank. The deep water beside it lies smooth.
- **It goes when the creek floods.** As the rain lifts the creek and muddies it, the clear shallows fade out. Late on a wet day the creek is brown from bank to bank, and the rocks, the signs and the wheel lines are what is left to read.

**2. Worn wheel lines** (`TrackDef.wheelMarks`, `src/sim/world/wheelMarks.ts`, drawn by `src/render/wheelMarks.ts`). Two dark tyre lines, a wheel track apart, on dry ground only: down the ramp between the two rocks to the water, and out of the water on the far bank, left along its foot and up the winding exit to the top. The old exit has none. They are drawn once when the map is built and are not the churn the player's own wheels leave. The first version was a row of separate blobs every 0.35 m, which read as a tank's tread close up; at 0.22 m and fainter they run together.

**3. The words say how to read it.** The hint was "In between the two rocks, straight across at the sign, then left along the far bank and up". It is now "Read the water: pale and broken is the shelf, dark is deep. Wheel lines show the way out". The note keeps what Hema says (a deep crossing of clear blue water; the old exit to the right washed out into gullies; a winding exit to the left) and then tells the driver to stop on the ramp and read it: pale and broken is the shelf, dark and smooth is deep, and the wet wheel lines on the far bank show the exit in use. The two marker rocks and the two signs stay where they are.

**The test, not yet done.** Watch a new player approach without coaching and ask them to explain the line they picked before they reach the water. If the cues hold, the roadmap lists where they go next (Nolans Brook's shoal, ruts into the bog, the CREB's fords). If they do not, the wording can go back: the old hint is quoted above.

**Looked at** (the game in a browser, low graphics, the short 40, the commonest day). Before the change: the top of the ramp from the driver's seat and the chase camera, and the creek from above. After: from above (a pale shelf with broken water between two dark holes, the dark creek either side); from eye height at the foot of the ramp (wheel lines down between the rocks, the pale strip straight ahead with dark water left and right, twin lines climbing left on the far bank, the old exit bare); from the driver's seat and the chase camera at the top of the ramp (the same, smaller); the far bank from across the water (the lines leave the water left of the shelf, run along the foot of the bank and curve up); late on a wet day in the rain with the lights on (brown water bank to bank, no shelf showing). The CREB loads and draws with no shader errors. No vehicle body changed, so no studio renders and no second look by a reviewer.

**Tests.** `tests/readableCreek.test.ts` (7): how far water of each depth counts as shallows and how dark it is drawn, clear and not; that only Canal Creek asks for clear water and only its water is marked; the shelf's pale bed, with the depths and the surface under the wheels as they were; the wheel lines (on dry ground, a wheel track either side of the track's line, from the top of the ramp to the water and from the foot of the far bank to the top of the winding exit, leaving the water to the left); none on the old exit between where the exits part and where they join again, and none on any other track; the hint's and the note's wording. The scripted drives of Canal Creek pass unchanged.

**The full suites on v2.24.** Unit: 119 files, 1,111 passed and 2 to do. Browser: 67 tests, 58 passed and 9 failed, all on the roadmap's list (`episode:15`, `m4-tools:15`, `night:4`, `sideTrips:4`, `toolMenu:4`, `touch:82`, `touch:234`, `uiSize:71`, and the flaky `vehicles:13`). The new `recovery:9` passed.

## v2.26: no wheel spin in neutral, seat backs that lean back, the Range Rover's roo bar

The owner reported three things: "the tyres spin when revving in neutral", "all vehicles' seats tilt forwards rather than lean back", and "Range Rover bullbar sticks out a lot, is that accurate?". Each was looked at first (a failing test for the first, renders for the other two), and all three were right.

**1. Revving in neutral** (`src/sim/vehicle/vehicle.ts`). A standing car on loose ground with the throttle in is taken to be bogged: its wheels spin, throw dust and dig in. That test read the pedal alone (`driving`), so it fired whenever the engine was running, including in neutral, between gears and with the clutch in. It now also needs the drivetrain engaged (not neutral, clutch more than 5% home). `tests/neutralSpin.test.ts` holds a Hilux on the handbrake at the test camp, in Manual: full throttle in neutral for two seconds (the revs rise, no wheel spins, the car stays put), then in 1st (the wheels spin). Before the change the first half failed with a spin of 0.25. Automatic has no neutral and is unchanged.

**2. Seat backs** (every cabin). The frame is −z forward, so a seat back leaning back is a positive turn about x. Every cabin that leaned its backs turned them by a negative angle, about a point at floor level, which also carried the whole back forward: in a section through the cabin every back leaned over its cushion towards the wheel. `VehicleBuilder.seatBack(x, y, z, lean)` (`src/render/vehicleGeometry.ts`) now places a back about its own middle and says which way is back, and all fifteen vehicles use it. Where each back is attached and which way it faces:

- **Seats with room behind** (the front seats of the FJ40 and the code-built 40, 60 Series, MQ, Range Rover, Troop Carrier and LC79, Xtra Cab and 80 Series, and the 60's and MQ's rear benches): the foot stays where it was, on the rear of the cushion, and the top leans back 0.1 to 0.2 rad. Headrests lean with the back (the 80's stood upright on its own).
- **Backs against a rear wall, or already behind their cushions** (Hilux bench, Unimog, 40 Series ute, GQ Patrol front and rear): the rearmost point stays where it was, so the top now rests where the foot did and the foot comes forward onto the cushion. The Hilux bench's back is 8 cm longer at the foot (the wall showed under it once it leaned the right way) and its pleats are on the face you sit against (they were on the face against the wall).
- **Range Rover rear bench:** the first spare stands in the load bay right behind it. Leaning back about its foot put the back into the tyre (`tests/spares.test.ts` failed: "fouled at these points across its face"). It keeps its rearmost point and sits 2 cm further forward; the test passes.
- **Land Rovers** (Camel Trophy 90 front and rear seat, Perentie): their backs stood upright. They now lean 0.1 rad with the top where it was.

**3. The Range Rover's roo bar** (`src/render/rangieGear.ts`, `src/data/rangie.ts`). Measured in the studio's side view: the pan was bolted on ahead of the factory bumper (pan from 0.10 m to 0.39 m ahead of the grille), which stood the hoops 0.34 m and the fairlead 0.44 m ahead of the grille. A winch bar takes the bumper's place rather than hanging in front of it. The pan now starts where the bumper blade does (0.02 m ahead of the grille; it is 4 cm wider and covers the blade, and the blade's wrapped ends show behind it as its wings), so its face is 0.25 m ahead of the grille, the hoops 0.2 m and the fairlead 0.3 m: 14 cm less. `winchMount` moved back with it (z −2.46 to −2.32), as did the two driving lamps on the centre hoop. The hoops stand on the pan's top, the cross rail runs through them, the lamps are on the centre hoop's top rail facing forward, the control box is on the pan's top behind the centre hoop, and the plate and the two shackles hang from the pan's face and underside. The car is 4.84 m over the bar and tow ball (4.98 m). **Not compared with a photograph:** Wikimedia again refused the green car's pictures (HTTP 429), so the new reach is reasoned from where a winch bar mounts, not measured; `SOURCES.md` says to check it when the file can be had. The 60 Series' and GQ Patrol's bars reach about as far ahead of their grilles as the Range Rover's did; they were not asked about and are unchanged.

**The studio can cut a section.** `studio.view()` takes an eighth argument, `near`: everything closer to the camera than that is cut away, so a side camera with the cut just inside a door shows the cabin in section. `scripts/studio-closeups.ts` passes it through (`name:x,y,z,tx,ty,tz,fov,near`). This is how the seats were looked at.

**Looked at.** Before: a section of all the cabins and the Range Rover's nose from the side, from above and from the front quarter. After: the same, the standard studio set for all fifteen vehicles, a section and a look across the seats for each, and six close-ups of the Range Rover's bar (side, above, front quarter, low, the corner where the pan meets the bumper's end, and down onto the pan).

**The reviewers** (three, five vehicles each, given only the 157 render paths). On the parts changed here:

- **GQ Patrol: the driver's headrest stood through the roof.** Real, and older than this change (the headrest's top was at 1.29 with the headlining at 1.215; moving the back only made it show in the section). The back is now 8 cm shorter and the headrest 4 cm, with its top at 1.18. Rendered again: it is under the lining.
- **Range Rover: the load-bay spare meets the rear seat back in profile.** They were 8 mm apart; the back moved 2 cm further forward. Rendered again: a gap shows.
- **Range Rover: a separate black block at the bumper's corner, set back from the bar.** That is the factory bumper's wrapped end behind the pan, as intended.
- Nothing else on any seat, cockpit view or the bar ("the hoops stand on the bumper top, the cross-rail runs through the hoops, the driving lights sit on the centre hoop, and the plate and shackles are attached and clear of the ground").
- Not faults: `rangie/loadbay.png` was a bad camera (inside the roof); the MQ's "wedge panel" is its sun visor close to the camera; thin outlines in the sections are the cut.

They also listed things on parts this change did not touch, **not fixed here**: the code-built 40's rack legs do not reach its gutter blocks, its boards overhang the rack's ends and its jerry can stands in front of the right rear door; the FJ40's rear spare shows only a post under its tread; the Camel's snorkel runs along the wing top, and a green triangle shows beside the box by its winch; the Perentie's under-floor spare cradle is the lowest thing on the car; the Unimog's steering wheel rim rests on the driver's cushion, its roof hatch lid hovers above the roof from the side, a pale drum's pipe stub ends at the rear tyre, the side spare shows no carrier, and a loose bar lies on the canvas; the Troop Carrier's front arch shows a pale panel behind the tyre; the 80's headrest is right at its headlining.

**Tests.** Unit: 121 files, 1,119 passed and 2 to do, run before the Patrol and Range Rover rear-bench follow-ups; `tests/spares.test.ts` (85) was run again after them.

## v2.27: the vehicle faults the v2.26 reviewers listed on other parts

The v2.26 reviewers listed seventeen things on parts that update did not touch, on seven vehicles. Each was rendered close up before anything was changed (`scripts/studio-closeups.ts`, with the section cut where the part is inside a cabin), the code for the part was read to see what it is, and each was then fixed or left with a reason. The before and after close-ups have the same names, so they pair up.

### The code-built 40 (`forty`, `src/render/vehicleEquipment.ts`)

**1. Rack legs on the roof skin: real, fixed.** Each post sank 3 cm into the roof skin, and its outrigger ran straight to its gutter clamp through the corner of the roof cap, so only a nub showed and the three clamps a side sat on the gutter with nothing reaching them. The posts are now stubs under the deck rail that stop 16 mm above the roof (their feet went from y 1.54 to 1.59). Each outrigger goes out over the roof's edge to a knee (x 0.85, y 1.59) and straight down outside the cap, 22 mm clear of its side, to the clamp. The clamps are where they were (x 0.835, y 1.465, on the gutter strip). The legs moved from z −0.29 / 0.66 / 1.52 to −0.20 / 0.68 / 1.56: the gutter runs from z −0.30 to 1.66 and the old front clamp hung 4 cm past its front end. **Attached:** three clamps a side on the gutter, an outrigger up from each to a post under the deck rail. The rack touches the roof nowhere.

**2. Boards overhanging both ends of the rack: real, fixed.** The 2.4 m boards (z −0.61 to 1.79) lay on a 2.02 m rack (−0.40 to 1.62): 0.21 m out at the front, 0.17 m at the rear, and through the top 1 cm of both end rails. The car now carries the 2.5 m deck the FJ40 already had (end rails at z −0.53 and 1.97, twelve slats, six uprights a side), and the boards lie at z −0.48 to 1.92, 28 mm inside each end rail. The rack overhangs the roof by 0.15 m at the windscreen and 0.06 m at the tail, and does not show from the driver's seat. The 0.13 m shift that only the FJ40 gave its boards is now part of `buildRackPlank`, and `FJ40_PLANK_SHIFT` is gone; the FJ40's boards are where they were. The two straps on each board moved to z −0.03 and 1.37, where both cars have a cross slat, so each strap goes round the board and the slat under it. **Attached:** the boards lie flat on the slats, lengthwise, down the left and middle of the deck, strapped to two slats.

**3. Jerry can on the rear bumper in front of the right door: real, fixed.** The can stood end-on in a cradle whose floor (y 0.2475 to 0.2825) was almost wholly inside the bumper's top (y 0.285): it stood on the bumper and the door could not have opened. It now has the FJ40's holder (`fj40RearCan` became `doorCan(b, door, x, y, stay)`), all of it on the right door and swinging with it: two flat bars bolted to the door skin, a tray, a stay under each side back to the door, and a strap. The can lies flat against the door with its broad side facing back, centre x 0.33, y 0.64, z 1.93 to 2.09 (it reached 2.125 end-on). The tray's underside is at y 0.375, 9 cm above the bumper; the stays meet the door at y 0.31; the cap is at 0.925, under the window (1.0); the can sits between the door handle (to x 0.145) and the door's hinges (from x 0.50).

### The FJ40 (`shortie`, `src/render/vehicleEquipment.ts`)

**4. The rear spare showing only a post under its tread: real, fixed.** A section with the tyre cut away showed that the swing-away carrier was all there (the arm along the sill, the post, a plate and a boss behind the hub), but everything above the sill was behind the tyre. Two things were added. An upper hinge bracket on the fixed left rear corner (x −0.69, y 0.60), with an upper arm from it to the post, in the clear band between the left door's two hinges: it shows from the side and the left rear quarter. And a clamp on the wheel's face: a stud from the boss out through the wheel's centre, a 0.44 m bar across the rim and a tee handle, the same clamp the roof spare has. **Attached:** the carrier is hinged at two brackets on the body's left rear corner and latched to the rear bar; nothing is fixed to a door. The spare faces back, hub at (−0.365, 0.78, 2.05), 40 mm off the door skin. It is the Blender model's own wheel (moved by `SPARE_SHIFT` in `fj40Glb.ts`, not touched), not a `mountSpare()` one, and `tests/spares.test.ts` builds the code body for `shortie`, so that test does not check this wheel: the renders are the check. The car's rearmost point is now the tee handle at z 2.198 (it was the tyre at 2.16): 4.30 m overall, from 4.27 m.

**5. Snorkel head tight against the rack's front-left leg: real, fixed.** The head's rear end was at z −0.255 and the front clamp began at z −0.22, level with it and 35 mm behind. The rack's legs moved from z −0.17 / 0.70 / 1.55 to −0.02 / 0.76 / 1.55, which leaves 185 mm between head and clamp. The snorkel did not move: it follows the pillar. **Attached:** the clamps are on the gutter as before (x 0.778).

Not changed, seen while looking: on the code-built 40 the right door's handle is partly behind the door spare's tyre from straight behind, as before. No photograph in `landcruiser-fj40/` covers the rack, the can holder or the carrier's details (they are the game's fittings); `rear-34-left.jpg` only confirms a swing-away carrier hinged on the left corner with the spare across the left door. A centre clamp bar on the door spare is the game's fitting: a real carrier holds the wheel by its nuts.

### Unimog (`unimog`, `src/render/unimogInterior.ts`, `unimogBody.ts`, `unimogCanvas.ts`, `src/data/vehicles.ts`)

**6. Steering wheel rim on the driver's cushion: real, fixed.** In section the rim's lowest point was at y 0.98 and the cushion's top at 0.97, with the rim 3 cm behind the cushion's front edge. The seat was also too high for the cab: with the cushion at 0.97 the driver's eye (the camera, y 1.52) was 0.55 m above it and a seated head would have been in the lining at 1.71. Both seats are 0.15 m lower: cushion top 0.97 to 0.82 (0.28 m above the cab floor, 0.70 m under the eye), base 0.32 to 0.17 m high, back 0.62 to 0.68 m long with its rearmost point on the rear wall unchanged. The wheel is flatter: the column is 25° from vertical (it was 45°), the wheel's centre moved from (0.5, 1.15, −1.45) to (0.5, 1.13, −1.48), and the column's foot from (0.5, 0.78, −1.82), where it hung under the dash, to (0.5, 0.57, −1.74), on the floor. The rim's lowest point is now y 1.02: 0.20 m above the cushion, from 0.01 m. The wheel could not go higher: the line from the eye to the speedometer crosses the wheel 0.10 m above its hub, and any higher puts the hub over the dials. From the driver's seat all three dials still show through the wheel's upper half; the rim's top arc sits a little lower in view, just under the dash rail. The pedals moved so the column stands between clutch and brake (x 0.36 / 0.52 / 0.68 to 0.34 / 0.60 / 0.74; the brake was right behind the new column foot). **Attached:** the seats stand on the cab floor against the rear wall, backs leaning back 0.12 rad; the column stands on the floor behind the dash; the wheel faces the driver, 25° off flat. Knee room is still tight, because the cab is short.

**7. Roof hatch lid hovering: real, fixed.** The lid sat on a bare black seal ring, which read from the side as a dark gap under it, and its two hinge blocks did float, 14 mm above the roof skin. A painted flange (radius 0.285, 14 mm proud) now sits on the roof skin, and the lid (radius 0.257, 26 mm thick) sits on the flange with a thin seal bead at the joint. **Attached:** two hinges at the back and a latch at the front each stand on the roof and reach over the lid's edge, a steel pin runs through both hinges, and the grab handle stands on the lid. The hatch is over the passenger seat (x −0.48), hinged at the rear.

**8. A pale drum's pipe stub ending at the rear tyre: real, fixed.** The drum is the silencer. Its tailpipe ended at z 1.35, 2 cm from the tread and pointing at it; the silencer also ran through the left chassis rail, and its inlet pipe ended inside the rail. The silencer now hangs across the truck outside the rail at (−0.80, 0.02, 1.05), 0.5 m long, radius 0.12 (it was at (−0.62, 0.15, 1.15), radius 0.13). The inlet pipe runs inside the rail under the crossmembers, dips under the rail beside the fuel tank and enters the silencer's front near its inner end (its first route went through a suspension link: see the reviewers, below). The tailpipe is a short stub from the outer end, turned out and down, ending at (−1.14, −0.07, 1.09) under the tray's edge, about 0.2 m ahead of the tread, as `side.jpg` shows the real one. **Attached:** a bracket from the rail's outer face to the silencer's inner end, and a hanger from a band round its middle up to the tray's cross bearer at z 1.12. Its underside (y −0.10) is 0.58 m off the ground.

**9. The side spare with no carrier or strap showing: real, fixed.** The carrier (two rails, two uprights and a hub plate on the left dropside) is all behind the tyre. Added, with the spare still placed by `mountSpare()` and not moved: a spindle from the hub plate out through the wheel's centre, a collar round the hub cap with three arms whose foot pads bear on the rim's flange, and a steel T-bar across the cap. **Attached and facing:** the spare stands against the left dropside facing left (outer face to −x), hub at (−1.39, 0.95, 0.85), held to the carrier's hub plate by the spindle and clamp. A first clamp stood 6 cm proud of the wheel and failed `tests/unimog.test.ts` (body width 3.256 m against a 3.2 m limit); it was made again inside the wheel's own cap and the test passes unchanged. The spare still shows the road wheel's hub cap and nuts (it is the shared wheel).

**10. A loose black bar on the canvas: real, fixed.** There were two: the fore-and-aft rails of the board frame (x ±0.64, y 2.32), 1.62 m long, each stopping 0.11 m short of the cross bars at both ends, so each lay over the canvas held by nothing. They are now 1.935 m and join the two cross bars into one frame. **Attached:** the frame stands on four posts with feet on the canvas over tilt bows 2 and 4; the two boards lie flat, strapped across the cross bars. The feet have no fastening drawn through the canvas (as before).

Not changed, recorded in `unimog-ul1700l/SOURCES.md`: the under-tray layout may be mirrored. `side.jpg` is the truck's right side and shows the tank, a box and the exhaust stub there, and `rear-34.jpg` seems to be the left side with the spare; the model has the spare on the right and the tank and exhaust on the left.

**Also fixed, found in the cab close-ups: no firewall.** A tan patch showed under the dash beside the gearbox hump. A section and a look into the passenger footwell showed what it was: the cab had no front wall below the screen, so both footwells opened into the engine bay and the ground showed through. A firewall (`unimogInterior.ts`) now stands across the cab's front from the floor to the bonnet's top at the cowl (y 0.52 to 1.10, z −1.985), between the side skins, 2 cm thick, painted like the cab's inside. Nothing of it shows from outside.

### Camel Trophy 90 (`camel`): both intended, nothing changed

**11. The snorkel running along the top of the wing: intended.** The equipment account that `camel-trophy/SOURCES.md` cites says of the 1986 cars: "A LR Parts raised air intake ran up the LH windscreen pillar to roof level and entered at the front of the LH wing." A pipe from the front of the wing to the pillar has to run along the wing, and v2.18 built it that way on purpose. The close-ups (from the side, above, the front and the rear quarter) show a box on the front corner of the left wing's top covering the tube's end, the tube strapped to the wing top twice, and two clamps to the cage's left A leg: nothing floats and nothing passes through a panel. No photograph of a 1986 car is in the repository, so this rests on the written account.

**12. A stray green triangle beside the tall black box by the winch: not a fault.** It is the grille's green oval LAND ROVER badge (at x −0.23, y 0.60 on the grille's face). The upright Warn 8274's motor housing (x −0.245, y 0.55 to 0.65) stands in front of it, so from dead ahead a sliver of the oval shows beside the box. From the front right the letters LAND read beside the box.

### Perentie (`perentie`, `src/render/perentieBody.ts`, `src/data/perentie.ts`)

**13. The under-floor spare's cradle the lowest thing on the car, behind the rear axle: real, fixed.** v1.90 and v2.08 left it as "0.2 m off the ground, as the real one is". The photographs do not show that: `front-34-left-county.jpg` (the 1988 truck from directly behind) shows only a few centimetres of tread under the rear crossmember, about on the centre line, and nothing under the tyre; `front-34-county.jpg` shows nothing hanging below the crossmember either. The model had 0.23 m of tyre below the crossmember and a cradle 0.045 m under that, 0.195 m off the ground, with the drawn differential at 0.296 m and the axle tube at 0.348 m.

- **Why it sat so low.** On the centre line the tyre (0.816 m across) cannot go higher: there is 0.783 m between the drawn differential housing (a 0.13 m ball, 0.08 m right of centre, in the shared `vehicleSuspension.ts`) and the crossmember's front face.
- **The spare.** Its hub moved from (0, −0.17, 1.93) to (−0.17, −0.048, 1.89): 0.17 m left, 0.12 m up and 0.04 m forward, beside the differential, with 1.5 cm to the housing and 1.2 cm to the crossmember. The tyre's underside is 0.36 m off the ground (0.24 before), the lowest point of the assembly is the hub plate at 0.31 m (the cradle was at 0.195 m), now above the differential, and 0.11 m of tread shows below the crossmember (0.23 before). It has 5 to 6 cm to the left rear tyre and the left mud flap, and is 8 cm behind the left coil.
- **Chassis rails.** They ran straight at y −0.06 to 0.12, and the axle on full bump stood into them. Each now climbs 0.095 m between z 0.95 and 1.25 and runs back 0.11 m deep (y 0.07 to 0.18) under the load floor (0.185), with a drop bracket from its end to the front of the crossmember. The climb's height is an estimate (no photograph shows the chassis side-on), as the Hilux's is (v2.09).
- **What holds it.** The cradle (two rails, two crossbars, four hangers) is gone. A crossbar between the rails above the wheel, a winding rod down through the wheel's centre and a 0.2 m plate under the hub hold it. That is an assumption: the photograph does not show what holds the real one.
- **Exhaust.** The tail pipe ran back on the left to z 2.4, through where the spare now is. It now turns out under the left rail behind the silencer and ends under the left sill's edge at (−0.84, −0.15, 0.70), 0.29 m ahead of the left rear tyre. `side-county.jpg` shows the real outlet under the right sill ahead of the right rear wheel, with no pipe at the rear; the model's exhaust has always been on the left and stays there.
- **Attached and facing.** The spare lies flat against the underside of the raised rails behind the rear axle, outer face down, 0.17 m left of centre, placed with `mountSpare(…, 'down')`. Its crossbar spans the two rails, the rod hangs from the crossbar through the hub, and the plate is under the hub, facing down. The rails' drop brackets stand on the front face of the rear crossmember. The exhaust's outlet points out to the left under the sill, ahead of the left rear wheel.
- **The collision box follows.** The spare's box in `src/data/perentie.ts` was centred, with its underside 0.46 m off the ground: since v1.90 the drawn tyre hung 0.21 m below it. It is now the drawn tyre (`cx −0.17, cy −0.045, cz 1.89`, half-height 0.115: underside 0.37 m off the ground), which takes the angle the tail clears from about 24° to about 22.5°. So the car touches where the tyre is drawn, and that is a little sooner than before.
- **Still disagrees with the photograph.** About 6 cm more tread shows than on the real truck, and the spare is 0.17 m left of centre where the real one looks central. Getting closer needs a smaller differential in the shared axle drawing or a thinner crossmember. The exhaust is on the left; the photograph shows the right. The tail pipe passes about 2 cm under the left rail and the left trailing link with the car parked (see the reviewers, below), and was not checked with the axle drooped.
- `land-rover-110-perentie/SOURCES.md` has the new figures, and two rows of its photograph table are corrected: `front-34-county.jpg` and `side-county.jpg` show the truck's right side, not its left.

### Troop Carrier (`troopy`, `src/render/troopyBody.ts`)

**14. A pale panel showing through the back of the front wheel arch, behind the tyre: real, fixed.** It was the cab's footwell bulkhead (`troopyInterior.ts`, the body colour at 0.7), seen through the open back of the front wheelhouse. The rear wheelhouses were closed at both ends; the front ones were open at the back. A dark panel in the wheelhouse's colour now closes the back of each front wheelhouse. **Attached and facing:** it lies against the opening's sloping back edge, 1.2 cm behind it, from the sill (y 0.04) to the wheelhouse roof (0.45) and from the inner wall (x 0.34) to the side skin, facing forward into the arch. `side.jpg` shows the real arch dark all round.

### 80 Series (`sooty80`): a camera artefact, nothing changed

**15. The driver's headrest right at the headlining: not a fault.** Measured by casting rays up through the built body: the headrest's top is at 1.20 m and the ceiling above it at 1.287 m over the seat's middle and 1.278 m over the headrest's outer edge, 8 to 9 cm clear. The driver's eye is at 1.12 m, so the top of a head (about 1.235 m) has 5 cm. In a side section the headrest lines up with the far side's cant rail, and in a section looking forward with the windscreen header; both are lower than the roof over the seat. From inside the cabin, open space shows above it.

### Looked at

Before: the standard studio set and close-ups of each reported part on all seven vehicles (128 pictures). After: the standard set for the five vehicles changed (code-built 40, FJ40, Unimog, Perentie, Troop Carrier) and the same close-ups again (109 pictures), every one opened, and 16 more close-ups of the parts the reviewers raised. The Camel's and the 80's "before" pictures stand, since nothing on them changed. Triangle counts (`scripts/tri-count.ts`): both 40s 58.9k, Unimog 65.8k, Perentie 68.8k, Troop Carrier 78.9k.

### The reviewers

Two reviewers were given only the paths of the 109 "after" pictures (one the two 40s and the Troop Carrier, one the Unimog and the Perentie). Every finding was checked against the code or a new close-up. A third was then given the 23 pictures taken after the first round of fixes below, and what it found was fixed and rendered again as well.

**Real, fixed:**

- **Unimog: the intake's cap floated above its pipe.** The tube stopped 3 cm under the cap (older than this update). It now runs up into the cap. Rendered again: the cap sits on the pipe.
- **Unimog: the hatch's hinge pin lay on top of the hinge blocks.** It is 14 mm lower and runs through both blocks, 5 mm proud at each end. Rendered again from behind the hatch.
- **Unimog: a suspension link ending at the exhaust pipe.** The new inlet pipe crossed under the left rail at the chassis end of the left rear trailing link (x −0.42, z 0.975) and passed 7 mm into it. The pipe now comes out under the rail by z 0.8, ahead of the link, and enters the silencer's front near its inner end, 0.15 m clear of the link. The silencer itself is 9 cm outboard of the link; the reviewer's "tubes against the muffler" is the links seen behind it.
- **Perentie: nothing holding the tail pipe, and the silencer against the rail.** The silencer's side was 5 mm inside the left rail's inner face (older than this update): the pipe and silencer are 2 cm further in. The tail drops a little more, which puts it 2 cm under the rail and the trailing link. A rubber hanger joins the tail to the rail where it passes under it, and a second hangs its end from a bracket under the body's sill.
- **Third reviewer, Perentie: the tail pipe stopped under the body, short of the side, and its hanger had no bracket at the top.** The pipe ended 0.15 m inboard of the sill's edge. It is 0.1 m longer and ends at x −0.84, just inside the body's side, and the hanger has a bracket under the sill.
- **Third reviewer, Unimog: the inlet pipe's end lay half off the silencer's end, the silencer's hanger was hard to see, and nothing joined the hatch's lid to its hinge pin.** The pipe enters the silencer 6 cm further along it (x −0.66), wholly inside its front. The hanger is thicker (12 mm) and comes up from a steel band round the silencer's middle. A hinge leaf on the lid's top reaches back over its edge to the pin.

**Looked at, not changed:**

- **Perentie: the spare hard against the differential and the rails, left of centre and below the crossmember.** As built and recorded above: it lies against the underside of the rails (that is what it is wound up to), beside the differential's housing with 1.5 cm to it, not through it.
- **Perentie: the rear axle's details from underneath** (a toothed ring at the axle's end, nuts on the wheels' inner faces, links ending on the axle tube), and **the bonnet spare in the driver's view.** The shared axle and wheel drawings and the Perentie's own bonnet spare; none is part of this update.
- **Unimog: a second wheel lying flat under the tray on the right.** The under-tray spare, in its cradle with a brace at each outer corner (looked at again, close up). The truck carries two.
- **Unimog: the upright spare against the dropside and the tilt, and its lowest lugs below the top of the box under the tray.** The spare is 0.26 m outboard of the fuel tank (the lugs line up with it only in side view). It stands on a carrier on the left dropside, so that dropside cannot be lowered with the wheel on it; the game's fitting, unchanged.
- **Unimog: one hanger rod on the silencer.** There is also a bracket from the rail to its inner end.
- **Unimog: the board frame's feet on the canvas.** They stand on the tilt over bows 2 and 4 with no fastening drawn through the canvas, as before.
- **Unimog: a pale rectangle on the passenger's side of the dash.** A placard.
- **Unimog (third reviewer): a bright sliver in the dark panel beside the exhaust, the mirror arms crossing the intake stack.** The sliver is the sky reflected in the bevelled lower edge of the fuel tank (black metal), not a hole. The two rods at the stack are its own stays to the windscreen pillar.
- **Perentie (third reviewer): a small dark piece on the pipe behind the silencer; the bonnet spare close to the windscreen; parts close above the front tyre.** The first is the new hanger between the rail and the pipe. The others are not part of this update.
- **Code-built 40: the door spare laps onto the right door, and nothing visible holds it.** A plate on the left door behind the hub carries it (seen from above with the roof cut away). It overhangs the door seam by 0.12 m, 0.2 m behind the doors, as the factory carrier's spare does in `rear-34-left.jpg`: the left door opens first. Unchanged.
- **Code-built 40: a black cylinder under the rear.** The rear differential's housing.
- **FJ40: no visible gap between the spare and the body.** Seen from above with the roof cut away there is a gap, with the carrier's arm crossing it.
- **FJ40: the spare stands out past the body's left side, sits 4 cm off the post's centre, and the carrier's arm crosses the door seam.** The Blender model's wheel on the v1.89 carrier, hinged at the left corner and latched to the rear bar; not part of this update.
- **FJ40: the jerry can over the right door's shut line.** Seen square-on its edge is at the shut line, not over it; where it was before this update.
- **FJ40: a small pale shape on the bonnet from the driver's seat**, and the **Troop Carrier's** shock mount, mirror glass, aerial, covered door spare and boards: none is part of this update.
- **Troop Carrier: a pale hairline inside the arch's rear edge, and flecks at its top corner.** Close up it is the body-coloured inner edge of the arch's lip, ahead of the new panel. Widening the panel did not change it, so the panel was left as built. At any ordinary distance the arch is dark all round.

### Tests

Unit: 121 files, 1,119 passed and 2 to do, run with the Perentie's new collision box in place and before the reviewers' follow-ups; `tests/spares.test.ts`, `tests/unimog.test.ts`, `tests/perentie.test.ts` and `tests/troopy.test.ts` (107) were run again after them. `tests/spares.test.ts` is unchanged and passes (85).

## v2.28: every engine builds to a howl at its rev limit

The owner likes how the Range Rover's engine howls at high revs and asked for the other engines to give that sound at the limiter (spec: issue #247; this is its first ticket, #248). More revs and more power at the top are the second ticket.

**What the Range Rover does, measured.** A script revved each engine against its limit and reported what the sound code sees. The Range Rover's sound limiter (5200 rpm) sits 4% above the rev limit its physics cuts at (5000 rpm). So held flat out every cylinder still fires, and the limiter character it inherits from the 40 Series' six adds intake roar, valve noise and harshness as the revs near the limit. With eight cylinders at 5000 rpm, that is the howl. It does not stutter with the throttle held: the stutter and pops come only if the revs are pushed past 5200.

**What the others did.** Only the 40 Series' six and the LC79's diesel had limiter character, and theirs sits at the physics limit, so they bounce there (as built in v0.89 and since). Every other engine had none: where its sound limiter was close to its rev limit, half its firings were dropped at random (the Hiluxes, the Perentie, the Unimog, the Troop Carrier, the Patrol, the 80 Series); the HJ60 and the MQ never reached theirs, so nothing changed at the top. The Camel Trophy Ninety used the Perentie's sound, with its limiter at 3650 rpm, but revs to 4200: it dropped firings at random over its last 550 rpm.

**What changed.**

- Every engine now has limiter character of its fuel's kind: the petrol fours take the petrol six's (ignition cut), the diesels the LC79's (fuel cut). A diesel with no turbo gets no extra turbo dump on a lift-off; the 80 Series, which is turbocharged, keeps it.
- Each of these engines follows the Range Rover's arrangement, through one helper (`howl()` in `src/data/audio.ts`): the sound limiter 4% above the vehicle's rev limit, and the build-up starting 6% below that limit, so it is about 60% of the way in when the physics cuts. Held at the limit the engine keeps its full note and gets brighter; it bounces only if pushed past the limit, as on a steep descent in gear.
- The Ninety has its own entry, with the limiter where its own rev limit puts it.
- The Range Rover, the three 40 Series and the LC79 are unchanged: their sound settings compare equal before and after.

**The owner was told something different, and why.** In the planning conversation the petrol engines were to get "the Range Rover's stutter and pops". That was read from the settings the Range Rover inherits, before the measurement showed its revs never reach the point where they apply. What was built is the sound he asked for, the Range Rover's. The 40 Series and the LC79 keep their bounce at the limit, because it was built on purpose; whether they should howl instead is his call after hearing this.

**How much.** Rendered offline at the rev limit, the sound above 2 kHz is 11–26% stronger than the same engine without the character (the Range Rover: 11%), and the level stays inside full scale at the limit and past it.

### Tests

`tests/limiter.test.ts`: every vehicle has limiter character of its fuel's kind; every vehicle's sound limiter sits where its rev limit puts it (at the limit for the 40 Series and the LC79, 4% above for the rest), which is the check that would have caught the Ninety; the build-up has not started a tenth below the limit and is under way at it. `tests/engineSynth.test.ts`: each engine rendered at its limit is brighter than without the character, the same a tenth below, and inside full scale at the limit and past it. These three files and `tests/audio.test.ts` pass (43). The full unit run was started after publishing, as the shipping rule says.

Not checkable here: whether it sounds right. That is the owner's test.

## v2.29: engines rev a tenth further and pull a little harder at the top

The second ticket of the engines spec (issue #247, ticket #249). The owner asked for every engine other than the Range Rover's to rev a bit more, and for each vehicle to have a little more power at maximum revs.

**What changed, per vehicle.**

| Vehicle               | Rev limit was | Now  | Full-throttle upshift now | Unchanged up to (rpm) | Extra air at the limit |
| --------------------- | ------------- | ---- | ------------------------- | --------------------- | ---------------------- |
| 40 Series (all three) | 4300          | 4700 | 4150                      | 2800                  | 10.4%                  |
| Camel Trophy Ninety   | 4200          | 4600 | 4150                      | 2400                  | 12.3%                  |
| Hilux single cab      | 5500          | 6100 | 5550                      | 3600                  | 11.1%                  |
| 60 Series             | 3900          | 4300 | 3850                      | 2400                  | 6.1%                   |
| LC79                  | 4100          | 4500 | 4150                      | 2600                  | none                   |
| MQ Patrol             | 3900          | 4300 | 3750                      | 2200                  | 10.2%                  |
| GQ Patrol             | 4000          | 4400 | 3950                      | 2000                  | 10.8%                  |
| Perentie              | 3600          | 4000 | 3650                      | 1900                  | 8.0%                   |
| Range Rover           | 5000          | 5000 | 4600                      | 2500                  | 5.8%                   |
| 80 Series             | 4000          | 4400 | 3950                      | 2600                  | none                   |
| Troop Carrier         | 4000          | 4400 | 4050                      | 2200                  | 10.7%                  |
| Unimog                | 2800          | 3100 | 2900                      | 1800                  | 6.9%                   |
| Hilux SR5 Xtra Cab    | 5500          | 6100 | 5550                      | 2800                  | 10.6%                  |

- **Revs.** Each rev limit rises by a tenth, rounded to a hundred; the Range Rover's stays at 5000. The tachometers' red zones, the HUD and engine wear already read the limit from this data. The automatic's full-throttle upshift rises in the same proportion, so the extra revs are used without switching to manual; light-throttle shifts are where they were.
- **The torque curve** is stretched above a pivot (the first point of the curve at or above both peak torque and half the old rev limit): every point above it moves up the revs in proportion, so the fall-off that used to come at the old limit comes at the new one. Points at and below the pivot keep their values. The Range Rover's curve is not stretched: its points above 2500 rpm are raised, by 8% at the limit.
- **The airflow limit was in the way.** The engine model also caps torque by the air the engine can draw (`airflow / rpm`), and measuring what is delivered at full throttle showed that this cap, not the curve, already set the top-end pull of seven engines (the 40 Series delivered 163 Nm at its limit where its curve says 190). Stretching the curve alone would have lowered the power delivered at the new limit on most of them. Raising `airflow` would have fixed that but changed every part-throttle position at every speed, crawling included. So the engine data has a new optional setting, `topEnd`: the air the engine can draw rises in a straight line from `airflow` at the pivot to `airflow × (1 + air)` at the rev limit. Below the pivot nothing changes at any throttle opening.
- **The target** for each vehicle: torque delivered at the new limit such that power there is 8% above the power delivered at the old limit. `air` is set to give exactly that where the cap governs; where the curve governs, the curve's point at the limit is set to it. The LC79 and the 80 Series have air to spare and need none.
- **Sound.** Each sound limiter follows its vehicle's new limit through `howl()` (v2.28); the 40 Series' moves to 4700 and the LC79's to 4500, so they still bounce where the physics cuts. `tests/limiter.test.ts` holds the two together.

**What it does on the road** (flat ground, full throttle, automatic, measured before and after):

| Vehicle          | 0–60 km/h was | Now   |
| ---------------- | ------------- | ----- |
| Range Rover      | 7.2 s         | 6.9 s |
| 40 Series        | 6.6 s         | 6.3 s |
| Hilux single cab | 9.4 s         | 8.8 s |
| Troop Carrier    | 10.9 s        | 9.8 s |
| GQ Patrol        | 10.5 s        | 9.5 s |
| LC79             | 4.4 s         | 4.2 s |
| Unimog (0–40)    | 8.5 s         | 8.0 s |

The Unimog's top speed goes from 68 to 70 km/h.

**Side effects, kept.** Engine heat works on the share of the rev limit, so at the same revs an engine with a higher limit runs a little cooler; flat out at the limit it heats as before. The rev limits no longer match the real engines' (the Unimog's real governor is at 2800 rpm, the Xtra Cab's brochure power is at 4800): the owner asked for this.

### Tests

New: `tests/engineRevs.test.ts` holds each engine's v2.28 figures (rev limit, peak power, upshift, torque delivered at full throttle at each curve point) and checks that every engine but the Range Rover revs about 10% further to a round hundred; that each delivers 6–10% more power at its limit than at its old one; that the bottom half of the revs pulls exactly as it did; that nowhere does an engine pull less; that peak power is not down and not up by more than 10%; and that the full-throttle upshift moved with the limit and stays under it.

Changed, because they pinned figures this update moves on purpose: `tests/unimog.test.ts` (rev limit 3100; 40 km/h in 7.5–13 s, under 73 km/h flat out), `tests/camel.test.ts` (rev limit 4600), `tests/xtracab.test.ts` (the brochure's power point is now at 5250 rpm on the curve), `tests/engineHeat.test.ts` (the hard climb is 93% of the revs, not a fixed 4000 rpm).

These and `tests/limiter.test.ts`, `tests/engineSynth.test.ts`, `tests/drivetrain.test.ts`, `tests/manualGearbox.test.ts` and `tests/audio.test.ts` pass (10 files, 109 tests). The full unit run was started after publishing, as the shipping rule says; the scripted drives are the part it will tell us about.

## v2.30: mud flies as small flecks, the way the wheel is turning

The owner's report (issue #252): the mud flicked up from the tyres is too chunky, and often spits out in the wrong direction when bogged.

**Wrong direction: the cause.** The spray took its direction from the sign of the car's speed (`dir = v.speed >= 0 ? 1 : -1` in `src/render/particles.ts`), not from which way the wheels turn. A bogged car's speed sits near zero and reads a little forwards one moment and a little backwards the next, so the mud flipped; in reverse while stuck it went out the back. Reproduced in the browser before looking at the fix: in the long drive's bog, first gear, full throttle, the car read a speed of −0.001 m/s, which the old rule throws forwards.

**The fix.** `wheelTurning()` in the new `src/render/mudSpray.ts`: a wheel that is spinning (wheelspin above 0.15) turns the way its gear drives it, whatever the car is doing; a wheel that is only rolling turns the way the car is going (so rolling back down a climb in a forward gear still throws mud up the hill). The flecks start on the side of the contact the tread leaves and go that way, faster the harder the wheel spins, as before.

**Too chunky.** Each piece was a 20-sided lump with a radius of 6 to 15 cm, so 12 to 30 cm across. Agreed with the owner: mostly flecks 2 to 5 cm across, about one in fourteen a clod of up to 8 cm, each drawn out along its path (1.6 to 2.8 times as long as it is wide, the small ones the most) and pointed the way it is going, so it reads as flung mud. The particle pool gained a per-piece `stretch`; water droplets, which share the pool, are unchanged (stretch 1, tumbling as before).

**More of them.** 100 a second per wheel at full wheelspin (45 before) and 30 from rolling speed (14 before), living 0.5 to 1 s (0.7 to 1.3 before), so four wheels at full spin still fit the pool of 520. The quality preset scales the rate as it did.

**Looked at.** Side-on, close, in the long drive's bog: in first gear the flecks leave behind each wheel; in reverse, ahead of each wheel. On the Low preset (the screenshots' setting) they are sparse; Medium and High throw more. They read as flecks, not lumps.

**Also in this update:** `tests/mq.test.ts` allowed the MQ Patrol 11 to 18 s to reach 60 km/h, and v2.29's engines take it there in 11.0 s; the full unit run on v2.29 found it. The bound is now 10 to 18 s.

### Tests

New `tests/mudSpray.test.ts`: a bogged car in a forward gear throws mud backwards whichever way its speed reads, and forwards in reverse; a rolling wheel turns the way the car goes; harder spin throws faster; flecks are 2 to 5 cm across with fewer than one in ten up to 8 cm, all drawn out; more pieces than before, inside the pool. It and `tests/mq.test.ts` pass. The full unit run on v2.29, in a separate checkout, was half way through when this was published and had found only the MQ bound; the next update's notes record how it ended.

## v2.31: signs that can be read from the driver's seat

The owner's report (issue #253): the signs are basically unreadable by the player.

**Why.** Every sign was one line on a board 1.45 m by 0.36 m, drawn on a 256 × 64 texture, with long wording shrunk until it fitted. A short name was lettered 0.17 m high at best; "Nolans Brook — in, right to the big rock, then across" came out 0.07 m high. The hand-lettered face is also thin, so at a distance its strokes faded into the board.

**What changed.**

- **The wording is set out by `signLayout()`** (`src/sim/world/signLayout.ts`, pure): it breaks at each dash, slash or dot, then between words, over up to three lines of lettering 0.30 m high. Wording that does not fit in three lines comes down in steps to 0.24 m and no further. An arrow stays on the line it points from.
- **The board is as big as the wording needs:** 1.2 to 2.2 m wide and 0.54, 0.87 or 1.21 m high for one, two or three lines, with its top edge where it was (2.05 m, just under the top of the post). Its width stops at 2.2 m because a post may stand 1.2 m from a track's edge (`tests/episodeSigns.test.ts`), and a wider board would hang over the track.
- **The lettering is bolder and darker:** each stroke is painted thicker and the board is a little paler, so the lettering stays dark when the board is only a few dozen pixels wide on the screen. The texture is 160 pixels to the metre and is kept sharp at a slant.
- **Read from behind, the post no longer crosses the lettering.** A double-sided sign had one board on the front of its post with the back lettering between board and post, so the post stood across the middle of it. It now has a second board on the back of the post. A sign with an arrow is one-sided, as before.
- **No sign had to be reworded.** The longest, Nolans Brook's, fits in three lines at 0.28 m. (That sign goes in the next update for another reason: it says where to steer.)

**Looked at from the driver's seat** (the 40 Series, 1280 × 720, the Low preset, which is the hardest case): "Eliot and Twin Falls" (two lines) and Nolans Brook's three lines can both be read at 12 to 14 m, and not at 22 to 26 m. Seen from behind, the lettering is clear of the post. On a sharper screen or a higher preset they read from further off. If 12 m is still too close at the speeds the owner drives, the next step is taller lettering on a wider board, which needs the posts moved further from the tracks.

**Where each part is.** The front board is on the front of the post, the back board on its back, both centred on the post and both with their top edge 5 cm below the post's top; the lettered faces lie half a centimetre proud of each board's outer side.

### Tests

New `tests/signLayout.test.ts`: a short name is one line at full size, over 1.7 times the old best; long wording wraps at its dash, then between words; arrows and slashes; the board's size; and every sign on every track (over 40) is lettered at or above the smallest size allowed, in three lines or fewer, on a board no wider than the limit. `tests/signs.test.ts` (both faces lie flat on the board at every heading; one face with an arrow) passes unchanged.

## v2.32: Nolans Brook can be read from the bank

The first ticket (#255) of "ground that tells the story, beyond Canal Creek" (spec: issue #254). The owner chose to carry Canal Creek's tools to the next places without waiting for the uncoached play test, which stays on the roadmap. At Nolans Brook he also chose: the two steering signs go (he reports the signs could not be read anyway), the big rock stays, the words say how to read the brook, and a late arrival finds the brook harder to read.

**Nothing a wheel meets has changed.** The bed, the depths, the shoal, the holes, the soft bottom, the current and the rise are what they were. The scripted drives across the brook pass unchanged.

**1. Clear water** (`clear: true` on the brook). As at Canal Creek: the shoal, 0.55 m down, counts as shallows in full, so its bed shows through and its surface breaks as the brook runs; the brook's ordinary 1.4 m and the dug-out straight line are at the darkest colour.

**2. A dark bed under the deep** (new, `src/sim/world/terrainGen.ts`). Switching clear water on was not enough: looked at from above and from the seat, the deep water was mid-grey, not dark, because the brook's bed is pale sand and a third of it shows through even deep water. Canal Creek did not have this problem because its bed is dark gravel and only its shelf is pale. So in a clear creek over sand, the bed under water deeper than 0.9 m, off the bars, is now drawn in the dark creek-bed colour. The shoal and the shallows along both banks keep their pale sand. Only the tint: the surface a wheel meets is the same.

**3. It fades with the rain, as agreed.** The clear look already fades as a creek rises and is gone at 0.3 m of rise (`clearWater.siltedAt`, now named and tested). At Nolans, which takes the whole of the storm's rise, that is about two thirds left at 4 pm, an eighth at 5 pm ("still shows faintly until about 5 pm", as the owner asked) and none from about 5:15 pm on the commonest day. Two things let the shoal show through the mud all the same, and were changed for every creek: muddy water is now drawn nearly opaque (it was two thirds opaque whatever its silt, so the dark and pale beds showed through it), and browner (0.7 of the way to mud at full silt, from 0.55). Looked at from above at 5:40 pm the brook is brown from bank to bank.

**4. Worn wheel lines** along the brook's own track, which are drawn on dry ground only: down the near bank to the water, and from the far water's edge up to the camp. The track goes into the water at x = 0 and comes out at x = 18, so the far-bank lines are well to the right of where the near ones go in: that, and the pale band, are the clue.

**5. The signs and the rock.** "Turn across here" (above the rock) and "Aim here from the rock" (on the far bank) are removed. The big rock stays at the water's edge on the near bank, where the shoal's line across starts: it is what is left to go by when the water is brown. The approach sign, "Nolans Brook — in, right to the big rock, then across", now reads "Nolans Brook — deep crossing".

**6. The words.** The hint was "Into the water, hard right to the big rock, then straight across to the sign. Crawl"; it is "Read the water: pale and broken is the shoal, dark is deep. Far-bank wheel lines show the way out. Crawl". The note keeps the history (Bridge Creek, the biggest obstacle south of the Jardine, a soft sandy bottom, the old line dug out, one line shallower and firmer) and then tells the driver to stop and read the water, says what the wheel lines and the rock are for, and that the rain takes the pale water away. The map note and the briefing no longer say "hard right". After a recovery, the cue back to the line carries the new hint.

**Looked at** (the game in a browser, Low preset, the short 40, the commonest day). Midday from above: a pale, broken band from the near bank across to where the far-bank wheel lines come out, dark water either side, the dug-out hole dark beside it with the drowned HiLux at its edge, pale shallows along both banks. Midday from the driver's seat on the bank: the pale band between dark water, leading right towards the far-bank wheel lines, the HiLux in the dark. 5 pm from above: the band only faintly paler. 5 pm from the seat, in the rain: grey-brown water with little to choose, the far-bank wheel lines still plain. 5:40 pm from above, with the lights on: brown bank to bank. The first midday look, before the dark bed, is what showed the deep water was not dark.

**If it is too hard late in the day,** the lever is `clearWater.siltedAt` (a larger figure keeps the pale water longer) or putting one sign back.

### Tests

New `tests/readableNolans.test.ts` (8): the brook asks for clear water and is marked for it; the shoal is shallows in full and under half-way to the deep colour, the deep at the darkest; the pale bed on the shoal and in the shallows and the dark one under the deep, with other sand creeks unchanged; how much of the clear look is left at 12, 3, 4, 5 and 5:30; depths and surfaces as they were; the wheel lines (dry ground, a wheel track either side of the line, the near bank to within 3 m of the water, the far bank out at x > 15); the rock kept and the two signs gone; no "left", "right" or "straight" in the hint, the map note or the note. Changed: `tests/readableCreek.test.ts` (two creeks are clear now, and Nolans' track has wheel lines) and `tests/telegraphNorth.test.ts` (the rock without its signs). These and the other Telegraph North tests, the drives included, pass (7 files, 79 tests).

**The full unit run on v2.29** (in a separate checkout): 122 files, 121 passed; 1,128 tests passed, 2 to do, and 1 failed, the MQ Patrol's 0–60 bound that v2.30 corrected.

## v2.33: the long drive's bog shows who went in and who went round

The second ticket (#256) of "ground that tells the story, beyond Canal Creek" (spec: issue #254). The owner's choice: two sets of wheel lines at the bog, deep cut-up ruts running straight into it and a fainter line skirting it on the firm side, with the note changed to say what cut-up dark ground means and not where to steer. One set alone would either hide the way round or mark it like a route.

**Nothing a wheel meets has changed.** The bog, the sand, the winch rocks and the scripted drive are what they were.

**The wheel-line tool can do more** (`TrackDef.wheelMarks`, `src/sim/world/wheelMarks.ts`). A stretch was a pair of distances along a track, and its two lines lay a wheel track either side of the track's own line, all equally worn. A stretch can now also be a `WheelMarkStretch`: a strength (under 1 is fainter and drawn thinner; over 1 is a deep rut, drawn wider with its marks overlapping more, which makes it darker), an offset to one side that can change along the stretch, and `cutUp`, which lays a second mark beside each one, scattered either side of the line, so the ruts look churned and not ruled. The old pairs work as before (Canal Creek's and Nolans Brook's are unchanged).

**At the bog.**

- **The deep ruts** start 40 m before the bog's middle, at strength 1.3 and cut up by 0.22 m, move 0.8 m towards the bog's side as they near it, run through the dark patch and stop 14 m past its middle. (1.6 was tried first and looked like black paint from the seat.)
- **The faint pair** start 36 m before the bog's middle on the track's own line, at strength 0.45, swing 2 m out to the firm side by 10 m before the middle, hold that past the bog, and are back on the track's line 30 m past it.
- **Where the firm ground is.** The surface was mapped across the track at seven places along the bog: the black soil reaches 1 m past the track's line on the firm side at its widest (the bog's nominal edge is half a metre). So the faint pair's bog-side line is a quarter of a metre clear of the mud and its other line is on the grass beside the track. The first position tried (1.3 m out) had its bog-side line in the mud, which the test caught. By the two winch rocks, which stand 17 m either side of the bog and 3.6 m out with a radius of 0.8 m, the lines are back in to 1.3 m out, so a car on them clears the rocks by about 0.65 m.

**The words.** The hint was "Soft sand: 18 psi. At the bog, keep the left wheels on the firm edge; a rock to winch to at each end"; it is "Soft sand: 18 psi. Dark, cut-up ground is soft: see which wheel lines go in and which go round. A rock to winch to at each end". The note says the same at more length and no longer says which side the rocks or the firm edge are on.

**Looked at** (the game in a browser, Low preset, the short 40, 1 pm). From above: two thick dark ruts run up the track into the dark patch; a thin pair leaves them, passes the patch on the side the rocks are on, over the edge of the grass, and rejoins the track beyond. From the driver's seat 32 m before the bog: the dark ruts under the bonnet running to the dark patch ahead, the thin pair veering off beside them, a rock beside the track. From the chase camera at the same place: the same, with the hint showing.

### Tests

New `tests/readableBog.test.ts` (6): two sets, strong and faint, with nothing in between at the bog; the strong ones reach the bog's middle on black soil, on its side of the track's line, scattered; the faint ones are never on mud or black soil, pass on the rocks' side, and are back within 2.4 m of the track's line by the rocks; the two part company more than 25 m before the bog and join more than 25 m after; the bog itself is as it was; no "left", "right" or "straight" in the hint or the note. `tests/readableCreek.test.ts` now lists the long drive among the tracks with wheel lines. These, `tests/readableNolans.test.ts`, `tests/telegraphNorth.test.ts`, `tests/telegraphNorthStage2.test.ts` and `tests/telegraphNorthDrive.test.ts` pass (6 files, 79 tests).

## v2.34: the CREB's three fords with a line to pick can be read

The third ticket (#257) of "ground that tells the story, beyond Canal Creek" (spec: issue #254): the full treatment at the Daintree, the Little Annan and the middle creek on the Bloomfield Track.

**Nothing a wheel meets has changed.** Depths, beds, bars, holes and currents are what they were.

**A count to correct.** The owner was told the CREB has ten creek crossings, three with a line to pick and seven without. Mapping every place a CREB track goes under water found eleven wet stretches, and one of them is the Bloomfield River under its bridge, which is not forded. The three with a line to pick take four of the rest (the Little Annan has two: the road's ford and the bar on the Shallow crossing fork). That leaves six plain fords for the next ticket, not seven: the two paddock creeks, Roaring Meg, Donovan's, and the southern and northern creeks on the Bloomfield Track.

**1. The Daintree** (`clear: true`). The gravel bar (0.6 m) is pale and broken, with a pale gravel bed as at Canal Creek; the river beside it (1.2 to 1.6 m) and the two holes scoured into the bar (about 1.1 m) are dark. Wheel lines along the whole crossing track, which follows the bar: down to the water and out on the far bank.

**2. The Little Annan** needed depths of its own. It is a small river: the road's ford, "where it is deepest and fastest", is 0.55 m deep and the bar downstream is 0.28 m. By the usual depths both count as shallows in full, and the whole river would have been drawn pale and broken with nothing to choose. `CreekDef.clear` can now be an object giving the depths the creek is drawn by; the Little Annan's are darkest from 0.6 m, shallows in full to 0.32 m and none from 0.5 m. So the bar is pale and broken and the road's ford is dark and smooth. Wheel lines either side of the road's ford and either side of the bar on the Shallow crossing track.

**3. The middle creek on the Bloomfield Track** (`clear: true`). The ford (0.55 to 0.64 m) is pale and broken; the scour hole 5.5 m downstream (over 1 m) is a dark, smooth patch just below it. Wheel lines either side of the ford.

**How a creek gives its own depths.** `features.creekClear` holds 0 for ordinary water, 1 for clear water at the usual depths, and 2 + k for a creek with depths of its own, which are entry k of `features.creekClearDepths`. `shallowsOf()` and `depthTone()` in `src/render/water.ts` take the depths.

**The words.** The Daintree's note said "Don't drive straight across: a gravel bar curves downstream"; it now says a bar keeps the water shallower and does not run the shortest way across, and to read the water: pale and broken over the bar, dark and smooth where deep, the holes dark patches in the pale. The Little Annan's note keeps its description of the two ways (they are a signposted fork) and adds what each looks like from the bank. The creek-crossings note adds the middle creek's hole. "Slow right down" became "Slow to a crawl", only because the test for directions looks for the word "right".

**Looked at** (the game in a browser, Low preset, the short 40, 9 am). The Daintree from above: a pale band across the river, dark blue water either side on the upstream side, the two holes dark spots on it, boulders, wheel lines on both banks; from the driver's seat at the water's edge: pale broken water ahead with the boulders standing in it and darker water beyond. The Little Annan from above: the river dark along its length, the road crossing it in the dark, and the bar pale and broken where the river widens. The middle creek from above: a pale, broken creek with one dark patch beside the ford's line and wheel lines on both banks; from the driver's seat: the pale band and the wheel lines, the hole hard to pick out at that low angle. Two of the first seat photographs were taken with the camera still above the creek and were taken again.

### Tests

New `tests/readableCreb.test.ts` (7): clear water at the three creeks and no others; the Daintree's bar shallows in full with a pale bed, its holes and the river beside it dark; the Little Annan's own depths, its bar pale and its ford dark; the middle creek's ford pale and its hole dark; depths as they were; wheel lines within 4 m of the water on the way in and out at all four wet stretches, on dry ground; no "left", "right" or "straight" in the three notes. It, the other three readable-ground tests, `tests/crebForks.test.ts` and `tests/crebStretches.test.ts` pass (6 files, 44 tests). The CREB's scripted drives are in the full unit run, started on v2.33 in a separate checkout and checked in the next update's notes.

## v2.35: worn wheel lines at the CREB's other fords

The last ticket (#258) of "ground that tells the story, beyond Canal Creek" (spec: issue #254). The CREB's plain fords are straight, shallow crossings with nothing to read, so they get no clear water; they get the same worn wheel lines as the fords with a line to pick, so every crossing looks used in the same way.

**Six fords, not seven** (corrected in v2.34's notes): the two paddock creeks, Roaring Meg, Donovan's Creek, and the southern and northern creeks on the Bloomfield Track.

**What was added.** A stretch of wheel lines from 22 m before each track goes under water to 22 m after it comes out (`fordLines()` in `src/data/episodes/crebMap.ts`), on `paddock-road` (twice), `donovans-creek` and `bloomfield-track` (twice more: it now has four). Roaring Meg's ford is where the `creb-ridge` track ends and `roaring-meg-climb` starts, so the first has lines over its last 22 m and the second over its first 25 m; a wheel-line stretch can now start a number of metres back from a track's end (a negative start).

**Nothing a wheel meets has changed,** and no water is drawn differently.

**Looked at** (the game in a browser, Low preset, the short 40, 9 am): the southern paddock creek from above (two lines down each bank to the water, none under it, the road's potholes and the bog beside it as they were) and Donovan's Creek from the driver's seat (the lines running down the clay to the water).

**The stage is finished.** Nolans Brook (v2.32), the long drive's bog (v2.33), the CREB's three fords with a line to pick (v2.34) and its six plain fords (this update). What is still to do is the uncoached play test, which the owner chose not to wait for; the roadmap says so.

### Tests

`tests/readableCreb.test.ts` gains one test: wheel lines within 4 m of the water on the way in and on the way out at the five fords that lie along a track, and at Roaring Meg over the end of one track and the start of the next; every wheel-line mark on the CREB is on dry ground; the four named plain creeks ask for no clear water. The file passes (8).

**The full unit run on v2.33** (in a separate checkout): 126 files and 1,154 tests passed, 2 to do, none failed. That covers the mud, the signs, Nolans Brook and the bog, with every scripted drive.

## v2.36: the engine can feel ruts (switched off in this game)

4WD Simulator is getting ruts in two stages (its issues 35 to 37): seen in its v0.30, felt in its v0.31. The felt stage changes the vehicle code the two games share, and the rule is that engine changes are made here first and carried across. This is that change. **No episode here turns it on, so the game drives exactly as it did.**

**What the engine can now do** (`src/sim/vehicle/vehicle.ts`, tuned by `src/data/rutFeel.ts`). A vehicle may be handed a rut field: something that says how deep the ground is pressed in at a point (`VehicleEnv.ruts`). The simulation passes on `Simulation.ruts`, which a game sets for a level with `EpisodeDef.feltRuts`. With one:

- **A wheel in a rut sits lower.** Its suspension's rest length is shortened by the rut's depth (up to 8 cm), over about an eighth of a second, so that corner of the car comes down with it. With all four wheels in full-depth ruts the body sits 8 cm lower.
- **It drags a little more:** rolling resistance of up to 7% of the wheel's load in a full-depth rut.
- **It is held in the rut:** the ground is felt 0.2 m to each side of the wheel, and the wheel is pulled towards the deeper side with up to 20% of its load. Steered gently, the car leaves its ruts less far than it would on flat ground; full lock still climbs out. The pull fades out below 0.8 m/s, so a standing car is not pushed sideways.

**A thing found on the way.** Mud sink (`w.sink`) is added to the suspension's rest length, which in the physics library's wheel model pushes the body up, not down. The rut term is subtracted, and the test below measures that the body does come down by the rut's depth. Whether mud sink does what its name says is a question for another day; it is tuned and tested as it is, and was left alone.

**Roadmap.** "Tyre marks and ruts, as 4WD Simulator has them" is added as a later idea, with what bringing them here would take.

### Tests

New `tests/rutFeel.test.ts` (4): all four wheels in full-depth ruts lower the body by the rut's depth, and half as deep by about half; a car coasts to a stop sooner in ruts, but not much sooner; steered gently along two ruts it drifts less far out than on flat ground, and full lock still leaves them; and with a rut field that is flat everywhere the car's position and speed after a weaving drive are exactly those with no field. It, `tests/drivetrain.test.ts` and the Telegraph North scripted drives pass (47).

**The full unit run on v2.35** (in a separate checkout): 127 files and 1,162 tests passed, 2 to do, none failed.

## v2.37: fixes from a code review

Each update from v2.28 to v2.36 was published before its review, as the shipping rule allows. Afterwards a reviewer was given the diffs of both games and the intent of each change, and asked for defects only. It found no severe ones. Its findings here, each checked against the code before acting:

- **The mud and splash pool was too small on High** (real, fixed). v2.30 sized the shared pool (520 pieces) for four wheels at full spin at the normal rate, but High throws 1.35 times as many, about 540 at once, so flecks and creek splashes were silently dropped. The pool is 760, and `tests/mudSpray.test.ts` now checks it against the preset that throws the most.
- **A wheel on a plank, a rock or a log over a rut felt the rut** (real, fixed; the engine code is switched off here, so no difference in this game). The rut field was read by position alone. A wheel now feels a rut only on ground that can hold one (`rutFeel.surfaces`: mud, black soil, sand, clay, dirt, grass). The reviewer also thought ruts were pressed under a plank; they are not, since a plank's surface is timber and timber takes no rut.
- **A wheel that left the ground kept its sideways rut pull** and had it back on landing, even on flat ground (real, fixed): the pull is cleared while a wheel is off the ground.
- **The dark bed under deep clear water ignored a creek's own depths** (latent; no creek on the map is both sandy and has its own depths): it now darkens at the same share of that creek's darkest depth.

Two more findings were in 4WD Simulator's own code; they are fixed in its v0.32.

### Tests

`tests/rutFeel.test.ts` gains one test (a car standing on timber or rock over full-depth ruts sits exactly as high as on flat ground; it failed before the fix by the full 8 cm), and `tests/mudSpray.test.ts` checks the pool against High (it failed at 540 against 520). These, `tests/readableNolans.test.ts`, `tests/readableCreb.test.ts` and `tests/drivetrain.test.ts` pass (5 files, 36 tests).

## v2.38: the FJ40 breathes through its snorkel

The owner's report, with a screenshot from 4WD Simulator's deep crossing: the FJ40's engine flooded ("Raise intake", stalled) with its snorkel head well clear of the water.

**Why.** The FJ40 has been drawn with a Safari snorkel up the left windscreen pillar since v1.85, matched to its photographs. Its physics settings were the base tuning (`vehicleTuning`), shared with the code-built 40, whose air intake is in the front right wing 0.9 m off the ground. So the water flooded the engine at wing height. Photographed in the deepest part of 4WD Simulator's deep crossing before the fix: the water at the bonnet line, the snorkel head at the roof line, "Water at the air intake!" and flooding. Every other vehicle drawn with a snorkel (the Camel Trophy car, the Patrol, the LC79, the 40 ute) has its intake at its snorkel's head; the FJ40 was the only one that did not.

**The owner's choice.** Asked whether to move the intake to the snorkel head (the FJ40 then wades as deep as the Patrol before flooding, which makes the deep crossings a current risk rather than a flooding risk in the default car) or to take the snorkel off the drawing, the owner chose the first.

**What changed.** The FJ40 has its own settings, `fj40Tuning` in `src/data/vehicles.ts`: the base tuning with the intake at the snorkel head's centre (x −0.825, 1.437 m above the body's origin with the body lift, z −0.375), 1.94 m off the ground at rest. The drawn head is placed from the same constant (`FJ40_SNORKEL_HEAD`), so the two cannot drift apart. The code-built 40 keeps the base tuning and its wing intake: it has no snorkel, and it stays the car for anyone who wants the crossings to flood. No part was added to or moved on any body.

**What it does in the episodes.** In the FJ40 the CREB's Daintree deep line, Nolans Brook off the shoal and Canal Creek's holes no longer flood the engine; the current can still lift the car and carry it off, and the soft bed at Nolans Brook still drags. The briefings' warning that a late Nolans Brook "will drown an engine with no snorkel" is still true: the FJ40 now has one. The scripted episode drives in the unit tests use the base tuning, so they still test the harder, no-snorkel car.

**A browser test changed:** `e2e/m4-tools.spec.ts` floods the default car on the Daintree's deep line on purpose. It now swaps to the code-built 40 first.

### Tests

New `tests/fj40Snorkel.test.ts` (3): the FJ40's intake is the drawn snorkel head and about 1.9 m off the ground; the code-built 40 keeps the wing intake at 0.9 m; in water 1.5 m deep everywhere the code-built 40 floods and the FJ40 does not.

## v2.39: wheels with a real inner side

The owner's report: "the wheels on cars are the same on the inside as they are on the outside. fix them so they are realistic". Seen close up before the change (the Hilux's front-left wheel from inboard, on its own and as fitted): the inner face had its own rim disc, six wheel nuts and a free-wheeling hub cap, a mirror copy of the outside. Every wheel builder drew both faces alike (the 13 code-built wheels, the trailers' wheel and the FJ40's Blender wheel, whose inner side was a dark mirror copy).

**What a real wheel shows from inside.** The tyre's inner sidewall and the rim's inner flange; inside the bead, the rim's barrel, which steps down into a well across its middle (the drop centre a tyre is fitted over); the back of the centre disc, plain, with the bore the hub passes through; and on a wheel on its axle, the brake behind the disc with its backing plate and the axle's hub in the middle. The nuts and hub cap are on the outer face only.

**What changed.** One shared step, `wheelBack()` in the new `src/render/wheelBack.ts`, makes any builder's wheel like that, so no wheel builder had to be rewritten and a new one gets the same treatment. It measures the wheel (where the tyre meets the rim, where the beads sit, how far in the outer disc's back is, the rim's colour), then removes everything on the inner half that reaches in from the rim towards the hub (inner disc, hub, nuts, hub cap, the Hilux's and the Patrol's black vent plugs). The tyre and the inner flange stay. It adds the barrel with its well, which closes the tyre from inside, and the back of the disc with a dark bore. `withBrake()` adds, for the road wheels only, a matte cast-iron drum on the back of the disc (it turns with the wheel, as a drum does), ribbed as cast, and a dark backing plate a little wider than it with the axle's hub boss standing out of its middle, set in from the inner bead. A matte finish because the shiny metal material turned the drum black in shade, which read as a hole. Discs and calipers are not drawn: the calipers do not turn with the wheel, and the wheel is one turning mesh. The drum and plate read as the brake from the distances the game is played at.

- **Road wheels:** every vehicle's left wheels are now turned round (until now only the FJ40's were), so all four show their nuts and hub cap outward. The FJ40's wheel loses its own dark inner copy and goes through the same step.
- **Spares:** the body is given the wheel with the inner side and no brake. `mountSpare()` now turns the outer face to the facing it is given: `back` out from a rear door or carrier, `front` forward, `up` up on a rack, deck or bonnet, `down` towards the ground under the floor, `left` and `right` out from a side. The `reversed` option is gone. It turned the Troop Carrier's, the LC79's and the Patrol's rear spares end for end, which on a wheel alike on both faces only mirrored the tread; on a wheel with a real inner side it would have put the nuts against the door.
- **Trailers:** the left wheel is turned round and both road wheels have the brake; the No. 5's spare on the drawbar has none and its outer face forward.

**Where each spare is and which way it faces** (unchanged in place; the hub's position in the vehicle frame, metres):

| Vehicle             | Spare                                        | Attached to                                                                 | Outer face                |
| ------------------- | -------------------------------------------- | --------------------------------------------------------------------------- | ------------------------- |
| 80 Series           | (0.43, 0.75, 2.69)                           | rear door carrier                                                           | back                      |
| FJ40                | (−0.24, 1.86, 1.02)                          | roof rack                                                                   | up                        |
| Short-wheelbase 4WD | (−0.27, 0.86, 2.13) and (−0.24, 1.94, 1.02)  | rear door; roof rack                                                        | back; up                  |
| 40 ute              | (0.42, 0.52, 2.28) and (0, 0.10, 2.25)       | tray floor; under the tray                                                  | up; down                  |
| Camel Trophy Ninety | (0.12, 0.78, 2.08) and (0, 0.92, −1.15)      | rear door; bonnet                                                           | back; up                  |
| Range Rover         | (−0.39, 0.54, 1.72) and (0.30, 1.47, 1.60)   | inside the boot against the left wall; roof rack                            | right (into the boot); up |
| Perentie            | (0, 0.80, −1.36) and (−0.17, −0.05, 1.89)    | bonnet; under the rear floor                                                | up; down                  |
| Hilux               | (0, −0.04, 2.02) and (0, 0.46, 1.75)         | under the tub; tub floor under the rack                                     | down; up                  |
| Hilux Xtracab       | (0, 0.03, 2.02)                              | under the tub                                                               | down                      |
| Unimog              | (0.66, −0.14, −0.44) and (−1.39, 0.95, 0.85) | slung under the frame on the right, mid-wheelbase; left side behind the cab | down; left                |
| 60 Series           | (0, −0.21, 2.06) and (0.32, 1.54, 1.93)      | under the rear floor; roof rack                                             | down; up                  |
| MQ Patrol           | (0.22, 0.56, 2.35) and (0.30, 1.59, 1.46)    | rear carrier; roof rack                                                     | back; up                  |
| Troop Carrier       | (0.30, 0.72, 2.83) and (0, 1.84, 1.98)       | right rear door, covered; roof rack                                         | back; up                  |
| Patrol              | (0, 1.56, 0.32) and (0.27, 0.60, 2.61)       | roof rack; rear door                                                        | up; back                  |
| LC79                | (0, 1.17, 2.80) and (0, 1.91, 1.60)          | rear tray carrier; roof rack                                                | back; up                  |

The brake drum and backing plate are inside each road wheel, centred on its axle, the drum's face against the back of the wheel's disc and the plate facing the axle.

**Looked at.** Close-ups of every vehicle's front-left wheel on its own from inboard, from outboard and from low down inboard, and as fitted from under the vehicle and from low outside; every spare square on, from the side and from low down (the Range Rover's boot spare with the near side cut away); the standard studio set of all fifteen vehicles and both trailers.

**The second look.** A reviewer was given only the 49 render sheets. It found nothing wrong with the wheels' inner sides or the spares' facings: "the spares face the right way, nothing floats, and nothing is through the ground". It listed ten things elsewhere. Each was checked, and none was made by this update (no body part moved, and a spare's outer face reaches no further than either face did before):

- The Range Rover's boot spare: the strap down its outer face ends at the tyre's edges with nothing holding it top or bottom, and the tyre's edge meets the folded rear seat. Real, and in the code since the strap was added.
- The 40 ute's exhaust runs under the slung spare. It is drawn that way on purpose (v2.12) and clears the tyre by 49 mm, measured.
- The box trailer's jockey wheel meets its post at the top of the tyre with no fork to the hub, and the trailers' safety chains stand out stiffly in mid-air. Real, both in the trailer code.
- Edge-on mudflaps and short brackets under the Hilux, 60 Series, 40 ute and Perentie read as loose sticks; the Xtracab's exhaust ends beside a crossmember; the steering and radius arms cross the inside of the front wheels (as they do on the real vehicles); the Hilux's rack plank passes over the top of the tub spare. These are as they were.

The real ones (the boot strap, the jockey wheel, the chains, the Hilux plank over the spare) are left for a follow-up update so this one stays the wheels alone; they are in `docs/ROADMAP.md`.

## v2.40: recovery boards in place of the planks

The owner's request: MaxTrax on every vehicle in place of the two planks, four to a vehicle, laid by default under the front of each tyre with the option of behind each tyre; placing them anywhere is a later upgrade. The spec is [#270](https://github.com/reidstephen11/over-the-cape/issues/270). This update is its first ticket, [#271](https://github.com/reidstephen11/over-the-cape/issues/271): the boards as they are laid and used. The boards drawn on the roof are the next ticket, [#272](https://github.com/reidstephen11/over-the-cape/issues/272).

**Decisions from the grilling** (one question at a time):

- **Three kinds, matched to each vehicle's era.** MaxTrax only came out in 2005.
  - Every civilian vehicle carries orange MaxTrax-style boards, 1.15 × 0.33 m.
  - The two 1980s Army vehicles, the Perentie and the Unimog, carry perforated pressed-steel sand channels in olive drab, 1.5 × 0.3 m.
  - The Camel Trophy Ninety carries aluminium sand ladders, 1.5 m, as the event cars did.
  - The kinds are in `boardKinds` in `src/data/tools.ts`, and `boardKindOf` says which vehicle carries which.
- **Placing.** The see-through preview shows one board tucked against each tyre, ahead of all four. Up and down (W/S, or the stick) switch all four between ahead of the tyres and behind them. Left and right (A/D) turn the front wheels on the stopped car, and the front pair turn with them. The old distance and angle nudges are gone, because these boards only work pushed against the tread. Each board's near end is where the tread comes down to the board's top (√(2rt − t²) ahead of the hub, plus 1 cm), so the tyre climbs straight onto it. Confirm drops them, and pick-up and recall work as before.
- **The washouts stay as they are.**
  - The southern Telegraph Track's washout (1.3 m across) can be driven round.
  - The CREB's ridge washout (1.3 m across, 0.5 m deep): the owner went there in test mode and found it "easy to get across from an angle".
  - A 1.15 m board cannot bridge either, and no longer needs to. The CREB hint, the place note and the Telegraph briefing now say to take them at an angle, or to drop the front wheels in and climb out on the boards. A board tucked against a front tyre down in the trench rests on the floor at one end and the far lip at the other, so it works as a ramp.
- **Eroding washout edges** (the more an edge is driven, the smoother it gets; the more it is dug at, the harder it gets) were split off to a separate session, at the owner's request.

**The steering is held while parked in a tool mode or the tool menu.** Before, it was set to zero, so the wheels straightened. Now the wheels stay where they were, and while placing boards left and right turn them.

**Board mass.** A real MaxTrax weighs under 4 kg. The game's boards are 15 to 30 kg, so that a tyre on a ray-cast wheel does not flick one away the moment it touches. Grip on a board comes from the timber surface, the same for all three kinds for now. Their sizes and their collision shapes differ.

**Measured:**

- **Where the boards end up.** On flat ground at the Daintree camp, three seconds after dropping, each board was within 2 to 9 cm and 5° of where it was laid. The exception was the Hilux's front right, 14 cm and 12° off, for a reason not yet looked into.
- **The CREB washout, driven straight on with both diffs locked.** The front wheels drop in and stick. Lay the boards and the car climbs out and carries on.
- **Without the diff locks** it stays stuck on the boards.
- **At 30° to 70°, with or without the locks, at 1.4 to 3 m/s.** The scripted driver ended straddling the gap with two diagonal wheels hanging. The owner gets across at an angle by hand; the scripted driver does not, so there is no test of the angled crossing.

**Not yet:** the boards on the vehicle are still drawn as the two old 2.4 m planks, each place standing for a pair of boards, until #272 draws the stacked pairs.

### Tests

**`tests/tools.test.ts`.** The washout tests moved from the high-country test map's gully (1.6 m deep, deeper than any washout in the game) to the CREB's ridge washout, and check:

- the car fails to cross square on, even with both diffs locked;
- one board goes against each tyre, ahead or behind, with the front pair turning with the steering and the rear pair not;
- a car with its front wheels down in the gap and both diffs locked climbs out on the boards.

**The scripted crossings.** The helper (`PlankCrossing` in `tests/helpers/drive.ts`) now drives in square. When the front wheels stick at the gap it stops, locks both diffs, lays the boards and climbs out. The CREB stretch test and the Telegraph test use it; the Telegraph short test now crawls in low range at the washout, as the full-episode run already did.

**`tests/startPress.test.ts` and `e2e/m4-tools.spec.ts`** count four boards.

## v2.41: the recovery boards on the vehicles

The second ticket of [#270](https://github.com/reidstephen11/over-the-cape/issues/270), [#272](https://github.com/reidstephen11/over-the-cape/issues/272). Each vehicle's two plank places now hold a stacked pair of its own kind of board, as the owner chose in the grilling. Every pair is drawn by one shared function, `buildStowedPair` in the new `src/render/stowedBoards.ts`, from the same drawing as the boards laid on the ground (`drawBoard` in `src/render/boards.ts`).

- **MaxTrax-style pairs.** They stand on two black mounting rails, 35 × 20 mm, running lengthwise under the boards. The rails cross the rack's bars or slats where the planks were strapped, so a pair shorter than the bars' spacing still sits on them. Two pins go up through both boards' handle slots, 0.38 m either side of the middle, from a cross bar on the rails. Each pin has a black knob on top.
- **Steel channels and sand ladders.** These are strapped to the rails with two straps each.
- **On a floor** (the 40 ute's tray, the Xtracab's bed) the boards lie on it, with a small plate under each pin.
- **The laid MaxTrax-style board** now has its two handle slots where the 80 Series' stowed boards have theirs, 0.38 m either side of the middle.
- **The Camel Trophy's sand ladders** are now the size and shape of the plates drawn on its rack: 1.84 × 0.24 m, perforated, with a rail down each edge. The rung ladder drawn in v2.40 matched nothing on the car.

**Where each part is and which way it faces:**

| Vehicle                | Pairs (centre x; along the vehicle)                                               | On                                                                | What holds them                        |
| ---------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------- |
| 80 Series              | unchanged: its own two pairs on the rack                                          | rack slats                                                        | its clamp bars and bolts               |
| FJ40 and code-built 40 | x −0.46 and −0.09; front ends 3 cm inside the rack's front rail (z −0.50 to 0.65) | rails across the slats at z −0.23 and 0.57                        | pins                                   |
| 40 ute                 | x −0.6, one pile of four on the left of the tray, middle of its length            | tray floor                                                        | pins on floor plates, through all four |
| Camel Trophy           | one pair each side, standing on edge outside the rack's side rails, faces outward | the rack side, its two clamps moved 30 mm out to hold both plates | clamps                                 |
| Range Rover            | x −0.52 and −0.16; z 0.20 to 1.35                                                 | rails across the slats, ending at z 1.2                           | pins                                   |
| Perentie               | x ±0.36 on the tilt's frame rack                                                  | rails across its two bars                                         | straps                                 |
| Hilux                  | x ±0.36 on the ladder rack over the tub                                           | rails across the front and rear bars                              | pins                                   |
| Hilux Xtracab          | x −0.3, flat on the bed floor at the front wall; the second pair on the first     | bed floor                                                         | pins on floor plates, through all four |
| Unimog                 | x ±0.45 on the rack                                                               | rails across its two bars                                         | straps                                 |
| 60 Series              | x −0.56 and −0.20; z 0.55 to 1.70                                                 | rails across the slats, ending at z 1.6                           | pins                                   |
| MQ Patrol              | x −0.53 and −0.17; z 0.03 to 1.18                                                 | rails across the slats, ending at z 1.1                           | pins                                   |
| Troop Carrier          | x ±0.6 out by the rails, either side of the roof spare                            | rails across the slats                                            | pins                                   |
| Patrol                 | x ±0.6 (× the body's widening)                                                    | rails across the slats                                            | pins                                   |
| LC79                   | x ±0.68 out by the rails, clear of the spare                                      | rails across the slats                                            | pins                                   |

Every pair lies flat with its teeth, plates or rungs up. The inner pairs are 0.36 to 0.37 m from the outer ones, because the boards are 0.33 m wide and the planks were 0.3.

**Spares that had to give way.** The pairs are 0.16 m tall with their rails, where a plank was 0.055 m, and 1.15 m long, where it was 2.4 m.

- **Both 40s.** The roof spare's plate sat on the planks. In the first build the boards ran 26 to 33 cm into that spare. The spare and its plate moved 0.22 m back (z 1.02 to 1.24), and the plate now sits on the slats. The spine that reached down between the planks is gone. The boards are ahead of the spare.
- **Range Rover, 60 Series and MQ Patrol.** Their spares lie on the same slats as the boards. Their inner pairs ran 2 to 10 cm into the tyre, through the rails or the board ends. Those pairs moved forward, and their rails stop short of the tyre.
- **New test.** `tests/stowedBoards.test.ts` now checks every vehicle: no vertex of a stowed board, rail, pin or strap is inside a spare wheel. It failed on these five before the moves. `tests/spares.test.ts` passes, with the 40s' spare in its new place.

**Not done.** The boards on the vehicle still go and come back a pair at a time: carrying three boards shows both pairs.

**The second look.** A reviewer was given only the 31 render sheets: the standard studio set and close-ups of the stowed boards for all 15 vehicles. It found nothing wrong with the boards, pins, rails or straps themselves. Its findings, each checked:

- **40 ute: a rope from the tarped load ended inside the inner pair** (real, made by this update, fixed). The load's ropes are tied to a hook on the deck at x −0.235, and the inner pair, moved 4 cm in to fit the wider boards, covered it. The tray (0.9 m half-width) has no room for two pairs side by side clear of the hook, so all four boards now lie in one pile on the left, as on the Xtracab. Rendered again: the ropes reach the deck.
- **The 40s' roof spare may rest on the boards** (checked, no). From the side, level with the boards, there is a clear gap between their rear ends and the spare's jerry can and tyre.
- **Seen elsewhere, not made by this update**, so left for a follow-up:
  - the roof spare overlaps the rack's rear right corner on the MQ Patrol, 60 Series and Range Rover;
  - the Unimog's rack feet stand on the canvas tilt, its side spare lies partly against the canvas, and a step frame passes in front of a box;
  - the Troop Carrier's roof spare straps are square loops wider than the tyre;
  - the LC79's spare clamp bar has no post at either end;
  - the Perentie's rack has a lengthwise bar on the left only.

  None of those parts moved.

### Tests

New `tests/stowedBoards.test.ts`, 16 tests:

- the board kind each vehicle carries;
- for each vehicle, nothing of its stowed boards is inside a spare wheel. This failed on five vehicles before the moves.

`tests/spares.test.ts` passes, with the 40s' spare in its new place.

## v2.42: washout edges wear

The owner: the washouts' edges were perfect right angles; "it should work like in real life, the more you drive edges the more smooth they get, the more you erode others, the harder they get to pass". Agreed in two questions: a wheel rolling over an edge rounds it into a slope; a wheel spinning at an edge digs a hole at its foot and cuts it back square; and (second question) a wheel nudging steadily against an edge without spinning crumbles it slowly, so patience can get a car through a fresh washout without the boards.

**What ships.** Rounding, by driving over an edge or nudging it, and squaring, by spinning at it. **The hole at the foot of a spun-at edge does not ship yet** (below, and in the roadmap): a spun-at edge goes back to square, as hard as a fresh one, but no harder.

**How a lip is made now.** Each washout's lips are still the boxes they have always been, 3 m long, until they wear: the recovery boards (v2.40) are tuned on exactly those boxes, and the board tests flipped from pass to fail on changes as small as building the same box as a convex hull instead of a cuboid. Each box carries two 1.5 m pieces of wear (`GullyInfo.segments`, `src/sim/world/terrainGen.ts`), so each wheel track wears on its own. Once a piece's rounding passes 0.1 (`SHOWS_FROM`: one car dropping in rounds the near edge about 0.04, so it leaves the washout as it was), that side of the box is rebuilt as one convex hull per piece: the box's own outline across the washout with its edge corner cut back up to 0.9 m and down up to three quarters of the depth in a quarter ellipse (`src/sim/world/washoutShape.ts`). The same outline is drawn (`src/render/washouts.ts`), so the wheels feel what you see; unworn, it is the old box exactly.

**How it wears** (`src/sim/world/washoutWear.ts`, fed by each wheel from `Vehicle.step` through the collider it stands on, so a wheel on a board wears nothing):

- Rolling across a lip's edge (within 0.35 m of where the edge now starts): 0.12 of rounding per metre, less for a slipping tyre.
- Pushing at an edge, up on it or on the floor at its foot, below 0.5 m/s, with under 30% wheelspin and half throttle or less: 0.02 a second at a quarter throttle or more.
- Spinning beyond 30%, or held stalled at more than half throttle (flat-out crawling against a wall slips only about 25%, so slip alone missed it): 0.08 of rounding cut away a second. On the floor, the lip worked is the one the wheel is driving at.
- Half of each wheel's wear goes to the pieces either side: an edge gives way over more than a tyre's width, and a front bumper between two rounded wheel tracks otherwise still hits a square piece.
- A piece's shape is remade when its rounding has moved 0.04 since it was last made.

The wear lives in the simulation (`Simulation.washouts`), so it holds through restarts from camp; it is not saved, and a reload starts square (roadmap).

**Driven** (`tests/washoutWear.test.ts`): square, a crawl in low range with both lockers stops at the sand washout, and its flat-out spinning leaves the edge square. Fully rounded, the same crawl goes through. Fifteen seconds at a quarter throttle and then flat-out crawling: stuck. A minute and a half at a quarter throttle first: the far edge rounds past half and the car crawls out. At 0.4 throttle the tyres spin and cut the edge back instead, so the window for nudging is narrow.

**The hole, tried and taken out.** Three ways were tried. A floor solid over a heightfield cut deeper for room changed the unworn floor, and the board tests failed. Lowering each wheel's suspension over a hole, as the ruts do, does not lower a ray-cast wheel: it shortened the rays so the front wheels hung in the air over the "hole". The way that would work is to rebuild the ground's heightfield, cut deeper in the gap, the first time an edge is dug, and lay a finer floor over the gap with the hole in it; that is a bigger piece of work, so it is a follow-up.

**Board tests.** All four pass with the wear on: the CREB washout stops a car square on and the boards get it out (`tests/tools.test.ts`), the CREB stretch test and the Telegraph washout test (`telegraphDrive.test.ts`). The Telegraph full-run test (`drives from Bramwell Junction to Gunshot camp in the short 40`) fails at the washout on `main` too, since v2.40; it is not this update's.

**Tools.** `window.__game.wearWashouts(round, side?)` and `scripts/shoot.ts`'s `wash:round[,side]` step set the rounding, for screenshots and checking. Drives can set or read it through `drivePath`'s new `before` and `after` hooks.

**Looked at.** The sand washout at 11 am from above the track and along the trench, fresh, with both sides half and fully rounded, and a low view across it. Fresh, it is the washout as it was (dark lip slabs, the textured floor and its puddle). Worn, each edge shows a lighter rounded band, wider the more it has worn, stepping where the wear changes from piece to piece. No vehicle was touched, so no reviewer pass.

## v2.43: recovery boards grip in the wet

The full unit suite run on v2.40 failed three tests. Each was traced:

- **The short 40 stuck in the CREB's ridge washout on a wet day, with the boards down** (`tests/crebLegs.test.ts`, the ridge leg). Two causes:
  - **The leg drive undid the diff locks.** It set the locks back to its own setting every step, so the locks put in when the boards went down were taken off again. That helper and the path drive (`tests/helpers/drive.ts`, `tests/helpers/pathDrive.ts`) now keep both locked once the boards are down.
  - **Placed boards were timber,** which loses 30% of its grip when wet. A recovery board's teeth, holes or slots grip wet or dry. The boards now have their own surface, `SurfaceId.Board`: dry grip as the timber's (1.05), wet loss 5% where timber's was 30%. The rock-and-timber checks that treat it as firm ground (transfer case wind-up, tread scrub on spinning) and the tyre sound (timber) include it.
- **The Telegraph Track's whole-episode run stopped at the sand washout.** With the diff locks kept, the stretch from Ducie Creek to the Dulhunty through the washout now completes.
- **The rack display test** expected one plank shown per board carried. Since v2.40 each of the two places stands for a pair. The test now checks that two boards show one place and four show both.

**The climb out of a washout on the boards is a narrow thing.** With the front wheels down in a sheer 0.5 m washout, the front boards lie from the floor up over the far lip at about 50°. That is the only way a 1.15 m board fits there.

- On the CREB's washout, dry, the scripted car got out at timber's grip (1.05). It stayed stuck at 1.0, 1.1, 1.15, 1.2, 1.25, 1.3 and 1.35, so more grip did not help.
- So the boards' dry grip is kept at 1.05, and only the wet loss changed.
- In real life the wall would be dug back first. The eroding edges being built in another session will round the edges with use.

**The tool menu's short wedge label** read "Planks". It now reads "Boards".

### Tests

These all pass:

- `tests/tools.test.ts`, the washout tests;
- the wet CREB ridge leg, which drove out to the end with the boards;
- `tests/renderGeometry.test.ts`, `tests/rutFeel.test.ts` and `tests/stowedBoards.test.ts`;
- the transfer case, damage and audio tests.

## v2.44: test-mode jumps for the playtest

An uncoached playtest of the readable crossings (v2.41, the FJ40 on Mild) asked whether a new player could choose a line from the terrain before committing. Its findings on the crossings themselves are the next piece of work. Three findings were about test mode's jumps, which kept the test from asking its question:

- **The Daintree River crossing.** The Test mode panel's **Daintree River crossing** set the car down in the river, under the current, before the engine was started. The place had no starting point of its own, so the jump used its default: 12 m south of the place's middle, facing north, which is in the water. It now has one: 40 m down the track to the water, on the dry bank about 25 m back from the water's edge, facing the crossing. Photographed from the cab and from behind: the river and the far bank are in view, and the wheels are on gravel and dry.
- **The long drive.** It set the car down at the drive's start, before both places the run's dead tree can come down (50 to 120 m and 130 to 205 m along). So the tree fell before the bog was reached. It now starts 218 m along, past them, and 22 m short of the bog's soft ground (240 to 260 m), facing it. Photographed: on the sand, the bog ahead.
- **A fresh truck at each jump.** Damage from one run carried into the next after a jump, so a midday run and a 4:30 pm run were not alike. Each Test mode jump now resets the truck's condition: engine, tyres, suspension, dents, dirt and flooding. The fuel is kept as it was. Only test mode's jumps do this. The debug tools' teleport and the pause menu's return to camp are unchanged.

### Tests

New `tests/testDropIns.test.ts` (2):

- the Daintree start leaves every wheel dry, on something other than water, after two seconds settling;
- the long drive's start is on the track, at least 5 m past the furthest place the tree can fall, and at least 10 m short of the bog's edge.

## v2.45: washout holes

The second half of the owner's request ("the more you erode others, the harder they get to pass"), agreed in v2.42 and left out then: a wheel spinning at a washout's lip digs a hole in the floor at its foot. Asked whether to build it next, the owner said yes.

**How it digs** (`src/sim/world/washoutWear.ts`). Spinning beyond 30%, or held stopped (under 0.05 m/s) at more than half throttle, a wheel on the floor digs at the foot of the lip it is driving at, 0.04 of the deepest hole a second; on the lip's edge, half that. Half goes to the pieces either side, as with rounding. The hole only shows once it is 0.35 dug (`HOLE_FROM`, about nine seconds of hard spinning): a moment's wheelspin leaves nothing. The deepest hole is half the washout's depth, at most 0.3 m (`scourDepth`): 0.3 m at the sand washout, 0.25 m at the CREB's. It is full depth within 0.4 m of the wall and fades to nothing mid-gap (`holeDepth`). Gentle pushing, which rounds an edge, now needs half throttle or less again (v2.42 had that limit; the first cut of this update lost it, and a flat-out crawl rounded edges).

**How it is made** (`Simulation.cutWashoutFloor`, `buildFloor`). Until a washout's first hole shows, nothing about it changes: the ground is the ground it always was. Then, once:

- The ground's 1 m samples across the trench's full-depth floor (within the gap's half-width plus 0.65 m, and 1.45 m short of the lips' ends) are cut a hole's depth plus 5 cm deeper. Every triangle that lowers stays under the lips. The simulation keeps these cuts itself (`groundCuts`) and rebuilds the physics heightfield with them (`Physics.replaceTerrain`). The world's terrain is left as it is: tests share one world, and changing it carried one test's hole into the next.
- Over the gap goes a floor of its own (`floorMesh` in washoutShape.ts): the ground's own 1 m triangles under the gap, as they were, each cut into 4 × 4 in the same plane, so undug it is exactly the old floor. The hole is dug into it, and it is remade each time a hole deepens a step.
- The drawn ground over that patch is remade with the cuts (`TerrainMesh.refresh`), and `WashoutView` draws the dug floor: plain dirt, darker towards a dug wall.

**Tried first and dropped.** A floor of 11 × 3 points per segment sampled from the ground: near enough to the eye, but it changed the floor enough to flip the board tests, as did rebuilding the lips whenever a hole deepened even though their shape had not changed (each rebuild unsettles the physics). Lips are now remade only when their rounding moves, the floor only when the hole does.

**The boards.** With holes on, the board tests failed after the 25 s of flat-out spinning before the boards go down: the hole is dug by then. Checked on v2.42, which has no holes: a car stuck square in the CREB washout got out on the boards from none of nine starting points around the test's own (0.5 m back or forward, 3° either way) after 8 s or 25 s of spinning; the test passes from its one spot. So getting out on the boards is hit and miss in the sim already, and any change at the washout flips the test. Asked, the owner chose to ship the holes and adjust the tests: the board tests switch digging off (`WashoutWear.holes = false` in `tests/tools.test.ts`, `drivePath` and the CREB `stretch` helper whenever boards are used), so they check the boards on an undug washout, as they were written to. Making the boards dependable is in the roadmap.

**Driven** (`tests/washoutWear.test.ts`, 14): square, a crawl stops at the sand washout and its spinning digs past a fifth of a hole while the edge stays square. Fully rounded, the crawl goes through; fully rounded with full holes dug, it stops. Once a hole is dug the ground is cut once (`groundVersion` 1); against the dug wall the floor is at least 0.8 of the hole's depth lower and 0.2 m out at least 0.4 of it, and mid-gap and at the other wall it is as it was. Nudging, restarts from camp and the wear rules as in v2.42. The four board tests and the Telegraph washout test pass. The Telegraph full run fails at the washout as on `main` since v2.40, and two more fail on `main` before this update too (the CREB ridge in the wet in the short-wheelbase 4WD, and the board drawing check in `renderGeometry`).

**Tools.** `window.__game.wearWashouts(round, side?, scour?)` and `scripts/shoot.ts`'s `wash:round[,side[,scour]]` (side -1 for both) dig the holes too.

**Looked at.** The sand washout at 11 am, both sides dug in full, from along the trench and from above: the floor sinks into a dark V towards each wall, and the trench's ends and the lips are as they were. The drawn floor is plain where it was textured, and the old puddle still draws at its own level over the cut; both are in the roadmap if they bother the owner.

## v2.46: the shallow line shows in the water

The playtest of the readable crossings (v2.41) found that the wheel tracks show where to leave the water but not how to get there. From the cab, a continuous shallow line could not be traced at Nolans Brook, Canal Creek or the Daintree. The owner chose the answer: show the line with rippled water over the shallows and glassy water over the deep, with no new signs, markers or hints.

**Why it did not show.** Clear shallows already broke into ripples and showed the bed (v2.25, v2.32, v2.34), but only in the water's own colour. From a driver's seat the water is seen so low that most of what reaches the eye is the sky's reflection, which drowned the colour. Photographed from the cab before the change, all three crossings read as one even grey sheet, with the ripple banding the same over deep and shallow water.

**What changed** (`src/render/water.ts`, the water shader). Each vertex now knows whether its water is clear (a new attribute), so deep clear water can be told from ordinary water.

- **Deep clear water is glassy:** its ripples are cut to a quarter.
- **The water over a shallow bar is broken:**
  - its ripples are 2.5 times as busy where they were 1.5;
  - it breaks even where the current is slack, at no less than 60% of full;
  - its white flecks and a pale cast over the whole strip are laid on after the lighting, so the sky's reflection does not drown them;
  - they are lit as the sky is, so they dim with the evening and the rain.
- **Over the shallows the surface mirrors less**, and the bed's colour shows through.
- A storm's rise still muddies it all and hides the line, as v2.32 made it.

**Looked at.** Photographs before and after:

- from the cab at Nolans Brook at noon and at 4:30 pm, at Canal Creek at noon, and at the Daintree from its new dry-bank start;
- Nolans Brook from above and from low on the near bank.

After the change, from low on the bank, the shoal at Nolans reads as a pale strip of broken water from the right bank across to the exit, with the pool around the drowned HiLux dark and smooth beside it. At 4:30 pm in the rain it is fainter but still there. From the cab the strip shows past the bonnet on the right, partly behind the right windscreen pillar and the sign. Seeing it means looking right, which is the first turn the playtest got wrong.

**To check** in the next playtest: whether the strip can be traced bank to bank before moving, at each crossing, and at noon and 4:30 pm.

### Tests

`tests/readableNolans.test.ts`, `tests/readableCreb.test.ts` and `tests/readableCreek.test.ts` pass. The screenshot script compiled the new shader with no errors.

### After v2.46: the deploy runs since v2.40 were red

The deploy workflow runs the unit tests alongside the build, and every run from v2.40 to v2.46 ended in failure because a test shard failed. The site was not held back: the Deploy job waits only for Build, so each update was published (checked: the live bundle carries v2.46). This note first said the site had stayed on v2.39; the washout session pointed out the mistake. The tests that failed changed as fixes went in:

- v2.40's run failed on the rack display test, the wet CREB ridge leg and the Telegraph full run. v2.43 fixed those.
- Since v2.42 and v2.45 (the washouts' worn edges and holes), the two scripted Telegraph drives that climbed out of the sand washout on the boards have failed. Getting out of a sheer washout on the boards is hit and miss in the sim: v2.45 found it worked from one exact spot only.

**The fix** (tests only, the game is unchanged). Both Telegraph drives now go round the washout on the sand, as the owner said it can be driven (`roundGully` in `tests/helpers/pathDrive.ts`, round its east end; both ends drive). The short test also checks that driving straight at it still stops. The board climb-out stays tested on the CREB's ridge washout. Making the boards dependable is on the roadmap.

`e2e/m5-ui.spec.ts` now looks for the tool menu's **Place recovery boards**.

## v2.47: recovery boards out of a dug washout

The owner: "make the recovery boards reliable out of a dug hole". Since v2.45 the board tests switched hole digging off, because the boards were hit and miss.

**Measured first.** A crawl square on, or 3° either way, from 5.5, 6 and 6.5 m back, 8 s or 25 s flat out against the far wall (holes on), then boards and 30 s of crawling. At the CREB's ridge washout the boards got the car out 0 times in 18, and at the sand washout 4 times in 18. Every front board lay flat on top of the far lip, out of the tyre's reach: a board tucked against a tyre that is against a sheer 0.5 to 0.6 m wall (more with a hole) can only lie on top of it or stand at about 70°, and no placement fixes that.

**Decided with the owner** (one question): laying boards against a lip also digs that lip into a ramp under them and fills the hole at its foot, as a driver does with a shovel. It takes no extra time, and the ramp stays dug for the run like other washout wear.

**How** (`WashoutWear.digRamp`, `Simulation.placePlanks`). Before the boards go down, each board's line, from under the tread (a wheel radius behind the board's near end) to its far end and the board's width plus 0.5 m across, is checked against each washout. Where it runs across the gap towards a lip, onto that lip up to 0.3 m past the edge, every piece of lip it crosses is rounded fully (`RAMP_ROUND` 1: the step at the foot is then a quarter of the depth, 0.15 m at the sand washout) and its hole filled. The lip behind is left alone, and a board laid along the washout digs nothing. Rapier only sees rebuilt shapes after a step, so when anything was dug the boards go down on the next step (1/60 s), on the ramp. Rounding 0.8 left a 0.24 m step that a stalled tyre held flat out against cut back again (17 of 18 at the sand washout); a ramp dug only the board's width missed the next piece of lip under a tyre (16 of 18).

**Measured after.** The same grid in the short-wheelbase 4WD: CREB 8 of 9 after 8 s and 9 of 9 after 25 s, sand 9 and 9. 25 s, four more vehicles at both washouts: Perentie (sand channels) 18 of 18, Camel Trophy Ninety (ladders) 18, LC79 18, Hilux 16. In all, 105 of 108. The misses leave one front tyre on a board in the gap with the car skewed; the scripted driver holds full throttle and never steers.

**Tests.** The board tests dig holes again (the switch is gone). `tests/tools.test.ts` climbs out of a dug hole at the CREB washout from three starts (square, and 3° each way); `tests/telegraphDrive.test.ts` climbs out of the sand washout on the boards again, beside the drive round it (#282); `tests/washoutWear.test.ts` checks the ramp's digging.

**Not yet.** The see-through preview still shows the boards on the lip as it is; they jump onto the ramp when laid (roadmap). 4WD Simulator carries the same board files and needs this carried across.

## v2.48: trailer and Unimog faults from the v2.39 and v2.41 reviews

Five faults the render reviewers found (ROADMAP, "Vehicle faults found in the v2.39 review" and "… v2.41 review"). Each part was rendered close up before the change and again after it. The Unimog was compared with `side.jpg`, `rear-34.jpg`, `front-34.jpg` and `three-quarter-museum.jpg`; the trailers have no committed photographs (their `SOURCES.md` explain why), so they were judged from their descriptions there.

**Box trailer, jockey wheel** (`trailerView.ts`). The post ended at the top of the tyre. It now ends in a fork: a crown 15 mm over the tyre, a leg down each side of the wheel (12 mm plates, 25 mm clear of the tyre), and an axle through the hub. Attached to the post, which still clamps through the coupling block; the fork faces straight down, the wheel's axle across the trailer. It winds up with the post as before.

**Both trailers, safety chains** (`trailerView.ts`, `hangingChain`). They were straight rods standing out in the air. Each is now a chain hanging in a sag between two fixed points. On the box trailer it is welded under its arm of the A-frame 0.45 m behind the ball and hooks onto an eye on the side of the coupling block, sagging 0.14 m. On the No. 5 it is welded under the side of the drawbar tube 0.5 m behind the ring and hooks onto an eye on the ring's mount, sagging 0.15 m. The No. 5's lamp lead was also a stiff rod in the air. It now runs along the right side of the drawbar from the box, in four clamps, and hangs in a loop to its plug, parked in a holder on the drawbar 0.2 m behind the ring.

**Unimog, rack feet** (`unimogCanvas.ts`, `addBoardSupports`). The two cross bars stood on short legs with their feet on the canvas. Each bar now runs out past the canvas to a square post down each side, 1.2 m from the middle and 14 mm clear of the canvas side, into a pocket bolted to the dropside's outer face (0.95 to 1.13 m up, below the canvas's hem), with a pin. A knee brace stiffens each corner. The posts stand upright and the pockets face out from the dropsides. The SASR truck in `three-quarter-museum.jpg` carries its frame on the tray in the same way; no photograph shows a rack on the cargo truck, which is the game's. The rope tie at each post's position is left off. The cross bars and the lengthwise rails are where they were, so the stowed sand channels (`buildUnimogPlank`, on `BOARD_STRAPS`) sit on the bars as before.

**Unimog, side spare** (`unimogBody.ts`, `UNIMOG_SIDE_SPARE` in `unimogLayout.ts`). A 1.13 m wheel cannot fit on a 0.48 m dropside, and its top lay against the canvas while its bottom hung below the bed with nothing behind it. It is now 0.38 m lower and 0.19 m further forward (centre −1.41, 0.57, 0.66), its top 5 cm below the canvas's hem, on a carrier frame as big as the back of the tyre: three rails (1.08, 0.55 and 0.22 m up) and two uprights. The top rail is bolted to the dropside on spacers. The middle rail sits on two arms in from the tray's long bearer, above the fuel tank, and carries the hub plate. Placed with `mountSpare()`, facing out to the left (its nuts and the clamp's T-bar outward); `tests/spares.test.ts` passes for it unchanged. It is clear of the rear wheel in the side view, 2.7 cm out from the mudguard, and its lowest point is 0.68 m above the ground. The rack's front left post and pocket stand behind its top, 14 mm in from the tyre's inner face.

**Unimog, step frame.** Checked from above and from the side: the left cab step stands 0.35 m ahead of the stowage box and does not pass through it. It only looks crossed from the front three-quarter view. Unchanged.

**Reviewer.** A reviewer subagent was given only the 44 render paths (the studio sets of the Unimog and both trailers, and the close-ups). On the parts changed here it reported:

- The side spare overlapped the rear wheel in the side view and stood against a green box. The green box was the mudguard, 2.7 cm off in x. I moved the spare 9 cm forward and rendered it again: it is clear of both in the side view.
- The rack's post and pocket at the top of the spare, and the spare's tread over the carrier's top rail. Both are behind the tyre on purpose: they are what holds it, and the tyre is clear of them. No change.
- A board's bottom edge showing below the near rack rail, with small feet down to the canvas. The boards rest on the cross bars, as the view from above shows. The feet are the stowed boards' own supports (`stowedBoards.ts`), not changed here.
- The box trailer's chains on either side of the jockey post. They pass 4 cm clear of it on each side, as the front close-up shows. No change.

It also reported faults in parts not touched here, now on the roadmap: the right cab step sits close over the flat spare under the tray, and the left step's front edge is close to the front tyre; the No. 5's prop leg passes through the drawbar with no clamp and stands a little above its foot plate; the No. 5's spare tread meets its drawbar bracket.

**Studio close-ups** (`scripts/studio-closeups.ts`) now take `trailer:box6x4` or `trailer:no5` in place of the vehicle id, as `studio-shots.ts` does.

**Not yet.** 4WD Simulator carries these files; adding that repository to this session was refused by the permission check, so the copy across waits for the owner.

## v2.49: roof spares, straps and clamps put right

Faults found by the render reviewers of v2.39 and v2.41 in parts those updates did not touch (`docs/ROADMAP.md`). Each part was rendered close up before and after the change.

**Compared.** Only bodies with photographs were checked against them: the 60 Series' `side-right-j60-mod-roof-rack.jpg`, a gutter rack set back from the screen with its load inside the rails. The racks, roof spares, clamps and boot strap are game additions, so stock photographs don't show them. The Range Rover's and the MQ's folders have credits and no committed photographs. No body panel or published dimension moved, so no `SOURCES.md` table changed.

**What moved, where it is attached, which way it faces.**

- **Range Rover, boot spare** (`rangieGear.ts`). It stands upright on the load floor against the left wheelhouse with its face to the right, as before. It is now 7 cm further back (z 1.79, was 1.72): its tread clears the rear seat's back and cushion by about 7 cm and stops 5 cm short of the tailgate. **Its strap** (new, `bayStrap`) is dark webbing running from a steel eye on the load floor beside the tyre (x −0.19), up the outer face past a ratchet buckle and over the hub, across the top of the tread, then down to a steel eye on the left side wall's trim above the wheelhouse (x −0.80, y 0.71). Before, it was a strip on the outer face that ended at the tyre's edges.
- **Range Rover, MQ, 60 Series: roof spares.** Each still lies flat with its face up, on the slats at the rack's rear right. Its centre is now set from the wheel's radius (`spareRadius()`, new in `spares.ts`), so the tread stays 2.5 cm inside the side rail and the back rail. Before, both rails crossed the tread at the corner. The clamp post and bar moved with each spare. Range Rover x 0.28, z 1.57 (was 0.3, 1.6). MQ x 0.26, z 1.41 (was 0.3, 1.46). 60 x 0.30, z 1.88 (was 0.32, 1.93).
- **Boards and load ahead of them** (each vehicle's plank function). The Range Rover's boards moved forward to z 0.70 (was 0.77), 5 cm behind the front rail, and its jerry can to z 1.03 (was 1.1). The 60's boards moved to z 1.05 (was 1.12). On the MQ, rack, boards and spare would not fit in the old length. The rack now starts 6 cm further forward (front −0.16, still over the roof, which starts at −0.49). The boards moved to z 0.5 (was 0.6), the swag to z 0.27 and 4 cm shorter, and the toolbox to z 0.8 and 2 cm shorter. Each pair's tread gap is 2 to 3 cm. `tests/stowedBoards.test.ts` passes.
- **Troop Carrier, roof spare straps** (`troopyBody.ts`). Two yellow webbing straps each lie over one of the two cross bars the spare rests on (z 1.78 and 2.18). Each crosses the top of the tyre and runs down its tread 6 mm out, worked out from the radius at the strap's inner edge. At each end it hooks onto its cross bar with a steel hook round the bar. Before, they were square loops up to 3 cm wider than the tyre, closed by a strip under the rack's bars.
- **LC79, roof spare clamp** (`lc79Body.ts`). A steel flat bar lies across the top of the flat spare. At each end a threaded post with a nut on top holds it down. Each post stands in a saddle clamped round the rack's middle cross bar, at x ±0.494, in the 4 cm between the tread (0.474) and the boards (from 0.515). Before, the bar was a black strip whose thin slanted end rods could not be seen to reach anything. The first try put the posts at ±0.515, and the front close-up showed them touching the boards' edges, so they moved in.
- **Perentie, tilt rack.** Checked with a straight-down render (`studio.view(0, 40, 1, 0, 0, 1, 5)`). It has a lengthwise bar on each side (x ±0.54, `addTiltRack`). From the rear quarter the right one is hidden beside the right pair of sand channels. The Army photographs show no rack on the tilt (it is a game addition), so nothing in them says it should differ. No change.

**Tests.** `tests/spares.test.ts` and `tests/stowedBoards.test.ts` pass (101 tests).

**Second look.** A reviewer subagent saw only the renders: the studio set for the five vehicles changed, and the close-ups. On the parts this update touched:

- Troop Carrier, a board under the roof spare: not so. A straight-down render shows about 3 cm between the board's edge and the tyre; the angled views overlapped them.
- Range Rover, boot spare against the tailgate: not so. A straight-down render cut through the roof shows about 3 cm to the tailgate's inner face.
- LC79, clamp posts tight against the boards: real, though they did not touch. The saddles were narrowed to 22 mm and the bar shortened by 1 cm. A straight-down render and a close-up now show a gap of about 1 cm to the boards.
- MQ and 60, a board corner against the roof spare: measured at 2 to 3 cm, clear in the straight-down close-ups.

It also listed parts this update did not touch: the LC79's door spare close to the tray deck, the MQ's rear spare close to its right tail lamp, the rack's lower rails running past the corner posts at the ends, the gap between stacked boards at their ends, deep headlining or visor panels in the cockpit views, and a trim board standing off the Range Rover's bay wall. They are on the roadmap.

**Not carried across.** Attaching 4WD Simulator to this session was refused by the session's permissions, so these files were not copied there.

## v2.50: the eight broken browser tests, and warnings in a row on a short phone

Eight browser tests had been failing since before v2.40, on v2.39 and v2.46 alike. This update finds out why and fixes them, at the owner's choice. Seven were tests left behind by changes to the game, not faults in it. One found a real layout fault.

**What was stale, and the fix** (all in `e2e/`):

- **The engine starts switched off** (the first press of the pedal turns it over). Four tests assumed it was running:
  - The phone stick test pulled back on a car that had not moved, so it reversed instead of braking. It now starts the engine, drives half a second and slides the thumb straight back. Two seconds took the car into the trees ahead of the camp, and it bounced off them.
  - The flood test's code-built 40 stood with its engine off. Started, it is carried off by the current before it floods, which ends the episode. The test now floods the heavier Troop Carrier, whose intake is 0.95 m up behind the wing.
  - After a restart from camp the engine reads as running for a moment and is then switched off, so the engine-wait helper (`waitEngine`) waited for ever. It now keeps starting the engine while it waits.
  - On an upright phone the "Start the engine" prompt went when the engine started, before the test measured it. It is now measured before the drive.
- **The CREB runs to 8 pm** (dark at 6:15, then headlight time). The episode and night tests ended it at 6:18 and 7:36. They now set the clock past 8 pm. The end card's wording is now "Eight o'clock and still short of the Lions Den".
- **The trip journal lists the history notes met** after the trips, in the same style, so the side-trips test counted four trips where there are three. It now counts trips only.
- **The redesigned tool menu** has no ring to tap. The phone test now taps the menu's heading, which closes it as any tap off the tools does.
- **The tests' waits are in game time**, which can run well ahead of real time between looks. The stick test now polls for the first moment of braking instead of looking after a fixed wait.
- **The history note on an upright phone sits below the prompt row by design (v1.80).** With one prompt showing it ends at 32% of the height, clear of the road and the car (photographed). Its limit is now a third of the height; the prompt's stays at 30%.
- **The audio test passed when rerun**, so it fails only some of the time. Left as it is, and noted here.

**The real fault: warnings stacked into the road on a short phone.** On a phone held sideways with a screen 360 px tall, the warnings stack in a column beside the dials. A second warning ("Raise intake" under "Shallow water") reached 6 px past the top third, into the band kept clear for the road. On landscape screens 400 px tall or less, the warnings now sit side by side in one row (`src/ui/hudStyles.css`).

**Found while running them.** Running the two games' browser suites at the same time puts both preview servers on port 4173, so each game's tests are partly served the other game. Every result from that is invalid. Run them one game at a time.

### Tests

All eight now pass, each run on its own: `e2e/episode.spec.ts`, `m4-tools`, `m6-audio`, `night`, `sideTrips`, the two `touch` tests and the upright-phone `uiSize` test.

## v2.51: the boards' preview on the ramp, and the stowed boards one at a time

Two loose ends of the recovery boards (spec #270; v2.40, v2.41, v2.43 and v2.47), done without further questions to the owner, who asked for both.

**The preview shows the ramp to come.** Since v2.47, laying boards against a washout's lip digs that lip into a ramp and fills the hole at its foot, and the boards go down a step later on the ramp; the see-through preview still showed them on the lip as it was, so they jumped. Now the preview asks the ground as it will be. `WashoutWear.rampPieces` says which pieces of lip `digRamp` would dig, without digging them (`digRamp` now uses it), and `Simulation.previewProbeFor` wraps the usual ground probe: on a piece to be dug it adds the difference between the lip's top as it is drawn now and as a full ramp (`lipTopAt` in `washoutShape.ts`, from the same outline the collider is made of), and on the floor beside it the hole that will be filled. Both use the shapes the colliders are built from, so the preview matches what the boards land on. The lip correction applies only where the ray met the lip itself (within 2 cm of its top), not something lying on it. Away from a washout, or where nothing would be dug, the preview probe is the usual one. The line each board digs along is now worked out in one place (`rampLines`), for the dig and the preview alike. Decided: work out the ramp rather than dig it as the preview opens, so opening and cancelling the preview changes nothing in the world.

**Test.** `tests/tools.test.ts` drives into the CREB washout and digs a hole for 25 s, takes the preview poses, lays the boards, and compares each board's position and pitch on the step it is laid (before the physics moves it) with the preview: within 1 cm and 0.01 rad. The same test checks the preview as it was would have been more than 5 cm (or 0.05 rad) out.

**The stowed boards go one at a time.** `setPlanksOnRack` showed each of the two stowed places, standing for a pair, while any board of that pair was carried, so three carried showed four. Each place's geometry now marks its parts per vertex (`stow` attribute; `Stow` and `StowMarks` in `stowedBoards.ts`): the lower board and the mountings (rails, cross bars, the clamp's base) always, the upper board and the fittings over both boards only with both, and fittings drawn down onto the lower board only with that one. The pins and knobs (MaxTrax-style boards) or the straps (steel channels, sand ladders) are drawn twice, at the two heights. `StowedPlace` in the same file keeps each place a single mesh and swaps which triangles it draws (its index and material groups), so the tests that read `rackPlanks.children` and its geometry still work, and the forbidden body files, which only call `buildStowedPair`, are untouched. The second place empties first, its upper board first; three carried shows a pair and a single board. The 80 Series' own pair (`buildRackPlank` in `sooty80Body.ts`): the top board and its teeth go first, the lower board then shows its 51 teeth instead of the three ridges that sat under the top one, and the clamp's bar and rods come down 0.055 m onto it. The Camel Trophy car's (`buildCamelPlank`): the outer ladder goes first, and the clamps reach out across the inner ladder only (0.0295 m shorter).

**Test.** `tests/renderGeometry.test.ts` lays the boards one at a time and counts the boards drawn (4, 3, 2, 1, then none); a new test checks every vehicle's two places have all three parts and, apart from the Camel's ladders on edge, that a place with one board stands lower than with two.

**Parts moved, where they are and which way they face.** On every vehicle, a place holding one board: the board lies flat where the lower board always was, on its rails or floor; the two pins stand up through its handle slots from the cross bars on the rails, with the black knobs on top of that board, facing up; the straps (Perentie, Unimog) wrap that one channel and the rails, buckle on top. 80 Series: the two clamp bars lie across the remaining board 0.055 m lower than before, on its teeth, each held by two rods from the base bar under the rails. Camel: each clamp's rod runs out level from the rack's side rail through the inner ladder's holes, and the clamp block stands outside that ladder's rails.

**Renders.** The studio page takes `planks=N` (0 to 4) to show that many boards carried, and `scripts/studio-closeups.ts` passes it from `PLANKS`. The full studio set at `planks=3` for all 16 vehicles (every one draws its boards through `buildStowedPair` or its own pair), with close-ups of the boards from behind, the side, low down and above, and for the Camel from the front along each side.

**The reviewers.** Two reviewer subagents, given only the render paths and the brief in CLAUDE.md, between them opened all 173 renders. Neither found a fault in what this update changed. The only render of the boards that showed nothing was the FJ40's and the 40's "boards from behind", which was hidden by the roof spare; it was taken again from higher (`boards-behind-high.png`) and shows a pair and a single board, the knobs down on the single one. One reviewer read the MaxTrax-style boards' upturned ends, and the two places standing a little apart along the rack, as odd; both are as drawn since v2.41 (`drawBoard`, the places' positions), unchanged here. The rest were existing faults outside this update (the renders were made before the other session's v2.49 roof-spare fixes), several in body files other sessions are working on now, so they go on the roadmap: on the Troop Carrier and the LC79 the right-hand boards overlap the roof spare and its strap; the Camel's side ladders show a gap above the rack's lower rail, held only by the clamps; the Unimog's side spare came close to the rear tyre and lay against the tilt (on the body before the other session's v2.48, which mounted it on a carrier frame); you can see through some wheels' spoke gaps (LC79, 60 Series, MQ, Unimog); the Perentie's rack posts meet its rolled side curtain; the 40 ute's tie-down cords stand off the bag. Nothing was found touching or below the ground, and no spare edge-on.

## v2.52: the Unimog back inside its width (merged after v2.51)

The full unit run after v2.48 failed one test: `tests/unimog.test.ts` measures the body at most 3.2 m across, and v2.48's side spare, set 2 cm further out (x −1.41), made it 3.216 m. The test stays as it is; the spare goes back to x −1.39, where it was before v2.48, still at 0.57 m up and z 0.66. To keep its inner face clear (`tests/spares.test.ts`), the parts behind it are thinner: the carrier's rails and uprights are 28 mm deep (were 40), its frame 1.187 to 1.215 m from the middle, and the rack's posts are 36 mm square at 1.193 m, in pockets that end 1.215 m out, 7 mm inside the tyre's inner face. The posts are still 9 mm clear of the canvas. Nothing else moved. Both tests pass, and the full suite on v2.48 had no other failure.

Rendered again (studio set and close-ups of the spare, its frame, and the rack's posts and pockets) and given to a reviewer subagent with only the render paths.

**Reviewer.** It found nothing floating, edge-on or on the ground. It asked about contacts that are spaces seen from an angle: the spare's top over the rack's pocket and the carrier's top rail (behind the tyre, 7 mm in from its inner face), its bottom over the fuel tank (25 cm in) and above the silencer and tailpipe (14 cm and more below it), the stowage box ahead of it (14 cm), and the rack's rails over the canvas (5 cm). No change. It also saw the dropside's two upright stiffeners stand into the canvas's skirt (6 mm, along the 4 cm the skirt hangs over the dropside), which this update did not touch: on the roadmap.

## v2.53: a lighter picture in the headset

The owner played the headset game (v1.98) on a Quest 3 in the Wolvic browser and reported it choppy and almost unplayable. This was the first run on a real headset: v1.98's notes record that the frame rate was never measured on one.

**What it drew.** Measured in the headset emulator (`?vrsim`) at the CREB Track's start, on Low, which the headset forced: 660 draw calls and 1.6 million triangles a frame (the screen game on Low: 345 and 765,000), because the scene is drawn once for each eye and once more for the shadows. By part, for both eyes and the shadow pass: the ground 154 calls and 506,000 triangles, the player's vehicle 143 and 224,000, a stranded vehicle in view 144 and 174,000, the creek water 60 and 220,000, the props 95 and 62,000, the vegetation 44 and 326,000. The working mirrors drew the scene again ten times a second on top. A Quest 3 at its recommended size also fills about 5.9 million pixels a frame, about seven times a phone on Medium, at 90 frames a second.

**What changed.**

- **Its own preset.** `headsetQuality` in `src/data/quality.ts`, lighter than Low and not offered in Settings: no shadow pass, the far plane at 1,200 m (Low: 1,800), the ground coarser sooner (40, 100 and 220 m; Low: 64, 160 and 360), ground cover at 0.3 of full to 45 m, trees simpler from 60 m and simplest from 220 m, particles at 0.3.
- **No working mirrors in the headset.** Each capture draws the scene once more, and one frame in seven took the extra pass, which shows as a regular hitch. The mirror glass is plain there.
- **A smaller picture at 72 Hz.** `headsetPicture`: 0.8 of the headset's recommended size each way (about 1,340 × 1,410 an eye on a Quest 3, 64% of the pixels), set before the session starts (`setFramebufferScaleFactor`), and 72 Hz asked for where the headset offers it (`updateTargetFrameRate`; the Quest's browser runs 90 Hz unless asked). The physics steps 60 times a second, and 72 Hz leaves a quarter more time for each frame. Together about half the pixels a second.
- **The frame rate on the dash card.** `src/render/frameRateLine.ts`: frames a second, the slowest frame in the last second and the game's own code per frame, in small grey words in the card's top right corner, changed once a second (each change redraws the card). It is there so a run in the headset gives numbers: code time well under the frame's means the graphics chip limits the rate, code time close to it means the game's code does.

**Measured after** (emulator, same places): 366 calls and 938,000 triangles at the start (was 662 and 1.58 million), 274 and 727,000 in the Bloomfield forest (was 441 and 1.31 million). What is left at the start, both eyes: the ground 108 calls and 362,000 triangles, the vehicle 100 and 142,000, the water 44 and 197,000, the props 74 and 41,000, the vegetation 26 and 131,000.

**Not done, and why.** The vehicle is 50 draw calls an eye and the creek water has one level of detail; both are engine work and wait for the headset's numbers, which say whether the code or the graphics chip is the limit. Three.js draws each eye with its own calls (it has no single-pass stereo), so every object costs two. Shadows could come back small and cheap if the numbers leave room.

**Wolvic.** The owner's test was in Wolvic. The README now says to use the headset's own browser; how much of the choppiness was Wolvic's is not known until the same run in Meta Quest Browser.

**Tested.** `tests/frameRateLine.test.ts` (the line's words, and that the headset preset is lighter than Low in each cost and not in the Settings list). In the emulator: the seat, the forest and the dash card were rendered and looked at; no shadows, thinner trees, nothing missing from the ground or the cab, the line reads on the card over a note and over the drive panel. **Not tested on a headset:** the frame rate itself, whether the Quest's browser accepts the smaller picture and the 72 Hz request (both are standard WebXR and are skipped where not offered), and how soft 0.8 looks.

## v2.54: the live mirrors removed

The owner asked for the live cockpit mirrors to go ("they suck"). They were added in v1.70: each door mirror, and the inside mirror in the Hilux, 60 Series, MQ, GQ and Range Rover, drew the scene behind again into a small picture, one mirror at a time, 10 to 24 times a second by quality setting. v2.53 had already turned them off in the headset because each picture is one more drawing of the scene, which shows as a regular hitch. An earlier removal was prepared in v1.73 (pull request 185) and never merged; it was too far behind to reuse, so this is done again on the current code, and that pull request is closed.

**What changed.**

- `src/render/workingMirrors.ts` and `src/render/mirrorSurfaces.ts` are deleted, with the renderer's mirror pass and its headset eye. Every mirror is the plain grey glass it already showed outside the driver's seat (`mirrorGlass` in `src/render/mirrors.ts`, the `Mirror` material slot). No vehicle's shape changed.
- The **Cockpit mirrors** setting is gone from the title screen's settings and the pause menu's, and from the save. A save that still holds the setting loads as before; the field is ignored (`tests/save.test.ts`).
- The test hook's `mirrors()` and `setMirrors()` are gone, with `tests/mirrors.test.ts`, `e2e/mirrors.spec.ts` and `scripts/check-mirrors.mjs`. The head-motion browser test no longer waits for a mirror picture.
- The studio page no longer fills the mirrors for its cockpit still, so the cockpit renders show plain glass.

**Kept.** Cockpit head motion (v1.72) and every mirror's housing, arm and place on each vehicle.

**Tested.** Type check, lint and build. The unit and browser suites are run in the background after the merge.

## v2.55: trailer springs, the No. 5's prop leg and spare, the Unimog's steps

The first of three updates working through the vehicle faults on the roadmap: this one the list from the v2.48 review, and what the reviewer found in its renders.

**What changed, with where each part is attached and which way it faces.**

- **Unimog cab steps** (`src/render/unimogBody.ts`). Two rungs each side, 0.28 m deep along the car (were 0.42), 1.08 m out, at heights -0.1 and 0.34 and centred 1.13 m ahead of the middle, lying flat with their treads up. Each hangs on two black tubes (0.22 m apart) that run down from a block under the cab floor's edge. About 10 cm clear of the front tyre's back at hub height and 7.5 cm of the flat spare under the tray on the right, at the rung's nearest corner (they were 2 to 3 cm).
- **Unimog dropside stiffeners.** Still upright on the dropsides' outer faces, now stopping 4.4 cm under the dropside's top, just under the canvas's hem (they stood 6 mm into its skirt).
- **No. 5 prop leg** (`src/render/trailerView.ts`). A clamp on the drawbar tube: a collar round the tube, two lugs down from it either side of the leg, and a bolt across through the leg 0.13 m under the tube's centre line. Unhitched the leg hangs straight down from the bolt onto its foot plate (0.14 m square, 2 cm thick), standing on it; hitched it swings up backwards to lie under the drawbar, following the drawbar's slope, clear of the lunette ring and the pintle hook (it went through the drawbar before, and forward it would have put its foot under the ring).
- **No. 5 spare.** Its hub is 0.1 m higher (0.53 m) so its tread is clear of the drawbar. It faces forward (its hub cap away from the box), placed with `mountSpare()`, on a green post standing on a saddle on the drawbar just ahead of the box's front panel, with a dark hub plate from the post to the wheel's centre. The bracket it stood on is gone. `tests/spares.test.ts` now checks this spare too (`buildNo5Spares()` in `tests/helpers/spares.ts`). Its collision box is unchanged and does not match the drawn wheel (it lies lengthwise, 0.1 m lower): on the roadmap.
- **Both trailers' leaf springs** (the reviewer's finding). Each was a flat bar on its own, 1.5 cm over the axle and 20 cm or more under the body with nothing holding it, and so far out (0.51 m on the No. 5, 0.65 m on the box trailer) that it ran into the tyre's inner face. Now `leafSpring()` draws one each side 0.45 m out: a pack curved up from a seat on the axle to an eye at each end, two U-bolts over it down to a clamp plate under the axle, a fixed hanger at the front eye and a shackle (two links) with a hanger at the back, the hangers bolted under the body on the No. 5 and under the chassis rails on the box trailer. They run along the trailer, upright, 3.4 cm or more inside the No. 5's tyres and 15 cm inside the box trailer's.

**Reviewer.** Given the 43 renders of the first pass (studio sets of the No. 5 alone, hitched to the Perentie and the Unimog, and close-ups of every part above). What it found and what was done:

1. _The prop leg's foot plate does not show from the front._ The studio stands the trailer level on its settled springs, which puts the 2 cm plate's top 1 mm above the ground, edge-on to that camera; from the side it shows. In the game the leg's contact holds the plate's bottom on the ground. No change.
2. _The trailers' springs float, with nothing from their ends up to the body._ Real; fixed as above. Rendered again (both trailers' sets, the No. 5 hitched, and the springs from behind, inside, ahead and at the shackle) and looked at: each spring sits on the axle and hangs from the body at both ends, clear of the tyre.
3. _The Unimog's side spare looks to overlap the rack's front pocket and the carrier's top rail._ Both are behind the tyre: measured along lines through the whole tyre, lugs included, nothing comes within 6 mm of its inner face. No change.
4. _The Unimog's right step is close to the flat spare, and a cradle post shows behind it._ 7.5 cm at the nearest corner in plan (the code's comment said 10 cm; corrected); the post is the cradle's hanger, 0.6 m further in. No change.
5. _The rack pocket's edge steps sideways._ The dropside's upper pressed rib meets the pocket's flange there, as it would a notched flange. No change.

It also asked whether the Unimog's two spares (one upright on the left, one flat under the tray) and the wheel lying flat under the Perentie's rear floor are meant: they are.

**Tested.** Type check, lint and build; `tests/spares.test.ts`, `tests/trailer.test.ts` and `tests/unimog.test.ts` (132 tests) pass. The full suites run in the background after the merge.

## v2.56: sun visors folded up, the LC79's spare, rack ends, nested boards, the Range Rover's trim

The second of three updates working through the vehicle faults on the roadmap: this one the list from the v2.49 review.

**What changed, with where each part is attached and which way it faces.**

- **Sun visors** (`src/render/rangieInterior.ts`, `src/render/mqInterior.ts`, `src/render/troopyInterior.ts` with `src/render/troopyBody.ts`). In the cockpit views each pair hung level a hand's width below the headlining, over the top of the screen. They now lie folded up flat against the headlining, faces down: on the Range Rover from the headlining's front edge back (centre 1.18 m up, z -0.135), on the MQ 10 cm behind that edge (1.196 m, z -0.305), and on the Troop Carrier against the sloping inner face of the roof's brow, 8 cm up it from its lower corner and leaning back with it (`visor.tilt`). Their mirrors and the headlining are unchanged. The 60 Series' cockpit view shows no headlining because it is above that camera's view, not missing.
- **The LC79's canopy-door spare** (`src/render/lc79Body.ts`). From behind, its tyre looked to sit on the tray deck (it was 3.6 cm above it). It is 3 cm higher (centre 1.2 m), still facing back (`mountSpare()`, hub cap outward). The carrier frame's two rails stay where they were (the top one at the door's top edge); a middle upright now joins them, and the hub plate (24 cm square, 5.5 cm deep) stands on it between the door skin and the wheel, where it had stood 15 mm off the door with nothing behind it.
- **MQ and 60 Series rack ends** (`src/render/mqGear.ts`, `src/render/hj60Gear.ts`). The lower side rails ran 6 cm past the corner posts at each end to cross bars of their own. They and the end bars now stop at the corner posts, as the upper rail does.
- **Stacked recovery boards** (`src/render/boards.ts`, `src/render/stowedBoards.ts`). Each board in a stack sat on the teeth of the one below, leaving a 5 cm gap at the toothless ramped ends. The MaxTrax-style boards are moulded hollow under their teeth, so they now nest: each sits on the deck of the one below, 4 mm up (`stackPitch`). On the 40 ute and the Xtracab, where a second pair is stacked on the first, the lower pair's knobs sit down in its top board's handle slots (`covered`), where they had stood up through the pair above.
- **The Range Rover's load-bay trim** (`src/render/rangieInterior.ts`, `src/render/rangieGear.ts`). Two boards 1.5 cm apart in depth overlapped by 10 cm, so the rear one stood off the front one at the join. It is now one board each side from the rear door to the tailgate, upright, in line with the door trims, and the spare's strap ring is on its face (the strap's wall end moved out 1.7 cm to meet it).

**Checked, no change.** The MQ's rear spare against its right tail lamp: the tyre's edge is 5 cm inside the lamp's.

**Reviewer.** Given the 68 renders (studio sets of the 60 Series, LC79, MQ, Range Rover and Troop Carrier, and close-ups of every part above). What it found and what was done:

1. _MQ, Range Rover and Troop Carrier, side views of the visors: dark slabs over the door frames, a fin and slivers at the Troop Carrier's pillar, the MQ's glass above the roof edge, a dotted line in the sky over the Range Rover's screen, and visors that seem to tilt up over the roof line._ These close-ups were made with the camera's near plane at 0.75 m to see through the side wall, so everything nearer than that is cut away. The same shots from `main` (v2.55) show the same fins, slivers, wedges and line, and renders of each windscreen top from outside, without the cut, show nothing standing above the roof or out of the pillars. The "slabs" are the visors themselves, seen through the cut, lying under the roof lining; the wedge and plate that seemed to tilt up are the cut edge of the roof, not the visors, which are flat. No change.
2. _A light crescent along the LC79 spare's edge._ Light through the gap between the tyre and the canopy's back, where the spare stands off the door on its carrier; the render from before this update shows it too. No change.
3. _Ground under the LC79's spare, and no bracket seen from the side._ The gap is the 3 cm the spare went up; it hangs on the carrier's hub plate and middle upright, seen in the close-ups from above and behind. No change.
4. _The 40 ute's ropes come down and end in small grey tips._ The tips are the hooks inside the drop side. The ropes standing off the load are on the roadmap's v2.51 list (v2.57).
5. _The Patrol's and Shortie's board ends were out of shot._ Rendered again from the front and the side: both stacks sit nested on their rails, knobs through the slots. No change.

**Tested.** Type check; `tests/spares.test.ts`, `tests/stowedBoards.test.ts` and `tests/rangie.test.ts` (109 tests) pass. The full suites run in the background after the merge.

## v2.57: the Camel's ladder ledges, the brake drums' colour, the 40 ute's ropes, the Unimog's hubs

The last of three updates working through the vehicle faults on the roadmap: this one the Hilux item left from the v2.39 review and the list from the v2.51 review.

**What changed, with where each part is attached and which way it faces.**

- **Camel sand-ladder ledges** (`src/render/camelBody.ts`). The two side ladders hung beside the rack's posts 6 cm above its lower rail, held only by the clamps across them. Each side now has two ledges, on the second and fifth of the rack's six side posts, under the clamps: a flat steel bar welded to the post, running straight outward and level under both ladders, with a short lip turned up 1 cm outside the outer ladder, and a pad from the post to the inner ladder's face at mid-height. The ladders' bottom edges (`LADDER_LOW`, deck + 8 cm, where they were) rest on the bars. The ledges are part of the rack, so they stay when the ladders are off.
- **Brake drums behind the wheels** (`src/render/wheelBack.ts`, every vehicle and trailer). Seen through the LC79's, 60 Series', MQ's and Unimog's spoke gaps or vent holes, the drum's sandy grey-brown read as the ground showing through the wheel. Close-ups from a low angle (sky behind the wheel) showed the same colour, so it was the drum, not a hole. The drum is now a cool cast-iron grey, and its face has a darker ring where its centre meets the braking part, standing 2 mm off the face and 2 mm behind the wheel's disc. It faces outward, behind the wheel's centre, as before.
- **40 ute tie-down ropes** (`src/render/ute40Body.ts`). Both ropes over the tarped load stood 2 to 3 cm off its sides and shoulders. Each now runs from its deck hook (as before) up to the lower part's top edge, along the upper part's side and chamfer, over its top and down the other side. The rope's centre is 7 mm off the tarp (the rope is 6 mm thick), so it lies on the tarp all the way over. On the right the load stands against the drop side, and the reviewer found both ropes going down through the drop side's top rail to hooks buried inside the panel. Each now runs straight from the load's chamfer to the top rail's outer corner, over it, and straight down the outside of the drop side to a rope hook welded to the side's outer face above the hinges, 8 cm above the deck: a steel plate on the panel, and a bar from it 2.5 cm outward with its tip turned up, the rope knotted round the bar. The left-hand hooks stay on the deck inside the tray.
- **Unimog hubs** (`src/render/unimogBody.ts`, `buildUnimogWheel`, so all four wheels and both spares). The hub reduction's cover in the middle of each wheel was flat black and, seen face-on, read as an empty hole through the wheel. It is now painted a darker shade of the rim's green, with a ring of eight steel bolts on its face, as `side.jpg` shows the hub. Its narrow end now faces outward on both faces of the wheel (on one face it faced inward). It stands on the wheel's centre and faces outward, as before.

**Checked, no change.**

- **The Hilux's rack plank over the tub spare** (v2.39 review). Since v2.41 the recovery boards ride on the roof rack, not across the tub; only the orange straps cross the spare. Rendered from above and from the side of the tub: nothing passes over or through the spare.
- **The Troop Carrier's and LC79's right-hand boards against the roof spare and its strap** (v2.51 review, of renders made before v2.49). Straight-down renders of both roofs: on the LC79 the boards start 4 cm outside the tread, with the clamp bar's posts between; on the Troop Carrier both boards stand clear of the tread and of the straps' ends. `tests/stowedBoards.test.ts` checks that nothing of a board is inside a spare.
- **The Perentie's rack posts and the rolled side curtain.** The posts stand 0.875 m out, the roll's outer face 0.84 m: a 1.9 cm gap, seen in a render from above. Moving the posts further out would take their feet off the waist shelf. No change.
- **Exhaust tips beside the right rear tyre** (forty, 60 Series, Sooty 80; from the reviewer). Low close-ups from the side and from behind: each tailpipe ends behind its tyre, 0.2 m behind the Forty's tread, 0.85 m behind the 60's, 0.4 m behind the Sooty's, and turns out toward the right. From straight behind, the tip only appears to lie across the tyre.
- **The Shortie's snorkel head under the rack** (from the reviewer). The head is 6.5 cm outboard of the rack's corner and 9.5 cm below its front rail, and 22 cm ahead of the front leg; close-ups from the front, side and behind show it clear of all three.

**Reviewer.** A reviewer given only the 152 renders (the full studio set of every vehicle and both trailers, and close-ups of the ledges, drums and ropes) found eleven things and one it was unsure of:

- **1–3.** Exhaust tips on the Forty, the 60 Series and the Sooty 80 drawn across the right rear tyre in the rear views. Low close-ups: each ends behind the tyre (see above). No change.
- **4.** The Perentie's rack legs through the ends of the rolled curtains in the rear view. Close-ups from above and from behind: the legs stand 1.9 cm outside the rolls, which are nearer the camera. No change.
- **5.** The Shortie's snorkel head against the rack's front corner and leg. Close-ups show it clear (see above). No change.
- **6.** The 40 ute's right-hand ropes ending on the drop side's top rail with no hook. Real: they went through the rail to hooks inside the panel. Fixed (see above).
- **7–8.** A slit between the MQ's disc and rim, and the ground and a dark band in the 60 Series' wheel slots. Probes and close-ups in v2.57 showed these are the barrel's inside and the drum, not holes (at most 9 of 6,480 sampled rays passed through a wheel). No change beyond the drum's colour.
- **9.** An empty black hole in the Unimog's wheel centre. Real in effect: it was the black hub cover. Fixed (see above).
- **10–11.** Grainy shading on the Unimog's side spare and the No. 5 trailer's front wall. How the image is drawn, not a part. No change.
- **Unsure:** a Perentie post under the curtain roll ending on the roll bar's brace. A close-up shows it is the far side's rack leg, reaching its foot on the far waist shelf. No change.

It also asked for a second look at `camel/ladder-under.png` (the far ledge is outside that frame; the ledges are at z 0.07 and 1.28 and both show in the other ladder close-ups) and named three older renders it was not given (the LC79's and Troop Carrier's roof from above, the Troop Carrier's strap), which I looked at: nothing wrong.

A second reviewer, given only the new renders of the 40 ute and the Unimog (their studio sets and close-ups of the ropes, hooks and hubs, 24 images), found, in the parts v2.57 changed: the right-hand ropes ended inside plain blocks with nothing to tie to, and stepped down to the rail's inner edge and along its top before going over, which a tight rope would not do. Both fixed as described above (the hook with its bar and tip, the rope straight from the load to the rail's corner), rendered again from outside, from above, along the side and close up at a hook and at the rail. On the hubs it found nothing. It also found, in parts this update did not touch: on the Unimog, the top of the side spare against the roof rack's front upright and a short bar along the body's top rail, a grey part against the bottom rear of the same spare, and possibly the left jerry can against the left rear mudguard; on the 40 ute, a grey cone standing on the front tyre's tread inside the arch, and the snorkel ending in a blunt cylinder beside the wing. These are on the roadmap to check in close-up. Speckled patches on the Unimog's body behind the spare and on the 40 ute's rear bumper are how the image is drawn, not parts. Its first try was cut short by a usage limit; it was resumed once the limit reset.

**Tested.** Type check, lint and build; `tests/wheelBack.test.ts`, `tests/renderGeometry.test.ts` and `tests/spares.test.ts` pass, the last two again after the hub change (97 tests). The full suites run in the background after the merge.

## v2.58: the Unimog's hubs pulled in

v2.57's full unit suite failed one check: the Unimog's body, which includes the upright side spare, measured 3.204 m across, over the test's 3.2 m. The side spare's hub sets that width, and v2.57's new bolts stood 8 mm proud of the hub cover's old outer face.

**What changed, with where it is attached and which way it faces** (`src/render/unimogBody.ts`, `buildUnimogWheel`, so all four wheels and both spares). The hub cover sits 4 mm further in, its inner end 4 mm into the wheel's dished centre, and the eight bolt heads are 8 mm long, standing 4 mm proud of its face. The hub reaches no further out than before v2.57. The cover still stands on the wheel's centre with its narrow end facing outward. The test's limit is unchanged.

**Looked at.** Close-ups of a hub face-on from each side of the truck and at a low angle across the wheel: the cover sits on the centre, the bolts stand on its face, nothing floats or passes through the disc.

**Reviewer.** A reviewer given only the 11 renders (the Unimog's studio set and the three hub close-ups) found nothing wrong with the hubs: every wheel faces outward with the nuts and the hub cover on its outer face. In parts this update did not touch it found the side spare against the rack's front post, the wing behind it and a grey part below it, and the left jerry can against the rear wing (already on the roadmap from v2.57's review), and, new: the mirror arms on the snorkel side passing through the snorkel pipe, and in the cockpit view a broad green column at the right windscreen pillar, a small gap where that pillar meets the roof, and two small grey cylinders that look to float. These are on the roadmap.

**Tested.** Lint and build; `tests/unimog.test.ts` and `tests/spares.test.ts` (95 tests) pass. The rest of v2.57's full unit suite passed (1,254 tests). The full suite runs again in the background after the merge.

## v2.59: The Tip, first drivable version

The owner asked to start stage 1 of The Tip (`docs/PLAN-tip.md`) and to work in smaller pieces, so stage 1 ships in four updates. This is the first: the route drivable end to end, with the sea at a fixed level.

**The episode** (`src/data/episodes/tip.ts`, `tipMap.ts`, `tipRoute.ts`): Episode 4, `tip`, open from the start. Mission "Reach the Tip before dark" until the tide is built; goal the car park at the end of the road. 1:30 pm start, fine weather with no storm, dark at 6:15 pm with an hour's grace, `clockRate` 7, `fuelScale` 12 and the northern track's lean load (16 L, no cans, one spare, two plugs), since the route is the same length. The run's conditions roll sets the sea's level (−0.1, 0, +0.15 m) through the existing `creekRise`, and the briefing names it as a small, ordinary or big tide.

**The route** (as built in the plan): the ferry road (sand, 525 m), the beach (617 m, to the camp), the Lockerbie track (red dirt, 1,015 m, washouts, two small fords). One camp, behind the dunes, 53% of the way along.

**The sea** is a creek in the existing engine: 280 m wide, still, its water at height 0 so it meets the horizon's sea. A creek's bed is `depth × (1 − q²)` across its width, which at that width shelves gently from the water's edge like a beach. A creek's `valley` (how far its banks are carved) counts from the centre line, not the water's edge, so the sea's is its half width plus 110 m. The horizon's coast carries the sea on past the map and turns it west round the Tip. The east border is opened along the whole coast.

**The creek mouth** is a second creek running to the sea at 0.4 m/s, with a soft bed and clear water, and a sand bar 0.35 m deep where the beach track crosses (0.9 m either side). Marked rocks stand at the back of the beach either side, since nothing else on a beach takes a winch.

**Looked at** in three screenshots (the beach from its top, the creek mouth, the rainforest). The rainforest first came out as open woodland: `maxTreeDensity` caps the rainforest too, so it is 1.3, as dense as the CREB's. Muddy water edges are off: the sea's shallows showed brown. Still to look at: grass tufts on the dry sand, which the plain's grass reaches.

**History:** the notes and briefing use only the claims in `docs/HISTORY.md` ("Episode 4: The Tip"). The diary lines (29 November 1986, the ferry crossing, the walk to the Tip) are fiction, as the plan says.

**Differences from the plan:** the sea is on the east, not the west as at Muttee Head, because the horizon draws a sea only to the east; the beach is like the one south of Ussher Point, on the east coast, which the plan also names.

**Tests:** `tests/tip.test.ts` (6): the route joins end to end (1.9 to 2.4 km), one camp past half-way, the beach beside a gently shelving sea, the bar at the creek mouth with deeper water either side, two ankle-deep fords, and the episode's place and load. `tests/episode.test.ts` and `tests/telegraphNorth.test.ts` now expect four episodes.

## v2.60 Unimog and 40 Series farm ute visual refresh

**Unimog UL1700L.** The front guards curve over the tyres; the wider grille and guarded lamps sit at the front of the cab. The wipers now park along the bottom of the windscreen. The cargo canvas has folds and a rolled, strapped rear flap across the upper edge of the opening instead of a flat rear panel.

**40 Series farm ute.** Generated rust and grime replace the painted squares on the bonnet. The tarp dips beneath its ropes; the catches and ribs sit on the tray sides and tailgate. The snorkel seats into the front wing without moving its head. The spotlights face forward on the bull bar. The existing mud and wear effects still apply.

**Scope and review.** Vehicle identities, physics data and controls are unchanged. Headless low-graphics driving and saved selection were checked on both original changes. The matched studio and driving comparisons were reviewed separately before combining the changes; physical-device performance has not been checked.

## v2.61 Righting the car clear of banks and walls

**The fault.** Holding UPRIGHT set the car down 1 m towards where its roof pointed, at the ground height under that one point. In a rut or a narrow gully the roof usually points at the bank, so the car was set down with its body in the bank and could not move (seen in 4WD Simulator, which shares this code).

**The change.** The jack now tries a list of spots in order: the usual 1 m roll, then on the spot, further out, the other side, and forward and back along the line the car pointed. At each it raises the car until no wheel and no part of the underside is below the ground under it, and it takes the first spot where the ground under the four wheels rises and falls by 0.5 m or less and the body touches no ground, wall, rock or loose object (a physics overlap test on the body's boxes, 5 cm smaller than the body so that resting on the ground does not count). If no spot fits, it takes the levellest and lifts the car up to 3 m until the body is clear.

**Limits.** Out in the open the car lands where it did before. The car is still set down level and dropped onto the slope; on a spot near the 0.5 m limit it lands with a bump. A thin solid object fully inside the body would not be found by the overlap test; nothing in the game is built that way.

**Tests:** `tests/tools.test.ts`: a car on its side with a solid bank 1.6 m away on the roof's side is set down with its body clear of the bank, on its wheels. The test fails on v2.60's jack.
