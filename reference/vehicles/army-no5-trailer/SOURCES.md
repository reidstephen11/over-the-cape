# Australian Army No. 5 trailer

Game id: `no5` (`no5Trailer` in `src/data/trailers.ts`, drawn by `buildNo5` in `src/render/trailerView.ts`).

**What to match.** Trailer, Cargo, ½ tonne, No. 5: the Army's steel box trailer on one axle, built for towing behind all its Land Rovers from the mid-1960s and still towed behind the Perentie. A deep box with a rolled lip round the top, pressed ribs and rope hooks on the sides, the wheel arches inside the box so the wheels tuck under its edges, a fixed rear panel with two round red reflectors, lamps in the bottom corners and the plate between them, and a single-tube drawbar to a lunette ring for the pintle hook, with a prop leg that swings up and, on the later trailers, a spare wheel standing on the drawbar. Flat Army green. Leave out camper conversions, tents, extra boxes and tarps: the game draws it bare.

## Figures

The overall and inside dimensions and the payload are from Stephen Stansfield's guide as quoted on REMLR's No. 5 page ([remlr.com/trailer-no5.html](https://www.remlr.com/trailer-no5.html)) and repeated on its forum ([No. 5 trailer dimensions](https://remlr.com/forum/index.php?topic=1187.0)). REMLR's pages refused automated access (a bot check), so these were read from search results quoting them, not from the page itself. The tare is one owner's weighbridge figure when registering one ([Registration of Army No 5 ½ tonne Cargo Trailer](https://remlr.com/forum/index.php?topic=1220.0)); the same thread notes it has no brakes.

|                    | Published                                      | In the current model                                                             |
| ------------------ | ---------------------------------------------- | -------------------------------------------------------------------------------- |
| Length             | 3,180 mm overall (one owner measured 3.05 m)   | 3.19 m, ring centre (`coupling.z` −2.35) to the back of the box (0.835)          |
| Width              | 1,550 mm overall                               | 1.55 m over the lip (±0.775, since v1.22) and 1.43 m over the tyres (±0.715)     |
| Inside the box     | 1,850 × 1,320 mm, 475 mm deep                  | 1.85 × 1.32 m, 0.475 m deep (`bed`)                                              |
| Between the arches | about 980 mm (an owner's measurement)          | 0.98 m (`arch` inner faces at ±0.49)                                             |
| Track              | not published                                  | 1.24 m: the wheels sit under the box between the arches, as the rear photo shows |
| Tyres              | not published; the game uses 7.50-16 bar tyres | 0.76 m across                                                                    |
| Tare               | 360 kg (one owner's weighbridge)               | 360 kg                                                                           |
| Payload            | 500 kg ("general cargo … up to 500 kg")        | 500 kg                                                                           |
| Floor height       | not published                                  | about 0.79 m above the ground, empty                                             |

**Check these first.** The overall width matches since v1.22: the lip stands 85 mm out past the box's sides. (v1.22 also moved the hubs 40 mm out each side; v1.26 put them back, because the wider track stopped the loaded trailer tipping in the hard turn across a slope it is meant to go over in. The published figure does not say how much of the 1,550 mm is lip.) The floor height and the tyre size are judged from the photographs (the tyre's top meets the channel along the bottom of the box). How the prop leg folds, and the spare wheel's bracket, are guesses from one photograph of an upturned trailer. Since v2.48 the safety chains hang slack from the drawbar to eyes on the ring's mount, and the lamp lead is clipped along the drawbar to a parked plug.

## Gaps

No photograph in this folder: none with a licence that allows it in a public repository was found. Wikimedia Commons has no picture of a No. 5 (searched in October 2026: military trailers, vehicles of the Australian Army, Land Rover trailer, Vietnam-era Australian War Memorial pictures). No side-on view, no front view and no drawing.

## Photographs looked at, not kept

The owner found these on the web and supplied them in the session that built the model. Their sources and licences are not known, so they are not committed. Each was compared with the studio renders.

| Angle                     | What it shows                                                                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| rear three-quarter, left  | A No. 5 in Disruptive Pattern camouflage with a matching tarp: the ribbed side, the channel along its bottom, rope hooks, the wheel under the box's edge on a bar tyre, the drawbar's front end. |
| rear, upturned            | A later No. 5 on its side behind a Perentie on a dirt road: the spare wheel on the drawbar, the prop leg, lamps and reflectors on the back, the underside, the safety chains.                    |
| rear                      | An older No. 5 in plain olive: the fixed rear panel with two vertical ribs, two round red reflectors, lamps at the bottom corners, the plate between them, the rolled lip.                       |
| front three-quarter, left | A No. 5 in a museum with a tarp: the single-tube drawbar with the lunette ring and its lead, the prop leg standing, the front panel's ribs, a bar tyre under the box.                            |
