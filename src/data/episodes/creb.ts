import type { EpisodeDef } from '../episodes';
import { crebSurprises } from './crebSurprises';
import { crebSideTrips } from './crebSideTrips';
import { crebStorm } from './crebWeather';

/**
 * Episode 1, the CREB Track. History is kept to what the sources in docs/HISTORY.md say;
 * the map shortens the distances (src/data/episodes/crebMap.ts).
 */
export const crebEpisode: EpisodeDef = {
  id: 'creb',
  number: 1,
  title: 'The CREB Track',
  route: 'Daintree Village to the Lions Den Hotel',
  mapId: 'creb',
  mission: 'Reach the Lions Den Hotel before dark',
  goal: 'lions-den',
  // June, soon after the track reopens. How wet it is found is rolled per run from the run's
  // seed (src/data/trackConditions.ts); `weather` and `storm` here are the just-reopened day.
  startHour: 12.5,
  weather: 'wet',
  // A storm comes through in the afternoon (src/data/episodes/crebWeather.ts).
  storm: crebStorm,
  deadline: {
    hour: 18.25,
    label: 'Dark at 6:15 pm',
    graceHours: 1.75,
    graceNote: 'Dark. Keep going on the headlights: reach the Lions Den by 8 pm',
  },
  // Game seconds per real second. The afternoon is 5¾ hours, so this leaves time to stop
  // and winch. Getting stuck or swept is what fails the day, not the clock.
  clockRate: 4.5,
  // The map is about 6.6 km of the real trip's 100-odd km. Scaled so a clean run finishes
  // on the fuel in the tank; the jerry can is there for a recovery, not the plan.
  fuelScale: 6,
  loadout: { fuel: 50, jerryCans: 1, spares: 2, plugs: 3 },
  // After the wet, dead trees come down and cuttings shed rocks: where, each run decides.
  surprises: crebSurprises,
  sideTrips: crebSideTrips,
  timedSections: ['big-red', 'bobs-hill', 'concrete-descent'],
  traffic: [
    { track: 'creb-ridge', name: 'A Troopy', look: 'troopy' },
    { track: 'range-top', name: 'A HiLux', look: 'hilux' },
  ],
  stranded: [
    {
      id: 'ridge-patrol',
      name: 'Bogged Patrol',
      look: 'patrol',
      track: 'creb-ridge',
      at: 0.6,
      side: 'right',
      off: 8,
      sink: 0.3,
      freeAfter: 5,
      breakout: 2500,
      drag: 2000,
      reward: { jerryCans: 1 },
      freed: {
        title: 'The Patrol',
        text: '“Thanks, mate. Went wide round a puddle and slid straight in. Here, take a can of diesel: we’ve got more than we need to get back to Cooktown.”',
      },
    },
    {
      id: 'donovans-cruiser',
      name: 'Bogged LandCruiser',
      look: 'lc79',
      track: 'donovans-creek',
      at: 0.4,
      side: 'left',
      off: 8,
      sink: 0.35,
      freeAfter: 5,
      breakout: 3000,
      drag: 2200,
      reward: { plugs: 2 },
      freed: {
        title: 'The LandCruiser',
        text: '“Been here since lunch waiting for someone to come along. Have a couple of tyre plugs: the rocks down the concrete will chew your tyres.”',
      },
    },
  ],
  briefing: [
    'Optional side trips: return a lost logbook from the old line camp to Wujal Wujal, follow an old survey sketch beyond the linesman’s hut, or fill a scrapbook at the falls and lookout. Pause → Trip journal has directions and rewards. Stop at each task for three seconds; the afternoon clock keeps running.',
    'The CREB Track runs north from the Daintree River through World Heritage rainforest to Wujal Wujal on the Bloomfield River. The Cairns Regional Electricity Board — the CREB — cut it as the service track for the power line to Cooktown. The line has since moved further inland, and the track is left to four-wheel drives.',
    'It only opens once the wet season is over and the damage has been repaired, and heavy rain can close it again. How you find it depends on the day: dried out hard, just reopened and greasy, or still letting go of the wet.',
    'The road out of the village is an orientation over a spur of the range. The signs take the controls one at a time: low range on the ramp up onto a bench, precision crawl over the band of rock on it, the diff locks on the pinch to the top, then the winch in the bog in the hollow before the river. After that the track stops being a lesson.',
    'Storms are forecast from about 3 pm. Once the rain sets in the clay gets greasier and the creeks rise and run faster the longer it rains. There is time to winch out of a bog. What ends the day is getting stuck for good, or stopping in a crossing and being swept. A clean run finishes on the fuel in the tank.',
    'Cross the Daintree River, climb the range on the old powerline track, come down to the Bloomfield River at Wujal Wujal and follow the Bloomfield Track north to the Lions Den Hotel. Get there before dark.',
  ],
  notes: {
    'last-pole-clearing': {
      title: 'Last pole clearing',
      text: 'Beyond the hut the old line runs into a small clearing. A leaning pole still carries three empty insulators, but the wire is long gone. Mark the sketch at the survey board, then return it to the box at the hut. There is room to turn round here.',
    },
    'daintree-village': {
      title: 'Daintree Village',
      text: 'George Elphinstone Dalrymple named the Daintree River in December 1873, after the geologist Richard Daintree, who never came here. Dalrymple reported stands of red cedar, and timber cutters followed, floating logs down the river to the coast. By 1888 the cedar was nearly gone and the trade had collapsed. The village grew up as the cutters’ base.',
    },
    'daintree-crossing': {
      title: 'Daintree River crossing',
      text: 'The river is wide here and can be a metre deep in the middle. A gravel bar keeps the water shallower, and it does not run the shortest way across. Stop on the bank and read the water: where it is pale and broken the bar lies just under it; where it is dark and smooth it is deep. After the wet the bar is strewn with boulders and scoured into holes, which show as dark patches in the pale water, so weave a line between them and take it slowly. Wheel lines go down to the water and come out again on the far bank. Saltwater crocodiles live in this river, so don’t get out to walk the crossing.',
    },
    'orient-low-range': {
      title: 'Low range',
      instruction: 'range',
      text: 'Low range multiplies the gearing so the engine can creep instead of stalling. This first ramp is the place to learn it: high range spins the wheels on the wet clay. Come at it straight, in low range, and let it pull.',
    },
    'orient-lockers': {
      title: 'Diff locks',
      instruction: 'locks',
      text: 'They only engage below a walking pace. An open diff sends the drive to the wheel that slips; locked, both wheels on the axle have to turn together. This pinch needs both.',
    },
    'orient-crawl': {
      title: 'Precision crawl',
      instruction: 'precision',
      text: 'Crawl holds a walking pace: hold the throttle and it creeps, let go and it stops. Walk the wheels up the step. Come at it in high range and you bang the lip.',
    },
    'orient-winch': {
      title: 'The winch',
      instruction: 'winch',
      text: 'The bog is across the road. A tree stands at either end. The same winch pulls a fallen tree aside later on the range.',
    },
    'big-red': {
      title: 'Big Red',
      text: 'The hardest climb on the CREB: red clay that turns to grease in the wet. Low range, both lockers, precision crawl, and keep the wheels on the crown. It is worn deep into the hill: drift onto the left bank and the belly grounds. Marked rocks stand just right of the track, ahead of each pinch, so the winch pulls you up if you stop. The west line is longer, with a bog and a pinch as steep as this face.',
    },
    'paddock-creeks': {
      title: 'Paddock creeks',
      text: 'Creeks come down off the range across the paddocks and cut their beds below the flats. The road drops into the water and climbs out up a wet bank. The north creek’s entry and exit are deep sticky mud right across the track: low range, both lockers, and keep moving. A marked rock stands on the far bank if you bog.',
    },
    'ridge-washout': {
      title: 'Washout',
      text: 'Water running off the range in the wet has cut a channel across the track, too wide and deep to drive straight over. Come at it on an angle in low range and crawl, so one wheel drops in at a time while the other three carry the car. If a wheel sticks in the bottom, lay the recovery boards against the tyres and climb out on them. Once you are well past, Recall recovery boards in the tool menu puts them back on the car.',
    },
    'rossville-pinch': {
      title: 'Rossville pinch',
      text: 'The road goes straight over the knoll rather than round it, and the wet has washed the gravel off the steep side, leaving bare red clay. Low range, both lockers and a steady crawl. Stop on it and you may not get going again.',
    },
    'helenvale-granite': {
      title: 'Granite pinch',
      text: 'Granite from the country round Black Mountain comes up through the road here in ledges, with rocks on the treads under one wheel and then the other. Crawl it with both lockers and pick the line; rushed, the tyres go on the rock.',
    },
    'roaring-meg-ledge': {
      title: 'Rock ledge',
      text: 'About a metre of rock across the climb, broken into three ledges with a lip to each. Low range, both lockers and a slow crawl walk the wheels up them, one wheel at a time. Open diffs will not do it, and spinning on the rock cuts the tyres.',
    },
    'range-sideling': {
      title: 'Sideling',
      text: 'The track sidles round the hill here, leaning out towards the drop. Taken fast on wet clay, the car slides down towards the edge. Crawl across, keep to the high side and never turn downhill.',
    },
    'bloomfield-creeks': {
      title: 'Creek crossings',
      text: 'After the wet, creeks off the hills run fast across the Bloomfield Track. Slow to a crawl before the water and keep moving once you are in it: stop in the current and it pushes the car downstream, into the scour hole below the ford. At the middle creek the water is clear enough to see it: the ford is pale and broken, and the hole is the dark, smooth patch just below it.',
    },
    'ridge-bog': {
      title: 'Bog in the saddle',
      text: 'The track drops into a hollow the rain drains into and can’t get out of: deep, sticky mud under the water, across the road. The winch is the way through. The chicken track round the west side stays out of the mud, then climbs back up off-camber over a ledge: longer, and not the easy way.',
    },
    'bobs-hill': {
      title: 'Bob’s Hill',
      text: 'About halfway along the CREB, and to many drivers the hardest part of it: steep, rutted and rocky. Spinning the wheels on rock can cut a tyre, so creep up in low range.',
    },
    'line-camp': {
      title: 'Old line camp',
      text: 'A rough hut off the ridge, left from the days when this track served the power line to Cooktown. Someone has left a tin of tyre plugs on a crate by the door: pull up beside it to load them.',
    },
    'linesmans-hut': {
      title: 'Linesman’s hut',
      text: 'Old poles lean in the scrub down this flank, without their wires, and the track follows them to a hut. There’s a full jerry can on a crate by the door. The climb back up to the main track is greasy clay: low range.',
    },
    'creb-lookout': {
      title: 'The range lookout',
      text: 'In 1983 the council began bulldozing a road through the rainforest from Cape Tribulation to Bloomfield. Protesters blockaded the work that December and again in 1984. The road was finished, but the fight drew the country’s attention, and in 1988 the rainforests of the Wet Tropics were inscribed on the World Heritage list, ending commercial logging in them.',
    },
    'the-concrete': {
      title: 'The concrete',
      text: 'The long descent towards Wujal Wujal is so steep that its worst pinches are concreted, with grooves cut across them for grip. Low range, first gear, and let the engine hold you back.',
    },
    'steep-shortcut': {
      title: 'Steep shortcut',
      text: 'Where the concrete swings west, a rough line runs straight down the spur over rock ledges. It saves time, but go down it in low range at a crawl: drop off a ledge too fast and the rock can cut a tyre.',
    },
    'donovans-crossing': {
      title: 'Donovan’s Creek',
      text: 'The last creeks on the CREB run crystal clear over rock. Check the depth and the far bank before you drive in.',
    },
    'bloomfield-camp': {
      title: 'Wujal Wujal',
      text: 'The Lutheran Church set up a mission on the Bloomfield River in 1886, and the Kuku Nyungkal people still living on their country were moved onto it. In 1979 Kuku Yalanji people began to resettle here, and the place took the name Wujal Wujal.',
    },
    'bloomfield-bridge': {
      title: 'Bloomfield River bridge',
      text: 'The wet has pulled boards out of the deck. Crawl it, and keep your wheels on the timber you can see: a hole on the right, then the left, then a gap down the middle you straddle. Off the boards is a drop into the river. Restart from the camp if you go in.',
    },
    'wujal-falls': {
      title: 'Wujal Wujal Falls',
      text: 'Wujal Wujal is usually translated as “many falls”. Upstream of the community the Bloomfield River drops about 40 metres over the falls. They are a sacred women’s place for the community: look from the track and leave the water alone.',
    },
    'little-annan': {
      title: 'Little Annan River',
      text: 'The road fords the river where it is deepest and fastest. Downstream, where it widens, a gravel bar keeps the water about half as deep: a longer way round along the south bank, but a safer one when the river is up. You can see the difference from the bank: the water at the road’s ford is dark and smooth, and over the bar it is pale and broken. Rain muddies the river as it rises, and then there is less to see.',
    },
    'knoll-top': {
      title: 'Knoll play area',
      text: 'Before the river, a track loops round the knoll east of the village road, with lines up and down every face to warm up on. Up: the rock climb or the switchbacks. Down: the drop or the steep descent. Round the west flank: the side slope. On the flat: the axle twisters and the bog trench. Every line comes back to the loop, and the loop comes out at the river crossing.',
    },
    'knoll-rock-climb': {
      title: 'Rock climb',
      text: 'Rock from the loop to the summit, boulders banked either side. Broken granite at the foot, then a staircase of ledges, a slab that tips you to the left, and a V-notch between two whalebacks where the wheels ride the rock. Above it the pitch steepens to near 28° over ledges half a metre high, split so one front wheel climbs before the other, and one full-width ledge below the top. Low range, both lockers, precision crawl, and let each wheel walk up. A marked rock at the top is there to winch to.',
    },
    'knoll-switchbacks': {
      title: 'Switchbacks',
      text: 'Four legs across the east face, joined by hairpins too tight for one sweep in a long vehicle. The hairpins are where it climbs. Swing wide, use full lock, and back up for a second go rather than run a wheel off the edge.',
    },
    'knoll-side-slope': {
      title: 'Side slope',
      text: 'Round the west flank the track leans you out towards the knoll, more than 20° for sixty metres. Crawl, steer smoothly and never turn downhill. If it feels like going over, stop and back out the way you came. It comes down to the loop by the river.',
    },
    'knoll-drop': {
      title: 'The drop',
      text: 'Off the summit to the north-west, a steep run down the face ends at a lip of rock with a near-vertical bank below it, about three metres in all, and a mud hole at the bottom. Low range first, wheels dead straight, crawl over the lip and let the nose drop. It is not a way up.',
    },
    'knoll-steep-descent': {
      title: 'Steep descent',
      text: 'Straight down the north face, past 30° at the top, through ruts the rain has cut. Low range first gear and crawl hold you back. Straddle the ruts and keep off the brakes: locked wheels slide on wet clay.',
    },
    'knoll-axle-twisters': {
      title: 'Axle twisters',
      text: 'Holes dug under alternate wheels, each with a mound beside it under the other, so a front wheel and the opposite rear lift off. An open diff spins the wheel in the air. Lock the rear, or both, and crawl.',
    },
    'knoll-bog-trench': {
      title: 'Bog trench',
      text: 'A long bog sunk between clay walls higher than the bonnet. Once you are in there is no way round and no way out but along it. Lock both, pick a gear and keep moving; if it stops you, the winch reaches the trees on the bank.',
    },
  },
  wrapUp: [
    'You made the Lions Den. The hotel was built in 1875 beside the junction of Mungumby Creek and the Little Annan River, for the tin and gold miners working the country round the Annan. It stayed in the same family until 1964.',
    'In December 2023 floodwater from the Annan rose more than three metres inside the hotel. It was rebuilt and reopened five months later.',
  ],
  failures: {
    time: 'Eight o’clock and still short of the Lions Den. The CREB is no place to be finding the track at night.',
    fuel: 'Out of fuel, with no jerry cans left.',
    tyre: 'A tyre is flat and there’s nothing left to fix it with.',
    engine: 'The engine is wrecked.',
    swept: 'The current took the vehicle.',
  },
};
