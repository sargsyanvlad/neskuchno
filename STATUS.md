# Neskuchno - STATUS

Updated at every milestone. "Bench" means: against `bench/mock_cluster.js` (a mock of the cluster-render socket), in the mgu kit's stub head unit, or in a
software WebGL renderer (Chrome / SwiftShader) that draws the app's real GLSL. **What has run on the car:** 0.2.0 once (it blanked the whole cluster about 1.5 s
after its layers appeared) and 0.2.1 once, parked, for about 18 s (Dec 1 2026, the owner's video and photo: it did **not** blank the cluster). Nothing longer, nothing
while driving, and **0.3.0 / 0.4.0 / 0.5.0 / 0.6.0 / 0.7.0 / 0.8.0 have not run on the car at all**.
**0.9.0 ran on the car** (Dec 6 2026, the owner's photo, standing in D; how long is not known): the build of Dec 5, before ID8 SPORT's redraw. The photo shows
ID8 SPORT in the car's Comfort (the tiled arrow with the car, `D1`, 0 km/h, the rev bar 0-7, range 580 km, 10.6 l/100km, now playing, coolant 83 °C, oil 91 °C,
the tyres 2.0 / 2.4 / 2.7 / 2.2 bar) and BMW's bottom strip whole (580 km, 12:11, COMFORT D, -2.5 °C); the cluster was **not** blanked at that moment.
The redraw of Dec 6 did not reach the car: it was merged with the version left at 0.9.0, and mgu Store did not bring it. **0.9.1** is the same code with the version raised.

Dec 7 2026, **what the car showed** (the owner's photos and one log page, the build of 0.9.6 or 0.9.7: the log did not say which; parked, in P then D):
- **M ran on the car**, its first run: the cluster not blanked; the log: 14 layers + 48 text (62), fail-safes 0, pop-ups 0, rss 113 MB. Every reading there: the
  tyres' pressures and **temperatures** (1.9 / 2.4 / 2.6 / 2.1 bar, 5 / 5 / 5 / 8 °C at +8 °C outside: the raw - 40 scaling looks right), coolant 58 °C, oil
  63 °C, `1D`, 0 km/h, now playing in Cyrillic, `LIMIT 5450 COLD OIL`, the warm-up line (9 then 7 minutes left about 1.5 minutes apart).
- **The BC button reaches the app** (de.bmw.body.Light): `BC presses 5` in the health line; M's right wing was on its now playing page.
- **The drive mode comes as a word: `COMFORT`.** The tables knew numbers only, so the label showed a dash and AUTO kept the manual look. Fixed in 0.9.8.
- The gearbox oil is not sent (`gearbox oil --`); the engine torque is (-2 Nm at idle in P).
- **BMW's CarPlay turn box** ("↱ 50 m" with the CarPlay mark, top centre) showed on the factory cluster after Hide and **not over Neskuchno**. cluster-render's
  guide hold covers only the `map` target, so the KOMBI either keeps the box under the panel or takes it off screen while the panel shows: 0.9.8 logs its slot.
- BMW's oil `COLD` word at the bottom right is half under the panel (its lower half shows below y 652); it goes when the oil is warm.

Dec 7 2026, evening, **what the car showed with 0.9.8** (the owner's two photos of the Log view, screens 6 and 7 of 15, export of 30 codes; times UTC):
- Only the left column was photographed, not the codes; and **0.9.8's codes could not have been read**: in the kit's full layout the car shows only x 12-1588,
  y 38-520 of the 1600 x 520 page (`kit/runtime/display.js` FULL.src; the photos show the title `Log as QR codes` cut by the header), and the codes started at
  y 2, so their top finder patterns were under the header. On the bench, with the car's geometry (scale 1.165, the header, the screen's edge): 0 of 2 read.
- The left column cuts each line at 46 characters, so the lines the CarPlay check needs were cut: `KOMBI slots shown: 0x101: 0x1000…` (while the panel showed,
  the first shown slot is 0x101, which cluster-render's README does not name; the map is 0x100). The rest, and whether 0x103 / 0x105 show, is in the codes.
- **The vehicle state comes by name** and is read right: the switch-off (12) dropped the layers (`FAIL-SAFE: the car is switching off`), then `WOHNEN`,
  `STANDFUNKTIONEN_...`, and on the switch-on (8) `no new layer until Show`.
- **The car sends DisplayDataServer** (`assist DisplayDataServer: {"ldmS…`, cut): the values and their decoding are still to be read.

Jan 1 2027 (0.25.1, on the bench only): **shown by itself later, the layers in turn** (the owner: "yes, do 0.25.1", after the KOMBI restarted under 0.25.0, below)
- **What the car showed with 0.25.0** (the owner's words, three photos of a fault scanner and one of the Log's key lines; WHITE chosen, `Show by itself` on):
  - First: the owner got in and the cluster was black at once. `autoShow` stayed on, so Neskuchno saw no loss then; whether BMW's strip at the bottom showed is not known.
  - The next time WHITE was on already, went off while running and **the whole cluster restarted**. The log: 21:47:56 `target panel unavailable: display service not
    available`, about 70 s after the Show; every layer dropped, `autoShow` turned off at 21:48:07, as 0.17.1 made it. The stored faults read a minute later: KOMBI
    E10603 (its Ethernet link was reset), the head unit's E1C600 and E1C602 (poor signal on its Ethernet link), among others.
  - **The cause is not known.** The same fault and the same kind of drop are reported for this generation without Neskuchno too (a map on the cluster, 10 s to 2 min after
    it came on). WHITE is not heavy by our measures: about 70 messages a second while driving (M 38, POKER 109), its drawing cost that of M. What did stand out: the
    automatic Show came 4 s after ignition on, while the KOMBI itself may still be starting, and all 16 shaders (some 42 000 tokens) went to it at once; cluster-render's
    README: the KOMBI compiles new shaders inside one pass of its renderer, and a pass of 1.2 s restarts the cluster. 0.25.1 takes both out. **It is not a proven fix.**
- **The automatic Show waits for the engine:** 30 s after it has started (400 rpm or more, in a vehicle state that lets a layer be made), not 3 s after ignition on. Ignition
  on alone never shows; an engine stopped by Auto Start/Stop meanwhile does not start the count anew. No rpm from the car: no automatic Show. The setting's words say it.
- **No layer before the KOMBI's display has been up 30 s**, whoever pressed Show: cluster-render's status text says for how long (`dcsm: Dcsm2 available for 12 s`). Until then
  the page says `Waiting for the cluster's display (up 12 s, 30 s needed)`. A service that does not say it: the panel target's state decides.
- **The layers come in turn.** First those of the look shown, one shader at most every 0.25 s and not before the display shows the one before, then its words; all of it see-through
  over BMW's own cluster until the look is whole, then it comes at once with the start-up animation: 2 to 3.3 s after the first layer on the bench. The other looks' layers one
  every half second after that, all there after 8 to 9.3 s. Another look picked meanwhile has its own first. While the panel is not ours (a pop-up of BMW's) nothing more is sent.
- **The KOMBI's display gone is also seen in its up time:** it fell, or is not there any more, though no event said so: every layer dropped, the automatic Show off, as 0.17.1.
- A fail-safe now writes down what was on the cluster: the look, the layers made, the frames and messages so far, how long the display had been up, the signals.
- ID8 SPORT's drive mode word had a text layer that began 29 px left of the panel (since 0.20.0). The bench refused it when ID8 SPORT was the first look shown; cluster-render's
  source takes it. Now 232 px wide round the same middle: the word stands where it stood.
- **The looks draw as in 0.25.0:** every number of its 113 scenes and 112 mid-change ones is the same but for that one layer's box; no shader changed. No new layer or signal.
- **Also shown on the car:** 0.24.0 (Dec 29 2026, the owner: "checked it on the car, everything works as it should"; no photo or log).
- **Not seen on this car:** test plan step 46.

Dec 29 2026 (0.25.0, on the bench only; on the car Jan 1 2027: above): **WHITE, a new look after the owner's three photos** (the owner: "make a new cluster", with photos of a white-faced
M cluster: whole by day, its rev counter close up, its red state). By hand only; needs the service's text layers (without them M shows).
- **Two round white dials with needles.** Left: the speed, 0 to 120 by 20, then by 30 to 270. Right: the rpm, 0 to 8, amber over the last 1000 rpm before the
  predicted limit and red from it (both move with the limit: lower on cold oil), the rim slotted at every 500 rpm. In each foot a small gauge: the fuel (E, 1/2, F)
  on the left, the oil 70 to 170 on the right. The gear on a silver plate (`D`, `S4`, `M4`), the drive mode's name in the right disc, READY / OFF in place of
  RPM x 1000. The rev counter's numerals from the predicted limit red, as on the photos.
- **Between the dials:** the speed in numbers, the speed limit sign and the lane keeping left of it, the cruise control right of it; the widget, BC turning its
  pages: a white car from above with the four tyres' pressures and temperatures, the trip, now playing, the consumption now; M's road under it, or, during a
  route, the next turn in the road's place. In the bottom corners the coolant and the oil in numbers over thin bars.
- **Its colours.** By day white faces, grey discs, blue needles (the first photo). In the car's Sport and Sport+ black discs with a red glow, red rims, violet
  needles (the third). By night the discs black, the rims white, the needles blue.
- **Our own choices, not the photos':** the speedometer ends at 270 (the photos' go on to 300 and 360), the rev counter at 8, as M's (theirs at 7 and 9); a state
  for the night apart from Sport. **Not drawn:** the badges and plates (BMW's marks), the G-force, the battery (no signal is read), the clock, the outside temperature and the range
  (BMW's strip shows them), the odometer (no signal), green tyre marks (no tyre status is read: SAFETY.md rule 3).
- **BMW's own lamps stay free, its messages come on our card** as in every look; the white line over BMW's strip goes while a card shows.
- **Layers: still 64 of 64.** `faces` is new, for the dials and POKER's cards (`temps` had them until now); `temps` is made only without text layers, as `read` and
  `gear`. The needles are a part of `msg`, the one layer over the numerals (which are text layers), under BMW's message on it. The white car is ID8 SPORT's (`info`) in
  white, the icons `assist`'s, the road `bg`'s, the stripes between the dials and the line over BMW's strip `isgauge`'s. The largest shader is `assist`, 2963
  tokens of the 3000 we allow; `faces` has 2813.
- **A change from WHITE** to another look takes its white faces, needles and icons away in the first quarter of the change: the next look's light words would
  stand on white for half a second otherwise.
- **No new signal.** A value that is not there: a dash, no needle, an empty bar.
- The app page's picker: nine looks, the status card one place. Its words are shorter for it: a fail-safe says its reason and `Press Show to try again.`, whole, in
  up to four lines; while Neskuchno shows, only what is not as it should be, and the signals under it.
- **The other looks** draw as in 0.24.0: all their 100 scenes are the same to the last
  pixel; of their 84 frames half way between two looks 76 are, and in the 8 between POKER and M or ID8 SPORT six pixels on the edge of a bar round the other way.
- The bench: the zone check of 113 scenes (8 with a message) and 112 mid-change ones without a violation.
- **0.24.0 on the car:** the owner, Dec 29 2026: "checked it on the car, everything works as it should". No photo or log; which looks, lamps and messages were seen
  was not said.
- **Not seen on this car:** test plan step 45.

Dec 29 2026 (0.24.0, on the bench only): **BMW's own messages drawn on the look** (the owner, of 0.23.2, which made the look smaller while BMW showed a message:
"no, that will not do. Making it smaller, cutting it off and so on will not do. Either read these messages and draw them on ours, or take them away. One example
that works now and is drawn over our cluster without cutting is the collision warning").
- **What is drawn.** While the car says that a message shows, a card stands at the bottom middle, over every layer and word of the look: an icon and the car's own
  words in the car's colour (red, yellow, green, white), its corners each look's own. Every look stays at its full size and whole; what stood in the card's place
  stands beside it meanwhile (M's distance to the turn, CURVE's route card, AMBER's assistants, POKER's tyres) or waits (a street's name). It comes and goes in
  0.18 s. Words too long for the card come in parts, 3 s each, nothing left out.
- **What is read** (`shared/nsk_messages.js`, `test/messages.test.js`; read only, all of it optional): the list with the words (`KombiInterface_2.ccList`,
  `newCCMessage`, watched only while Neskuchno shows), the number of the message on the cluster now (`Vehicle2.statusDisplayedCCMessage`), the numbers listed
  (`KombiIF.statusMenuCCMessage`), the switches of the doors, the tailgate and the bonnet. The members and what they do are other owners' notes on their cars.
- **Without words nothing is guessed.** A number without a name (a G20 showed 285, 926, 927 and 184 so, some 6 s each), or letters our font lacks: every layer
  steps aside and BMW's own cluster shows the message whole, 20 s a message at the most; still up then, the look comes back with the car's number alone, in its colour.
- **How long.** As long as the cluster names it; where the car sends no such number: 20 s, a red one as long as it is listed. What the car had stored before the
  Show: red or yellow, 20 s. BC: the press is the message's, no page turns, for the first 20 s.
- **A door** is said by its switch (`Driver's door open`, in Russian where the car's messages are), white, a second after it opens, only until the car has
  named a message of its own for one.
- **BMW's box under the card.** Its lower half is in BMW's strip: while a card shows, that place (x 702-1226) is covered in black, the first thing ever painted
  from y 652 down. The clock, the belt lamp, the drive mode and the gear's letter are beside it. The box's place is off another car's photos.
- **0.23.2 was never merged** (the look at 0.88 of its size while a message showed: refused); what stays of it: HORIZON's sky goes dark softly before BMW's
  lamps, and the web demo's sketch of BMW's lamps. 0.23.1's place cut free at the bottom and its setting `ccAlways` are gone; its free places for the lamps stay.
- **Layers:** the card is a layer of its own (`msg`) with one text layer; with text layers `read` and `gear` are not made any more (they drew only NO DATA and the
  LIMIT chip there, which `msg` draws now): still 64 of 64. A message's coming costs 20 messages in half a second.
- **Not solved if this car sends nothing:** neither words nor a number: then nothing is drawn, and BMW's message stays half covered under the look, as before
  0.23.1. The app page says `BMW's messages: none read from this car yet` until one has been read; the Log's `BMW messages` lines say what came.
- **Not done:** the car can be asked for the words of a number (`requestCCMessage`), but that is a call of a method and needs the owner's word (SAFETY.md rule 1).
  Why the collision warning shows over our look is not known. BMW's small mark beside its box is covered with it, not redrawn.
- The bench: the zone check of 100 scenes (7 with a message) and 84 mid-morph ones without a violation; without a message every preview is 0.23.2's at its full size
  (no pixel over 2 of 255).
- **Not seen on this car:** test plan step 44.

Dec 29 2026 (0.23.1, on the bench only): **BMW's own lamps and messages no longer covered** (the owner, of the car, in several looks; the version not said: "some of the factory
signals do not work": PARK burns red at the top right of the factory cluster, "in some of ours there is nothing, in some it lights and goes"; Auto Hold
cannot be seen; the lane departure warning's green icon does not light; "the main thing": BMW's messages at the bottom middle, "Outside temperature below
3", "Door is open", a tyre's fault, "come up under our layer and are cut off").
- **What the car showed.** The panel is drawn OVER these lamps and messages. 0.3.0 closed the background's three windows on the word of cluster-render's
  notes that BMW draws its telltales over the panel; on this car it does not. The owner's photos of Dec 7 2026 had said so already: AUTO H and PARK on the
  factory cluster, and a minute later neither under our M look. 0.3.0 to 0.23.0 all cover them: **do not drive with those versions.**
- **The lamps.** No layer paints where BMW's cluster has its lamps: the panel's upper sides, outside the outer line of BMW's own dials (`shared/visible.js`
  LAMPS, `shaders/common.glsl` `lamps()`): AUTO H, PARK, the steering's on the right, the lane departure warning, the brake's and the ABS's on the left. The
  looks whose drawing reached there moved in: ID8's chevrons 44 px, CURVE's 55 px (its glass 26 px narrower, so the speed clears the song's cover), POKER's
  dials 22 px, AMBER's dials 0.945 of their width, ID8 SPORT's plate 1.085 times the picture's size (was 1.12). M and HORIZON as they were. The two thin
  lines of light at the panel's edges went.
- **The messages.** Every layer of ours is see-through at the bottom middle (x 690-1280, y 588-652) while the car lists a Check Control message, and 3 s
  after it; a word or number of ours that reaches into that place goes whole meanwhile. In any doubt the place is free: the list not known, too old, or no
  message ever listed on this car yet (M's and CURVE's route card stands there: it is gone as long). Neskuchno shows no message of its own. New in the read-only whitelist: `KombiIF.statusMenuCCMessage` (optional). A new
  setting, "Always keep the place of BMW's messages free" (off). `shared/nsk_messages.js`; Log view key lines `BMW messages` and `message place`.
- **The lane departure warning.** Its green, blinking icon is BMW's own lamp: it was covered with the others, and Neskuchno does not imitate it. Where exactly it
  is on this car is not measured (another project has it at the top left, a place that is free now).
- The checks: `tools/zone_check.py` finds no pixel of any layer in the lamps' place in any look or change between looks, nor in the messages' while it is
  open; `test/messages.test.js`; the layout test keeps every text out of the lamps' place. No new layer (64 of 64). Not verified on the car: test plan step 43.

Dec 28 2026 (0.23.0, on the bench only): **M's widgets in every look** (the owner: "apply these widgets to every look").
- **The pages** made for M in 0.22.0, one thing at a time, in ID8, ID8 SPORT, CURVE, AMBER, HORIZON and POKER too, each in its look's own place, type and
  colours: **now playing** (a title too long for its line goes on in a second one, a size smaller), **the current consumption** (the number and its unit, a
  bar under it with a white mark at the average, the average), the trip (its length, time and average speed) and the tyres as they were. The average
  consumption moved from the trip to the consumption's page, as in M.
- **BC turns them** (`PAGES`): ID8 trip / now playing / consumption / tyres / nothing; ID8 SPORT and AMBER tyres / trip / now playing / consumption; CURVE
  now playing / consumption / tyres / trip; HORIZON now playing / consumption / tyres; POKER its gauges / trip / now playing / consumption. Each look
  starts with the page it started with; a saved page is kept. **Two are no pages:** HORIZON's trip stays on its left all the time (its card without
  the average consumption now), POKER's tyres stay in its row.
- **The bar** is drawn by the route card's layer (`route`: `u_ua`, `u_ub`, `u_uc`; 2530 tokens, 11 uniform vectors), whose rectangle takes in the bar, the
  card, or both during a route; in one piece, or in the look's own pieces (ID8 SPORT's dashes, POKER's slanted segments). For it the layer is
  drawn after POKER's cards now. No new layer (64 of 64), no new signal. M is unchanged.
- Not known, as in 0.22.0: whether this car sends the counter of injected fuel, and its step. Not seen on this car (test plan step 42).

Dec 28 2026 (0.22.0, on the bench only): **M's widget one thing at a time; the current consumption** (the owner: "there is too much information in the M
cluster's widgets, make the music a widget of its own, add one more widget for the current fuel consumption").
- **The right wing** shows one page between its two lines, BC turns them: the trip (its time in the header, its length, the average speed), **now playing**
  (the song and the artist, larger; a title too long for its line goes on in a second one, `Fitter.lines()`), **the current consumption**, the tyres
  (`PAGES.m` trip / media / cons / tyres). The average consumption moved from the trip to the consumption's page. The wing's lines, its header, the arcs,
  the rev counters and the left wing are as they were.
- **The consumption's page**: the number now with its unit (l/100 km, km/l or mpg, as the trip computer's; l/h or gal/h while the car stands, under 4 km/h,
  until it is over 6 again), a bar under it as the oil's and the boost's (to 20 l/100 km, 30 km/l, 60 mpg; empty while standing) with a white mark at the
  average, the average under it. The flow and the speed are evened out over about a second, the number changes twice a second. No counter: a dash.
- **Where it comes from**: one new signal, read only like the rest: `CDS2.statusInjectionVolume` (`injectionVolumeFuelEngine`, read once a second), the car's
  counter of injected fuel, 16 bits, which runs up and starts again (`shared/nsk_fuel.js`: its rise over 1.2 s is the flow). The car's own finished
  number (`ResetLogic.currentConsumption`) stays empty or 0 on the cars other projects tried it on, so it is not read. **The counter's step, a
  microlitre, is other projects' reading and is not confirmed on this car**; nor is it known whether this car sends the counter at all. So the log
  holds it against the trip computer after 10 km, 20, 40 ... (`fuel counter: over 10 km 0.91 l by the counter (a step a microlitre), 0.90 l by the trip
  computer (+-0.20)`), with the counter's first raw value; both are key lines of the Log view. If the two differ, the step is set from that line.
- **No new layer** (64 of 64): the icons are `mgauge`'s (`u_wp.y` the page), the consumption's bar a third one of `horizon`'s (`u_wa.yzw`; the layer reaches
  over to the right wing on that page only, 2849 tokens).
- Every other look is as in 0.21.0 (every picture compared: no pixel over 2 of 255).
- Not seen on the car: all of it (test plan step 41).
- Tests: 247 (six new for the consumption, `test/fuel.test.js`; the traffic measurement no longer counts the engine's own status request, which fell into it on a slow run), also on Node 8.16.2; zones: 79 scenes and 84 frames of the changes between the looks, no violation.

Dec 28 2026 (0.21.0, on the bench only): **M's readings rearranged after the owner's photo, its geometry as it was** (the owner sent a photo of an M
cluster and four points: the fuel in place of the coolant in the left corner; the coolant in place of the oil in the right one; the oil's temperature and
the boost where the tyres were; the trip and the music, which the widget on the right lacked). A first version of 0.21.0 redrew the rev counters, the
wings and the arcs after the photo too; the owner: "it does not match the picture; the old geometry did not even need changing". So Dec 5 2026's drawing is
back: the rev counters, the rail and its triangles, the wings' glass, the road and the corner arcs are 0.20.0's, and only what they show changed.
- **The corners**, in the same arcs with the same words, numbers and needles: the fuel on the left (`FUEL`, the litres in the tank, the mark past the low
  end red), the coolant on the right (`COOLANT`, 50-130 °C, blue at the cold end, red from 115). A small pump and a thermometer beside them, as in the photo.
- **The left wing**, where the tyres were: the oil's temperature (50-150 °C, red from 125, the warm-up's mark) and the turbo's boost (0-1 bar; a bar past its
  end stays full, the number goes on): the two bars the right wing had for the averages, mirrored, each with an icon and its number over it. Under them
  the speed limit sign, as before.
- **The right wing**: the trip (its time in the header; its length, the average speed and the average consumption, each with an icon) and under it now
  playing, both at once. **The BC button** puts the tyres (pressures, temperatures round the four wheels) in the trip's place and back; the music stays. The
  pages are `trip` and `tyres` (`PAGES.m`); a saved `avg` or `media` reads as the trip. The LIMIT chip and the warm-up line, in that wing until now, are
  under the drive mode between the rev counters.
- **No new layer or signal** (64 of 64): the oil's and the boost's bars are a part of `horizon` (`u_wa`, `u_wb`), their icons of `shift` (`u_sl.x`), the
  arcs and the right wing's lines and icons of `mgauge` (`u_wp`), the pump and the thermometer of `bg` (`u_w.w`; 2979 tokens, now the largest). The boost
  is POKER's signal: **it is not known whether this car sends it**; a dash and an empty bar without it.
- **Less is sent**: the layers of looks that do not show (`temps`' rows, POKER's shares in `mgauge` and `temps`) no longer send a reading that nobody sees:
  290 messages a second at the worst (446 in 0.20.0), 281 in the start-up.
- Every other look is as in 0.20.0: 36 of their pictures compared, no pixel more than 2 of 255 away. Five pictures of ID8 SPORT (the start-up, parked, cold oil, stale signals, the cool-down) had stayed as before
  0.20.0; they are drawn again.
- Not in it though in the photo: the numerals along the corner arcs (the number is inside, as M has had it), the clock, the outside temperature and the range
  (BMW's strip shows them), the odometer (Neskuchno has no such signal), BMW's badge.
- Not seen on the car: all of it (test plan step 40).
- Tests: 239, also on Node 8.16.2; zones: 0 violations on 75 scenes and 84 mid-change ones.

Dec 27 2026 (0.20.0, on the bench only): **ID8 SPORT in detail** (the owner: "improve ID8 SPORT's design, it lacks details as on the real model"; taken as the
owner's own picture "ID8 Sport", the one the look was drawn after on Dec 6: compared with it piece by piece, side by side).
- **The car**: seen from above and whole (blue, windscreen, side and rear glass, roof with its rails and pillars, bonnet creases, headlights, tail lights,
  mirrors, a shadow), Neskuchno's own drawing without a badge, in place of the four wheels; rings of dots round it and a faint trail of light ahead.
- **The tyres**: each pressure over a line with its unit after it (bar, kPa or psi, slanted), its temperature under the line, a thin leader to its wheel; no
  green lines as in the picture (Neskuchno reads no tyre status: docs/SAFETY.md, rule 3).
- **The plate**: engraved fine lines, a bright edge, lines of light over and under the black band, a gap before the plate's right end, km/h past it; the red
  stripe breaks up into thin lines at its right.
- **The rev bar**: hatching in the lit part, waves in the dark one, hot thin edges, a white marker, lines of light over and under it.
- **The gauges**: seven segments with a glass rim, a thermometer with its water and `°C`, a pump; the drive mode in a slanted box; the words slanted.
- **The first page is the tyres round the car**, as in the picture; the BC button goes on to the trip and to now playing. A page already saved is kept.
- **The 64th layer, the last one**: `isgauge` (`shaders/isgauge.glsl`: the two gauges, and AMBER's and POKER's car from behind, moved out of `isport`). AMBER's
  road moved into `horizon`, the whole car into `info`. Tokens: `isport` 2852 (was 2940), `isrev` 2584 (was 2991), `isgauge` 2506, `horizon` 2152, `info` 2874.
- The M font: a slanted set (Saira, U+E180) in place of AMBER's wide one, which nothing used; the other glyphs byte for byte the same.
- Every other look is as in 0.19.3: ten of their pictures compared, no pixel more than 2 of 255 away.
- Not seen on the car: the new layer on the KOMBI, whether the fine lines read or shimmer on the panel (test plan step 39).
- Tests: 239, also on Node 8.16.2; zones: 0 violations on 76 scenes and 84 mid-change ones.

Dec 27 2026 (0.19.3, on the bench only): **WHITE RING taken out** (the owner: "remove white ring"). Seven looks: M, ID8 SPORT, ID8, CURVE, AMBER, HORIZON,
POKER.
- **WHITE RING (0.9.0) is gone**: its mode, theme, layout, widget pages (`ring:` in the saved pages is dropped), route card, assistants' places, its picture on
  the app page, its item in the settings. A saved choice of it shows M (as LENS's, COMFORT's, SPORT's and FIVE DIAL's).
- **One layer fewer: 63 of 64** (15 effect layers and 48 text layers). `wring`, its scales, went; the layer `rings`, which it shared with HORIZON's light, is
  HORIZON's alone and called `horizon` (`shaders/horizon.glsl`: 1646 tokens, was 2914; 6 uniform vectors, was 19).
- The info layer lost the ring before now playing and the page dots' own scale, which only WHITE RING had (1151 tokens, was 1344).
- **The look picker**: eight pictures, five by two, and the status card on two places.
- Compared with 0.19.2 on the bench: every other look's scenes (73) and changes (84) send the same numbers and the same words, less the fields that went;
  14 pictures of HORIZON, AMBER, CURVE, POKER and ID8 the same (ID8's to 2 of 255 in 2 or 3 pixels).
- Kept: the seven M font text layers it had (`wr0`..`wr6`: every look uses them), the boost signal (POKER's card), both fonts. No new layer, signal or text layer.
- The preview of a route's destination, which was WHITE RING's, is CURVE's now (`preview/route_curve_home.png`). The web demo's source is without WHITE RING too.
- Tests: 239 (a saved WHITE RING shows M, its page is dropped, no picture, no layer, no name of it in the store's description), also on Node 8.16.2; zones: 0
  violations on 74 scenes and 84 mid-change ones.

Dec 23 2026 (0.19.2, on the bench only): **LENS taken out** (the owner: "remove the LENS look"). Eight looks: M, ID8 SPORT, ID8, WHITE RING, CURVE, AMBER,
HORIZON, POKER.
- **LENS (0.11.0) is gone**: its mode, theme, layout, widget pages (`lens:` in the saved pages is dropped), route card, assistants' places, its picture on the
  app page, its item in the settings. A saved choice of it shows M (as COMFORT's, SPORT's and FIVE DIAL's).
- **AMBER stays as it was**, now the only owner of the lens-shaped outline: `LN` is its geometry, the helpers take no look any more (`LNA`, `lnG` went),
  `shaders/shift.glsl` draws its light alone (`u_lc` and the white and blue light went: 2481 tokens, was 2687; 19 uniform vectors, was 20),
  `shaders/isport.glsl` its warm horizon alone (2940, was 2968).
- **The look picker** is five by two again (`ROWS` 2): nine pictures, 296 x 111 (288 x 108 with 0.16.0's third row), and the status card in the tenth place.
- Compared with 0.19.1 on the bench: every other look's scenes (75 of 82) and changes send the same numbers, AMBER's (7) differ only in the numbers of the
  light that went; 12 pictures of AMBER, POKER, ID8 SPORT, M and HORIZON the same to 1 of 255.
- Kept: the M font (its Montserrat is AMBER's and POKER's). No new layer, signal or text layer.
- Tests: 239 (`model`, `picker`, `bc`: a saved LENS shows M, its page is dropped, no picture of it), also on Node 8.16.2; zones: 0 violations on 83 scenes and
  112 mid-change ones. The web demo is without LENS too (its source also carries 0.19.1's notes and the "Für Elise" track).

Dec 23 2026 (0.19.1, on the bench only): **a whole review of the app (the owner: "study the project, improve it as far as possible"): faults fixed, nothing new to look at**
- What the driver reads:
  - A song's title, its artist and a street are made to fit (`shared/nsk_fit.js`): a letter the font lacks becomes its plain one (CURVE's capitals lost
    the Ü of `FÜR ELISE`), what is too wide ends in `…` after a whole word (before: cut through a letter, at both ends where centred).
  - `TURBO COOL-DOWN · 1:05` lost its last glyphs (the layer drew 16); the LIMIT chip's four digits touched.
  - Warm oil that goes a degree or two back stays warm (3 °C): WARM-UP, READY and LIMIT came by turns. The boost's number holds 250 ms, never `-0.0`.
  - The setting **Maximum rpm** at 6000 or 8000: ID8's bar stood off its numerals, every look's bar stopped at 6000, M's and ID8 SPORT's numerals kept
    their old places until another look was chosen.
  - After a pause of the app the bars could stand on an old value; after Hide and Show, or the car off and on, the turbo's cool-down went on from the
    heat of before.
  - LENS's and AMBER's widget off the gear, HORIZON's row's words off their numbers, ID8 SPORT's limit sign inside its plate.
- Values: one the car itself reports as none (its "no value" number) is a dash after half a second; what a provider sends only on a change is none once
  that provider was away 5 s, until it is sent again; `INVALID` numbers of rpm, speed, temperatures, gear, range, fuel, consumption, trip, boost and torque.
- Guards (docs/SAFETY.md rules 5, 6, 9, 11, 12, 13):
  - The engine's clock was the head unit's date: a jump of it during the boot could end the automatic Show's guard early, hold the layers see-through, or
    leave the map window open. It is a clock that only goes forward now.
  - cluster-render that stops answering with its socket open is a fail-safe after 15 s (30 status requests); before, nothing noticed.
  - Our layers came back over a BMW pop-up when a status reply was late; they wait for the reply that says it went. The first status is asked at once.
  - The car no longer ready between Show and cluster-render's answer: no layer is made.
  - A refused deadman animation turned the deadman off until the app's restart; now for that connection only, and its setting takes effect while showing.
  - The user's Show before cluster-render is up no longer ends the automatic Show's tries (setting on); an orderly end of the app within a minute of an
    automatic Show no longer turns the setting off.
- The app page shows a fail-safe's reason (it kept Show's own `Connecting to cluster-render`); the Log view has it as its first key line (`fail-safe`).
- The route: a question never answered is given up after 10 s (no turn came again until the app's restart); a roundabout without its angle is a dot.
- The Log view's key lines come from the whole log, not its last 400 lines.
- The settings' names fit their rows; two said what was no longer so.
- A frame of the model takes about a third less time (Node 8.16.2, on a computer: about 120 -> 85 us), with less garbage. COMFORT's shift lights' code went.
- Tests: 29 more; every look and every layer (before: two looks, four layers); the files run side by side; the old timing flake of `engine.test.js` gone (the
  test drives the engine's timers). On Node 8.16.2 too.

Dec 22 2026 (0.19.0, on the bench only): **HORIZON's map window, a prototype** (setting `mapWindow`, off by default)
- The phone's map (Maps on cluster's video on cluster-render's `map` target) in the left card's place, x 168, y 220, 408 x 180, by cluster-render's
  "Hosting from layers"; `shared/nsk_map.js` decides, the bg and rings layers leave the place see-through (`u_mp`). No new layer, no new signal.
- Whether the picture comes is read from the status text the engine already asks for twice a second (each video's owner, target, state and frame
  counters); `hosting` `live` alone does not open the window. It closes after 3 s without a frame, or 10 s of the same picture while the car moves; then
  the route's turn, or the trip, is back in its place.
- The map goes back to its own target on a BMW pop-up (a hosted video lies under our layers, which are see-through then), another look, Hide, a fail-safe.
- **Known limit: the deadman does not cover it.** If the app hangs with its socket open, our layers fade out but the map stays over BMW's own gauges until
  the app is stopped (cluster-render counts an effect layer as seen whatever its alpha). Parked use only until that is solved.
- **The source for this car is CarPlay Map Mirror, 0.2.0 on** (0.1.3 does not follow a window; Maps on cluster says `Not supported` on 07/2020.30). It copies the
  centre screen, so the map is there only while CarPlay's Dashboard is; off it the window closes within about half a second and the turn or the trip is
  back, on it again it opens as fast. Both apps were run together against cluster-render 0.11.0's own service on a computer (mirror repo, `tests/joint.js`).

Dec 17 2026 (0.18.1, on the bench only): **what changed round the app since Dec 1: the vehicle state's second copy, cluster-render's loss guard in the log, its reserved uniform names**
(the owner: "study what changed in mgu Store and the other repositories meanwhile", then "do it" for the three points taken from it. Read on GitHub Dec 17 2026:
mgu Store 0.9.60, cluster-render 0.9.10 (0.8.20 on Dec 1), mgu-deploy 0.8.47, mgu-render 0.6.34; nothing there changes what Neskuchno relies on. Facts only from
GPL code.) No look changed; no new layer; one new field of an interface already read.
- **The vehicle state's second copy.** The car sends VehicleCondition twice, `VehicleCondition` and `vehicleConditionNoCrc`, and some cars only the copy without
  a CRC (cauliflowermossgrape/idrive7-apps `kit/runtime/condition.js`, MIT). Both are now subscribed (`_optional`, as the interface was); one is read
  (`shared/vehicle_state.js`, `feed(v, noCrc)`): the copy with a CRC once it names a known state, the one without while only it has; before either has, both
  as one (an unknown state holds, as before). Logged: `vehicle state: read from ...`, each copy's raw values once. This car sent the copy with a CRC (Dec 7
  2026), so on it nothing changes; on a car with the other copy only, the switch-off guard and READY / OFF had nothing to go by.
- **cluster-render's loss guard in the log.** cluster-render 0.9.0 puts its strikes, quarantines and the apps let back one at a time after a KOMBI loss
  (`loss guard: ...`) in the status text the engine reads twice a second: logged as they change (`cluster-render loss guard: ...`, 20 lines a Show at most;
  `no strikes now` when they go), a quiet key line in the Log view (`loss guard`). Nothing else follows from them (the fail-safes of 0.17.1 stay as they were).
  With Maps on cluster also drawing, a KOMBI loss strikes neither app (two suspects) and lets them back one at a time: Neskuchno's socket may close then.
- **Reserved uniform names.** cluster-render's PROTOCOL.md keeps `u_mvp`, `u_mv`, `u_m`, `u_v`, `u_p` and `u_normal` for itself (mat4); a `u_p` of
  another app's own did not compile on its owner's car (ANIMOTION, Dec 10 2026). None of ours uses them; `test/budget.test.js` now refuses them in every
  shader source and uniform list.
- Also learnt, nothing to change: cluster-render 0.9.0 sends new shaders to the KOMBI in bursts of up to 16, then one every 125 ms (ours are 16 plus the
  text layers' one: one layer may wait about 0.1 s at Show); 0.8.24 refuses head units without vsomeip 3 (2019 software); mgu-render 0.6.32 may free a
  background app's pictures and close it (the kit reconnects after 3 s and sends everything again: the picker's pictures come back). Hyperionism's
  Cockpit+ ships its own cluster-render 2.9.11 and asks to keep only its source: not tried with Neskuchno.
- Not seen on the car: the copy without a CRC (this car is not expected to need it), the loss guard's lines (they show only after a KOMBI loss).

Dec 12 2026 (0.18.0, on the bench only): **POKER redrawn after the owner's picture of a poker-chip cluster; 0.17.3 folded in**
(the owner sent, with no words, a picture of a cluster with two dials ringed with poker chips; asked what to do with it, chose "redo POKER after it".
0.17.3, below, was never merged on its own: it ships in 0.18.0.) The line-style card table of 0.16.1-0.17.2 is gone; POKER is now the picture's, 1:1 where
the panel allows, in the same layers (64 of 64, no new layer or signal):
- **Two dials** (`PK.dl` (371, 334), `PK.dr` (1549, 334)): a dark face to r 213, a band r 213-259 (the speedometer's dark red, bright red to the speed; the
  rev counter's graphite, warm bronze to the rpm, dark and bright red from the predicted limit; a red glow outside the lit red), bronze rings at r 207 and 126
  (`mgauge`, 2851 tokens); ticks every 500 rpm and 10 / 15 km/h, the long ones every other, and a glowing needle, red on the speedometer, bronze on the rev
  counter (`hexa`, ID8's layer, `u_pv`; 2688); eight ivory chips round each dial at every 45 degrees, curved with the ring, each with a grey club
  (`assist`, `u_pk`; 2638). The speed 0, 20 ... 140, 170, 200, 230, 260 over 275 degrees (`pkSpeedU`: the picture's scale, 20 km/h a step to 140, then 30), the
  rpm 0-7 over 260 degrees; their numerals inside the ticks in Montserrat (`pkAt`), the rev counter's red from the predicted limit.
- **In the dials**: the speed (cap 67) and km/h; the gear (`D`, `S4`, `M3`, LENS's) and x1000 rpm, or READY / OFF; the set speed over the speed.
- **Between them**: the drive mode in a red hexagonal box with red lines either side (`assist`); three cards under it (`temps`, 2734): the oil (50-130 °C),
  the boost (0-2 bar) and the coolant (50-120 °C), each its word, number and unit and a bar of five slanted segments, red to the value; their icons in white
  lines (an oil can, a turbine, a thermometer: `assist`). BC turns them to now playing or the trip in one wide card (`PAGES.pk` gauges / media / trip; a saved
  `pk:media` or `pk:trip` page reads as before). The route card over the box (`PK_RC`: the arrow left, the words, the distance and
  its unit, the street, the bar), the cards staying.
- **The row** (y 615): the pump and the fuel's bar of six segments (`temps`), the speed limit sign and the lane keeping (BMW's usual marks, `assist`),
  separators; a road from a red horizon (y 530) to the strip (`bg`, 2380) with the car from behind on it (LENS's car, `isport`, `u_lv.z` its scale, 2968);
  the tyres' pressures beside the four wheels (`car.glsl` at 0.34), their unit after them.
- **Not drawn**: the picture's clock, outside temperature and range (BMW's strip under the panel shows them; 0.17.3), its M logos, its phone status and its
  green telltale (BMW's own, never faked).
- **The M font**: Montserrat's set (U+E100) now holds every letter, the digits, ` +-./` and the degree sign (254 glyphs, the 225 old ones byte for byte the same; the atlas 512 x 1416, under the 4 MiB the budget test allows), for the
  cards' words and `x1000 rpm`.
- `info` lost the deck (1344 tokens). The tests: `test/model.test.js` holds the shaders' numbers to `PK`; `test/layout.test.js` the dials whole in what the
  driver sees and every drive mode's name inside its box; the pages and the route card in `test/bc.test.js`, `test/route.test.js`, `test/engine.test.js`.
- Not seen on this car: the chips and the thin needle on the KOMBI, the dials' outer chips against the hood and the slanted corners, the cards' small words
  readable, the boost's reading (the sport display's boost, 0.7.0: not known whether the car sends it).

Dec 11 2026 (0.17.3, released in 0.18.0; on the bench only): **no reading BMW's strip already shows: the range went from every look; HORIZON's left a trip card**
(the owner's photo of AMBER on the car, Dec 11 2026, at night, standing, the version on the car not known (0.17.1 or 0.17.2): our pump and `182 km` over
the fuel's bar sat right over BMW's strip's own pump and `182km`. The owner: "in this cluster the fuel level shows twice; remove it. Our data and the
factory cluster's are duplicated: look where else that happens and remove it. Except the drive modes"; then: keep the fuel gauges, keep the gear,
HORIZON's left card the trip.)
- **What BMW's strip shows** (under the panel, y 652 down, never painted): the range with a pump, the clock, the drive mode with the gear's letter, the
  outside temperature. Neskuchno draws no clock and no outside temperature; the drive mode stays (the owner's word) and so does the gear (ours with its
  number). So the range was the one duplicate, and it is gone from every look and page:
  - LENS and AMBER: the row's range number and km left of the fuel's bar (`mOilV`, `mOilL`; the pump and the bar stay).
  - WHITE RING: the range under the fuel's percent in the far left dial (`tRL`; the percent, E and F stay).
  - ID8 SPORT: the range right of the fuel gauge (`wr4`, 0.14.0) and its widget's range page (`PAGES.id8m` trip / media / tyres).
  - POKER: the range over the fuel's stack (`wr1`; the stack and its word stay).
  - ID8: its card's range page, its first (`PAGES.info` trip / tyres / media / off; `ID8_CARD`, the trip the base layout).
  - CURVE: its widget's range page (`PAGES.curve` media / trip / tyres).
  - HORIZON: 0.17.2's range card on the left.
  A saved range page reads as the group's first page (`parsePages`).
- **HORIZON's trip card** in the range card's place, in the route card's keys while no route runs (`_hzTripCard()`): `TRIP · 3:17 h`, the trip's
  length big with km after it, `Ø 86 km/h · Ø 9.8 l/100km` under it (dashes without data), a road running away for the arrow (the route layer's kind 7,
  redrawn), no bar; its left edge at the row's (x 150; `HZ_RC`, `HZ_RU`). A route's turn takes its place as before. The trip page left HORIZON's widget
  (`PAGES.hz` media / tyres): it would show the trip twice.
- `test/model.test.js`: no look, page, route or none writes the range (every font set read back), the fuel's gauges still drawn. `test/route.test.js`:
  HORIZON's trip card. `test/layout.test.js`: the trip card's widest strings (`TRIP · 99:59 h`, `99999`, the averages in mph and km/l) clear of the
  speed, the sign and the lane mark. No new layer or signal. 193 tests.

Dec 11 2026 (0.17.2, on the bench only): **POKER's table whole in what the driver sees; HORIZON larger, a range card on its left**
(the owner: POKER's "lines break off and go off the cluster"; HORIZON "good on the whole, but too much free space").
- **POKER**: the rail's two lines ran under the hood and the slanted corners (an oval 1852 x 618 px from y 18): the driver saw them cut off at
  the top corners. The table is now the largest oval that stays 12 px inside what the driver sees (`shared/visible.js`): 1756 x 560 px, x 82..1838,
  y 76..636 (`PK.table`, `rail`, `in`; `pkLine()`). The betting line follows it 30 px inside the outer rail (it ran under the hand of cards and the
  stacks before), its dots a whole number a quarter round so they meet evenly; everything sits inside it, nothing on it: the ring of chips 10 px
  smaller and 16 px higher, the pot's lines closer, the deck, the hand and the gear card 16 px higher, the hand 15 px right, the stacks 40 px left and
  22 px higher. `test/layout.test.js`: the three lines in view (10 px from the hood, the corners and BMW's strip), every card, chip and word at least
  10 px inside the betting line. No new layer or signal.
- **HORIZON**: the speed 180 px (156), KM/H, the gear (82 px) and the drive mode larger; the widget 1.2 times (`HZ.wk`, `lnWidget`'s `G.wk`); the
  scale's numerals 22 px; the row's words, numbers and bars larger (bars 210 px) and spread over the floor. On the left, while no route runs, a range
  card in the route card's keys and places (`_hzRangeCard()`): RANGE, the range, km, FUEL and the litres; the route layer draws a fuel pump for the
  arrow (a new kind, 7) and the fuel's share of 83 l for the bar (none without data: dashes and an empty bar). During a route the turn takes its place,
  as before. BMW's G05 keeps the fuel and the range on the left too. The info block off: no card. No new layer or signal.

Dec 11 2026 (0.17.1, on the bench only): **the KOMBI's display going away drops every layer; it turns the automatic Show off**
(the owner: "да, делай 0.17.1", after a study of NamelsMissing/mgu-apps, a G21's apps, GPL-3.0: read for facts only).
- **What was learnt**: that project's cluster app saw on the car (Nov 29 2026) the KOMBI restart two seconds after its heavy full-screen
  intro shader reached it: cluster-render sent the panel target `unavailable` ("display service not available"), the cluster went black
  and booted again; the same picture as 0.2.0's blanking here. cluster-render's README: layers too heavy for the KOMBI make it restart
  1-3 s after they reach it, the display service comes back 8-60 s later and **the same layers are mapped again** (a loop, unless the app
  drops them); its loss guard quarantines an app that did it twice within 10 min until the next ignition cycle (a `quarantine` event in
  place of the hello); and `disabled`, the only target state Neskuchno dropped its layers on, is always 0 in its newer builds.
- **The engine now**: the panel target `unavailable` after it was up on this connection is a fail-safe ("the KOMBI's display went away
  under Neskuchno's layers"): every layer goes and the connection closes, so nothing of ours is mapped when the KOMBI is back; unavailable
  before it was ever up (the KOMBI not up yet after a boot) is no failure, the layers wait for it as at any start. A `quarantine` event is
  a fail-safe with its reason. Either turns the automatic Show off 10 s later, whenever it happens and whoever pressed Show, unless the car
  switches off meanwhile (the KOMBI goes dark with the car). SAFETY.md rules 9 and 11. No new layer or signal.
- Not seen on this car, and not to be provoked on purpose; whether this car's cluster-render has the loss guard is not known.

Dec 10 2026 (0.17.0, on the bench only): **the route card static in every look; an automatic Show by a setting**
(the owner: "in every look make the navigation's arrows static, not in the widgets"; "make it possible to turn the cluster on not every time but
permanently").
- **The route card in a place of its own in every look**, as LENS's and AMBER's since 0.12.2, while BC turns the widget's pages under it (no dot,
  never saved; a route no longer turns the page or shows the dots): M under the speed, on the road between its lines (`M_RC`: the words in
  `unit0`, the distance with its unit in `wr6` in the speed's squared numerals, the street in `sub0`); ID8 under the speed, under the warm-up
  line and LIMIT (`ID8_RC`: `val0`, `wr4` / `wr5` in the M font, `unit0`); ID8 SPORT in the plate's top band over the gear (`IS_RC`: `lbl0`,
  `lbl2`, `unit0`, `sub0`); WHITE RING under the speedometer, between the fuel dial and the rev counter (`RG_RC`: the speedometer's foot holds
  LIMIT and the warm-up line; `ln2a`, `slV` (WHITE RING shows no sign), `ln2b`); CURVE under its widget (`CV_RC`: `lbl0`, `lbl1`, `bstV` in the
  light set, `sub0`). The route pages, `ROUTE_FIXED`, `PAGE_KEYS` and `routeHidden` went. Keys moved to free the card's: ID8's range in `ln2a` /
  `ln2b`, its trip's units in `wr0`..`wr3`, its tyres' front temperatures in `lbl0` / `lbl2`; WHITE RING's H and C in `mCoolL` / `mOilL` (the M
  font); `KEY_MAX` val0 24, unit0 40. The layout test puts every look's card over every page of its widget. No new layer or signal.
- **The automatic Show** (setting `autoShow`, "Show by itself whenever the car is ready", **off by default**; SAFETY.md rule 11, rewritten by the
  owner's word): the engine Shows by itself once the car has reported a vehicle state that lets a layer be made and held it 3 s; again on the
  next drive after a switch-off; never after the user's Hide until the car is switched off and on (or Show). cluster-render not answering while
  connecting (not up yet after a boot) is tried again 10 s apart, 6 times a drive. The guard: any other fail-safe within a minute of an automatic
  Show's layers coming up turns `autoShow` off (logged), and a mark (`autoShowAt`) in the settings file while an automatic Show is younger than a
  clean minute turns it off at the next start if the app or the head unit stopped while it showed. Every fail-safe still keeps it off for the rest
  of the drive. Not known: whether mgu Store's autostart starts the app at the car's boot on this firmware (app.json `autostart`, the kit's
  `background`, is meant for that; not seen on this car); the log says `Neskuchno started: ... (automatic Show)` and `automatic Show (try 1 of 6, ...)` when it does, and the Log view shows them as key lines (`automatic Show`, no row while the setting was never on).

Dec 10 2026 (0.16.2, on the bench only): **the rpm's and the speed's bars run smoothly; a smoothness line in the log; less garbage a frame**
(the owner, after driving: "animations sometimes lag", "the tachometer's or the speedometer's runner is not smooth"; then "smooth both, make 0.16.2").
- **The cause, found on the bench**: the car sends the rpm and the speed when they change, every few dozen to a few hundred ms. The speed's bars
  took each value at once (SAFETY.md rule 7 said so) and the rpm's reached it in about 60 ms, then both stood until the next one: a stop and go.
  Simulated (a steady rev-up, frames of 33 ms): samples every 200 ms made the rpm's steps 87 % uneven, 18 % of the frames almost still; 100 ms, 44 %.
- **`Follow`** (`shared/nsk_model.js`), for the rpm's bar and every speed bar (the shelf bar, ID8's lit edge, WHITE RING's dial, CURVE's and
  LENS's / AMBER's glass): each new sample starts a straight run from where the bar is to the sample, about the samples' usual interval long
  (1.25 times a running average of the gaps under 400 ms, 50..300 ms), a 30 ms approach on top. A sample's time is its arrival (the engine
  passes the signals' age, `rpmAge` / `speedAge`). On the bench: 3 % uneven at samples every 20, 50, 100 and 200 ms, 9-12 % with gaps of
  100 +- 40 and 200 +- 80 ms. The price: the bars run about one interval behind the car (125 ms at samples every 100 ms, 250 ms at 200 ms; the
  60 ms approach was 60 ms plus the samples' own wait), so the speed's bar can be a little behind its numeral while the speed changes.
- **The rules kept**: the speed's numeral is still the newest sample, rounded, at once; a bar never goes past the newest sample nor outside
  the values it runs between; a value that goes takes its bar at once (a dash), the next value shows at once (no last value); the start-up
  sweep as before, the bar eased from its end to the car's rpm. SAFETY.md rule 7 rewritten by the owner's word.
- **A smoothness line a minute in the log** (with the health line, a key line in the Log view, shown only when there): the frames' own pace
  (how many, the longest gap, how many over 50 and 100 ms, the longest frame's work), how the car sent the rpm and the speed over the minute
  (samples, the usual gap, the longest) and how far the bars run behind. For the owner's photo: is it the car's samples or our frames.
- **Less garbage a frame**: the engine compares the uniforms, the rects and the text layers as numbers (no strings made each frame) and looks up
  each shader's declared names once: 149 -> 89 KB a frame (M), about 4.4 -> 2.6 MB a second for Node 8's collector, whose pauses stop every
  bar; 0.13 -> 0.09 ms a frame on the Mac. The same messages go out.
- Not seen on the car: whether the runners move smoothly now, the car's sample rates and the frames' pace (the smoothness line), whether the
  bars' lag behind the numeral is noticed (test plan step 28).

Dec 10 2026 (0.16.1, on the bench only): **POKER in lines** (the owner: "redo the poker look's background and the whole approach, I need
line styles"; of two line-style concepts, A gold and ivory on black and B green neon, the owner chose "A").
- **The table**: near black (a little lighter in the middle), no felt and no wood: the rail two gold lines, the betting line gold dots 11 px
  apart (`bg`).
- **The chips** of the rpm ring in lines: a lit chip its rim, eight notches and an inner ring in ivory (red past the predicted limit); an empty
  place a dim gold rim (red past the limit) (`mgauge`).
- **The cards** in lines: the gear's card and the hand's four an ivory outline over black, the suits outlines (ivory for spades and clubs,
  red for hearts and diamonds); the hand's pressures and the gear's rank ivory, red on the red suits (`assist`). The deck a gold outline with
  an inner frame and a lattice of thin gold lines; during a route its top card an ivory outline with a red diamond's outline (`info`).
- **The stacks** in lines: each stack's two sides, each chip's lower edge, the top chip's outline with an inner ring over black; the coolant
  red, the oil grey, the fuel gold (`temps`).
- **The sign and the cruise control** chips in lines (a rim, eight notches, an inner ring), their numbers ivory; the cruise control's chip
  keeps its colour (green while it holds the speed, grey in standby, white for the limiter).
- Same places, readings and signals as 0.16.0; no new layer. Lighter shaders: `bg` 2460 tokens, `mgauge` 2714, `assist` 2301, `info` 2391,
  `temps` 2922 (20 of 20 uniform vectors).
- Tests: `test/model.test.js` (the chips' numbers ivory, the hand's colours on black); 179 tests.

Dec 10 2026 (0.16.0, on the bench only): **POKER, a card table** (the owner, of HORIZON's three concepts and a fourth, a poker table:
"make the poker theme a look of its own, but let's improve it"; the improved concept drawn and sent first). Mode `POKER`, key `pk`, by hand only,
needs text layers.
- **The table**: green felt under a lamp (lighter in the middle), a wooden rail with a gold edge line, a gold betting line round the middle
  (`bg`, `u_mw.w`).
- **The rpm a ring of chips** round the speed (`mgauge`, `u_pr`): 29 chips, one every 250 rpm, from 125° left of the top to 125° right of it
  (`PK`: centre 960, 432, radius 288); a chip lit is ivory with blue spots, past the predicted limit red with ivory spots, an unlit one an
  outline (red from the limit). The scale 0..7 inside the ring (Montserrat), red from the limit; RPM x 1000 or READY / OFF under the speed.
- **The speed** big in the middle (Montserrat, cap 120), KM/H under it; the drive mode under that, spaced, between a gold spade and a red heart
  that follow its width (`_pkSuitW`).
- **The gear a playing card** right of the ring: its number the rank (or P / R / N, a dash without data), the gearbox's programme the letter in its
  corner and its suit (D a black spade, S a red heart, M a red diamond; P / R / N a club).
- **The deck on the left** (`info`, `u_ps.y`): face down (a burgundy back with a gold lattice); during a route its top card is dealt face up and
  the route layer draws the turn's arrow on it, the words, the distance and the street beside it (`ROUTE_FIXED`: the widget keeps its page).
- **The hand under it**: four cards, one per tyre (FL a spade, FR a heart, RL a diamond, RR a club), each its pressure (red suits' pressures red),
  its temperature and its wheel; `TYRES · BAR` over them (`assist`'s cards, `u_pk`; shown with the info block).
- **The stacks bottom right** (`temps`, `u_ps`): the coolant (red chips, 50-130 °C), the oil (black, 50-150 °C) and the fuel (green, to 83 l), each
  as tall as its share (12 chips full), its number over it and its word under it; no stack and a dash without data, never a last value.
- **The widget top right** (`PAGES.pk`: now playing / trip), its label gold. **The speed limit sign and the cruise control as chips** either side of
  KM/H (`ASSIST_AT.pk.chip`: the sign a red chip, the set speed a green one, their numbers in the chips' ivory middles).
- **No new layer** (64 of 64): POKER's parts in `bg` (2638 tokens), `mgauge` (2818), `assist` (2502), `info` (2590) and `temps` (2815, 20 of 20
  uniform vectors), each skipped while its alpha is 0. `test/model.test.js` holds the shaders' numbers to the model's `PK`. No new signal.
- The look picker: ten looks, five by three (pictures 288 x 108, the status card the third row).
- Tests: `test/model.test.js` (POKER: the uniforms, the strings, the suits, the route, dashes), `test/layout.test.js` (its readings at their
  widest, the route card, the widget's pages; the drive mode's suits clear of its name in every drive mode), `test/bc.test.js`,
  `test/picker.test.js`, `test/build.test.js`, `test/engine.test.js` (the tenth look and its page): 179 tests.

Dec 10 2026 (0.15.0, on the bench only): **HORIZON, a new look of Neskuchno's own design** (the owner: "now come up with an entirely new
cluster design, using everything you have learnt so far"; of the three concepts drawn, HORIZON, TRACK and ORBIT, the owner chose "HORIZON").
- **The rpm as dawn on a horizon**: a night-blue sky over a curved horizon (y = 468 + 16 ((x - 960) / 860)²), a black floor under it with faint
  lines to the vanishing point. The rpm is light spreading along the line from the middle both ways, 860 px each side at 7000 rpm, white in the
  middle, blue to its ends, with a glow over and under it and a reflection; past the predicted limit the light turns red; the red ends of the line
  run from that limit to the 7 (lower while the oil is cold). Under the line the scale 1..7 mirrored either side, the ticks of the thousands (lit
  by the dawn, red from the limit), halves and quarters between; RPM x 1000 (READY / OFF) under the middle. Under 600 rpm the light fades out: at
  READY the horizon is dark.
- **The speed** big over the middle (the sun; the M font's light set, Inter Light, cap 156), KM/H over it; **the gear** right of it, its letter big
  and its number after it, smaller and grey (D6, S4, M4; `bstV` follows the letter's width), the drive mode under it in blue (COMFORT, with S or M).
  The speed limit sign and the cruise control left of the speed, the sign over the set speed.
- **The route card on the left** (what to do, the arrow, the distance with its unit, the street, the bar; `ROUTE_FIXED`, as LENS's: still, the
  widget keeps its page) and **the widget on the right**, as BMW's G05 keeps it (`PAGES.hz`: now playing / trip / tyres round the four wheels;
  LENS's widget machinery, `lnWidget(G, RC)`).
- **The row under the horizon**: `COOLANT · °C`, `OIL · °C` on the left, `POWER · hp`, `TORQUE · Nm` on the right (the power from the car's torque
  and rpm, as ID8 SPORT's), each a number over a thin bar (the coolant 70-130, the oil 50-150, the power to 340, the torque to 450); dashes and
  empty bars without data, never a last value.
- **No new layer** (64 of 64): the light, the ticks and the bars are a part of the `rings` layer (WHITE RING's; each part skipped while its alpha
  is 0, the dials over HORIZON in a change between them; `u_hz`, `u_hb`; 2816 tokens, 18 uniform vectors), the sky and the floor a part of `bg`
  (`u_mw.z`; 2045 tokens). `test/model.test.js` holds the shaders' numbers to the model's `HZ`. No new signal.
- The look picker: nine looks, the status card one place. By hand only (AUTO keeps M / ID8 SPORT); without text layers M.
- Tests: `test/model.test.js` (HORIZON: the uniforms, the strings, the red from the limit, dashes), `test/layout.test.js` (its readings at their
  widest, the route card, the widget's pages; the gear's number after each letter), `test/bc.test.js`, `test/picker.test.js`,
  `test/build.test.js`, `test/engine.test.js` (the ninth look and its page): 177 tests; the zone check 112 scenes, 0 violations.

Dec 10 2026 (0.14.0, on the bench only): **ID8 SPORT: the widget in the plate, the power and the torque where it was, the range by the fuel
gauge** (the owner: "let's finish ID8 SPORT and add the details the real BMW cluster has and ours lacks: move the widgets to the middle, where the
tyre values are now, and in their place show the current consumption, or propose another idea"; then, of the ideas offered, "Power and torque" and
"Range by the fuel gauge").
- **The widget** (the trip, the range, now playing, the route card) sits in the plate's left part, where the car and its tyres were, its lines
  centred on one upright axis (`IS_WC`, x 330: the car moved there from the picture's x 407, so the trip's longest line fits between the plate's
  left edges and the red stripe). The tyres round the car are its fourth page (`PAGES.id8m`: trip / range / media / tyres); the car is drawn only
  on that page (`u_ic.w`). Its page dots under the car.
- **The power and the torque** in the widget's old place right of the rev bar: `POWER · hp` and `TORQUE · Nm`, each a number (M's squared
  numerals, in M's coolant and oil keys, which ID8 SPORT left empty) over a dashed bar from the rev bar's edge to the hairline's end, full at
  340 PS and 450 Nm (the B58's figures). The torque is the car's own (`torque`, the signal the warm-up line already reads; not seen on this car);
  the power is made from it and the rpm, P = T x n / 7023.5 (metric hp, `psOf`). The numbers are held 250 ms (`IS_PW.hold`: fewer text pushes),
  the bars follow at once; under 0 (the engine braking) shows 0, over 999 a dash; no torque (or no rpm, for the power): dashes and empty bars at
  once, never a last value. Drawn in `isrev` with its hairline, in one `put` (`u_pw`; 2991 tokens, under 3000).
- **The range** in km right of the fuel gauge's foot (`wr4`, the M font), as BMW's own cluster puts it by the fuel gauge.
- No new layer, no new signal. Not done: the current consumption (the owner chose the power and the torque).
- Tests: `test/model.test.js` (the power and the torque: held numbers, live bars, dashes; the pages), `test/bc.test.js` (the tyres page, the car
  only on it), `test/layout.test.js` (the tyres page, the bars, the range, the power and the torque at their widest).

Dec 10 2026 (0.13.0, on the bench only): **three looks redone: AMBER a copy of LENS in AMBER's colours; ID8 and CURVE wider, their gauges at
the panel's edges** (the owner: "redo three clusters: 1. ID8 wider at the edges, the numerals on the inner side instead of the outer if need be, the
tachometer and the speedometer moved from the middle to the edges; 2. CURVE wider at the edges too, its tachometer and speedometer to the edges;
3. redo AMBER as LENS in its shapes and geometry, keeping only its colour scheme: remove AMBER, make a copy of LENS with AMBER's colours").
- **AMBER** is LENS's drawing: its outline, notch, bottom, box, knots, scales (0-260, 0-7), ticks, numerals' places, the speed, the gear, the
  drive mode, the row under the dials, the widget in the right dial, the route card over the road and the type (Montserrat), with AMBER's light
  only: the glass lit amber near the value (fading below it), its flare and cream beam, the warm ticks, the deeper red end, the warm sky over the
  hills, the cream bars and icons, its warmer palette. `LNA` is `LN` with `warm: 1`; `shaders/shift.glsl` lost AMBER's own outline, ticks, bezel,
  notch, bottom, box and bars (`u_lc.w` is the light only; `u_lc.z`, the bezel, unused): 2991 -> 2687 tokens. 0.12.0-0.12.1's AMBER (the second
  picture's own outline, the dark bezel, Saira Expanded, the fuel bar's 0 / 1/2 / 1) is gone; the `ax()` set stays in the M font, unused. Its own BC
  pages (`amber:`) and its place in the picker stay.
- **ID8**: both chevrons 110 px further out (`HX_DX`: the vertex at x 40 and 1880, was 150 / 1770; the top point at x 302, the bottom at 236), their
  glass wedges to x 470 / 1450 (was 540 / 1380): the middle 980 px wide, was 840. The numerals inside the chevrons (outside there is no room now),
  each level with its tick and 47 px across from it (`OWN_SCALE.id8.dx`; the left ones' left ends, the right ones' right ends; 24 px high, were
  25), so neighbours stand a numeral's step apart down the panel (71 px) round the vertex too. A first try set them off along the normal: in the
  vertex's angle 160 / 120 / 80 and 4 / 3 / 2 ran into each other (the owner: "the numerals run into each other, think of something"). The
  coolant and oil rows with the wedge (x 222-450, was 262-524), the coolant's 20 px lower (between the 160 and the 120, not beside the 160), the
  widget 80 px further right (x 1458-1720, clear of the 4 and the 2), the cruise and limit marks over it 60 px (clear of the 5). Then (the
  owner: "the 0 and 280, the 0 and 7 went past the edges: make the scales larger up and down too?"): their end numerals stood level with the
  scale's ends, where the glass ended, half out of it. The scale runs from y 90 to 620 (was 105..605; the top point at x 316, the bottom at
  250, the slants as before within 0.2 degrees), and the glass and the edge's line go on 30 px past its end ticks (`HX.ext`, the shader's
  `u_hv.x`: y 60..650; no ticks there, unlit under the 0, the rpm's red to the top), so the 0, 280, 0 and 7 sit inside. y 60 is the most the
  hood leaves seen over the right chevron's top (x 1577); 650 is over BMW's strip.
- **CURVE**: both chevrons 39.2 px further out (`CV_A`: scaled round x 570 in place of 10, the same 1.07; the shader's `CA`), the outer vertex at
  x 38.8 (was 78); the speed and its unit, the gear, the warm-up line, the LIMIT chip and the marks under the speed with them (`CV_DX`); the cover
  and the widget in the middle stay. The top 3 px lower (y 80.3, `CV_TOP`), so the outer top corners stay in what the panel shows (the hood on the
  right, the slanted corners). Further out costs height: 50 px needs the top 16 px lower, 60 px 28.
- No new layer, signal or text layer. `test/model.test.js`: AMBER's every uniform, text place and string LENS's but its light and palette; ID8's
  numerals inside both chevrons, each level with its tick and a step apart, the widget in the right wedge; CURVE's shift and its corners in what the panel shows. 174
  tests; zone check 0 violations (84 scenes); the picker's pictures baked anew.

Dec 10 2026, **what the car showed with 0.12.2** (the owner's two photos, 10:35, -2.5 °C outside, standing in D in the car's Comfort Plus during a
CarPlay route; no log):
- **LENS on the car**, its first photo: the outline and both scales (0-260, 0-7), 2 km/h, `D`, `COMFORT+`, 1/min x 1000, the range 242 km (BMW's strip:
  242 km) and the coolant 90 °C in the row; BMW's strip whole (242 km, 10:35, COMFORT PLUS D, -2.5 °C) and BMW's green turn signal in the cowl over the
  notch. The cluster not blanked at that moment.
- **The route card fixed over the road, with the widget's trip page at the same time** (0.12.2's way): `TURN RIGHT`, the arrow right, `30 m`, the bar
  almost empty (30 m of the last kilometre), `Artsakh Ave`. The first photo of a turn read from the car (0.9.15's showed by the owner's word only): the
  kind, the distance with its unit and the street decoded right. The widget in the right dial over the gear: `TRIP`, 393 km, 12:49 h · Ø 32 km/h,
  Ø 12.3 l/100km, readable and clear of the rpm's numerals.
- **ID8 too** (the second photo): the same turn in its card in the right chevron, `0` km/h with `2` beside it (ID8 shows the gear's number in D),
  `COMFORT PLUS` over the speed, coolant 90 °C, oil 96 °C.
- Not seen yet: the tyres' and now playing's pages in the dial, a BC press during a route, AMBER.

Dec 10 2026 (0.12.2, on the bench only): **LENS's and AMBER's widget in the right dial, as large as the other looks'; their route card
fixed over the road** (the owner: "move the widgets to the right column: now it is at the bottom and very small"; then, of the route card
first put in the widget: "keep the navigation as it was, and static: after the widgets are turned it stays in its place at the top").
- **Where**: one column in the right dial over the gear, centred on it (`G.wg`: LENS x 1507.5, its label's middle at y 150; AMBER x 1441,
  y 140, its gear higher), between the rpm's numerals and the road, over the horizon. BMW's G05 keeps its widgets with the gear and the
  mode in the right gauge's inner area (the owner's manual). Under the gear there was no room: the warm-up line, 1/min x 1000 and the rpm's 0
  and its tick. 0.11.0 to 0.12.1 had it under the glass's foot, over BMW's strip, its pressures 11 px high.
- **Its pages** (`lnWidget(G)`, `LN_PAGES`, `LNA_PAGES`; BC turns them as before): the tyres round the four wheels (the info layer's car at
  0.6), the pressures 24 px high, each temperature under its pressure (as every other look's since 0.10.2; LENS had none); now playing with
  its label, the song 24 px; the trip, 30 px, its time and the average speed, the average consumption. The page dots over the label.
- **The route card** where 0.11.0 put it, in the middle over the road, but no longer a page of the widget (`ROUTE_FIXED`, `_routeCard()`):
  while a route runs it stays there whatever page BC turns the widget to, and the widget keeps its pages and dots as without a route (the
  other looks still turn their widget to the card). Its words, distance and street are info keys no page of the widget uses (`lbl0`,
  `lbl1`, `sub0`), its unit `bstV` (the M font's, in the look's Montserrat for m, km and mi): the twelve info keys are one short of the
  tyres' nine and the card's four.
- No new layer, signal or text layer: the info block's twelve keys move. `test/layout.test.js` green (the widget's every page with its
  widest strings, and with the route card over it, in every design clear of the numerals, the gear, the ribbons and the zones);
  `test/route.test.js` holds the card in one place over every page (173 tests); zone check 0 violations. The widget's layer rectangle
  now holds the wheels whole (they were cut at the top and bottom: the zone check missed it, the rectangle's corners being fractional).

Dec 9 2026 (0.12.1, on the bench only): **AMBER and LENS redrawn 1:1 after their pictures, in the pictures' type** (the owner: "redo it 1:1
as in this picture", after two tries at fitting AMBER to the panel's shape were rejected: the picture's outline grown into the room round it,
"the lines crooked, touching the edges in places, hollows in others", and an outline by the screen's edge; then "go, but fix LENS too", with
Montserrat for the type).
- **The picture's lines where the picture has them.** 0.12.0 held AMBER's glass to LENS's top and bottom and pressed it with LENS's 3 %: the
  glass ended 21 px short at the bottom, there was no rim over the top and the notch was LENS's. Now its glass line is traced in both lobes
  (they mirror each other within 2 px) and fitted with the same Fourier series round (430, 328), in the outline's px (`lnQ`: the shader's
  press undone), within 2.5 px (0.7 rms; see the smooth lines below). The bottom's line at the picture's y 608, the box under the road from its 605, the notch its own
  (the rim from y 40 down to 106 over x 603..748): `LNA.notch`, `bot`, `box`, drawn by `shaders/shift.glsl` as LENS's numbers plus AMBER's
  difference times `u_lc.w` (`test/model.test.js` holds each to the model).
- **The bezel** outside the glass 40 px on the sides, 14 px over the top and round the notch, its outer edge the picture's bright rim there
  (`lnBezel`, the same formula in the shader).
- **The scales at the picture's long ticks.** The speed's knots where the picture has its 0, 30 ... 260 (`LNA.ka`: its scale is uneven,
  0..30 and 90..120 a fifth longer); the rpm on knots of its own, a 1000 rpm each (`LNA.rk`; four more uniform vectors in `shift`, `u_r0`,
  `u_r1`, `u_q0`, `u_q1`: 20 of 20).
- **The numerals, the speed, the gear, km/h and the drive mode** where the picture has them.
- **The row under the dials** 8 px lower, as low as BMW's strip lets it (the bars end at y 652; the picture's are at 667 and its fuel labels
  under the bar, in the strip: here the 0 left of the bar and the 1/2 and the 1 over it, as 0.12.0). AMBER's widget is its own
  (`INFO_LAYOUTS.amber`, `LNA_PAGES`): the tyres, the song and the trip in the 40 px between the glass's foot and the strip, smaller type.
- **The horizon** (the haze, the hills) moved from `shift` to `isport`, with the road (`u_lv.y`: AMBER's warm glow): `shift` 2991 tokens
  (with the smooth lines and LENS's lit glass below), `isport` 2915.
- **LENS the same way** (`LN`): 0.11.0 pressed its picture by 3 % and spaced its knots 126 px apart along the outline; now its glass line is
  traced in both lobes and fitted (within 4.6 px, 1.0 rms), its bottom at the picture's y 603, the box from 602, the notch to its 125, the
  speed's knots at the picture's long ticks (`LN.ka`), the rpm on its own (`LN.rk`, 0-7, no longer the speed's knots), the numerals, the
  speed, the gear, km/h, the drive mode and 1/min x 1000 at the picture's places and sizes. Three numerals a little lower than the picture's:
  the rpm's 4 (14 px: the picture's reaches into BMW's lamps' zone), the 220 and the 260 (5 and 13 px, clear of the lit band at a high
  speed). Its row 8 px lower too, its widget AMBER's (`INFO_LAYOUTS.lens`), the assistants' marks in the lower box.
- **The type: the pictures' own.** Two sets baked into the M font: Montserrat 400 at U+E100 (`mt()`, a new font in the repo, SIL OFL 1.1,
  `licenses/OFL-Montserrat.txt`) for LENS's numerals, speed, gear and words and AMBER's numerals and row; Saira Expanded (Saira wdth 125
  wght 400, 1.13 times as wide) at U+E180 (`ax()`) for AMBER's speed, gear, km/h and drive mode. Picked by overlaying each candidate on the
  pictures: Montserrat matched LENS's 82 at the picture's size, the wide Saira AMBER's. Letter spacing from the pictures' words' widths
  (`sps`: AMBER's COMFORT spaced, LENS's tighter). The M font's atlas 512 x 1236 (pixel memory 3.70 MiB, was 3.27); the old glyphs byte for
  byte the same. `test/model.test.js` holds every glyph LENS and AMBER write to the font, and the digits' advances to the font's.
- **Not 1:1, and why:** the clock, the outside temperature and the BMW logo (the cowl: no readings there; BMW's mark is not drawn); the
  photo of an X5 (Neskuchno's own road and car from behind, LENS's); the row's lower part (BMW's strip); the picture's single tyre pressure
  ("Tire Pressure 2.5 bar"; here the four).
- **The lines smooth** (the owner: "check that no line is crooked"; measured on the renders and the fits, zoomed against the pictures).
  Found: where the glass line met the bottom's line it ended 2.3-2.5 px under it at 6-7 degrees, a wave and a step in all four corners;
  hollows in the glass line (LENS 1.7 px at 94-111 degrees, AMBER 1.7 px at -38..-21); a step of 2 px in AMBER's bezel where the glass line
  hands over to the notch's (the lobe's field is radial, the notch's square to its line); LENS's band cut square before the notch; the lit
  glass's edge stepped (a hard step at the value). Now: both series refitted convex (no hollow anywhere: the curvature held at or above 0 from
  -95 to 113 degrees), the glass line and the bottom's joined by a smooth minimum (a 25 px fillet, `LN.fil`; `lnRo` in the model draws the
  same line for the layout); the lobe's flat top (within 0.8 px of y 53.5 from x 488) handed to the notch's line over x 500-596; the band
  fading out over x 480-600; the lit edge smoothed over a pixel. The drawn line against the traced pictures: LENS 1.0 px rms, 4.6 at the
  most (at -55 degrees: the convex series' limit), AMBER 0.7 rms, 2.5 at the most.
- **LENS's lit glass as its picture's** (it was a band lit evenly, about 0.45 bright, from the 0 to the value, with dark ticks: wider and
  brighter than the picture's far below the value). The picture measured across the glass line every half degree: no even band, a glow along
  the line, thin far below the value and widening to it, white where bright and blue where faint, the glow inwards only near the value.
  Now `shift` draws that (`1.8 exp(-t / (3 + 18 s)) + 1.2 s exp(-t / 80)`, `s = exp(e / 130)`: e px along the scale from the value, t px in
  from the line), coloured from `BLU` to `GLW` with its strength, and its lit ticks white; the brightness within 0.1 of the picture's
  at 2 to 45 degrees below the value. Both looks' glow fades in over the scale's first third of a knot (no square cut at the 0; AMBER's
  faint glow there was the only change to AMBER). `shift` 2991 tokens (9 under the 3000).
- **The layout**: AMBER's ribbons follow its own notch, bottom and box; its scale in pieces of 0.05 rad (0.0125 where the bezel widens),
  each over its longest tick, and its bezel's outer edge with its own normals; the rpm's 7 of LENS 1.5 px lower, clear of the band. `test/layout.test.js` green: nothing on anything else, nothing in BMW's zones.

Dec 9 2026 (0.12.0, on the bench only): **AMBER, a new look after the owner's second picture of the lens-shaped cluster** (warm; the owner
sent it and, asked, chose "a separate new look", LENS stays as it is). Mode `AMBER`, by hand only (the picker, **Mode**, the setting), with
text layers (M without them).
- **No new layer** (64 of 64): AMBER draws in LENS's two layers, `shift` (the dials, the bezel, the horizon, the row: 2965 tokens with
  LENS's, under 3000) and `isport` (the road and the car, LENS's); one new uniform, `u_lc` (ticks per knot left, ticks per long tick right,
  the bezel's width, amber). A change between LENS and AMBER blends the outline, the knots and the light (`L.la`).
- **Its own geometry from the picture** (`LNA` in the model): the glass line (inside a dark bezel) traced by hand from the picture and
  fitted with the same Fourier series round (430, 328) (within 4.6 px; its top and bottom held to LENS's lines, so the notch and the box
  under the road join it). The speed 0, 30, 60, 90 ... 180, 220, 260 (a knot each; the 120 where the picture's tick is, the 260 at the lobe's
  end, 120 degrees), the rpm 0-7 linear up to the top (the 7 at knot 7.75). The numerals (the rpm's larger) where the picture has them.
- **The drawing:** finer ticks (each 5 km/h, the 10s middling, the knots long; each 250 rpm, the 1000s long), the long ones shorter in the
  upper part (clear of the numerals; the model's `lnTick`); a dark bezel outside the glass line on the sides, narrower upwards as measured,
  polished at its outer edge in the upper part (`lnBezel`), the glass line under it dim; the glass lit amber only near the value (it fades
  away a knot below it, as the picture's), a flare and a thin cream beam inwards; a warm glow over the hills, lower and centred; cream bars.
  The ends of both scales' ticks are thinner now in LENS too (the 0's tick was 6 px wide on one side). The dials' layer starts at y 14
  (28 before): AMBER's rpm runs up to the top, and its flare there was cut by the layer's edge (the zone check).
- **The readings and the widget:** LENS's (the speed and km/h, the gear and the drive mode, the range over the fuel bar, the coolant, the
  tyres / now playing / the trip, the route card, the assistants), at AMBER's places; its own BC page (`amber:`). The fuel bar's 0, 1/2 and 1:
  the picture has them under the bar, where BMW's strip is on this panel, so the 0 left of the bar's start and the 1/2 and the 1 over it.
- **Not drawn:** the picture's clock, outside temperature and BMW logo (the cowl; BMW's mark), its photo of an X5, its assistants' icon row.
- **The picker:** eight looks, five by two; the pictures 296 x 111 (368 x 138 before), the labels 22 / 16 px, the status card two places
  wide; re-baked.
- Where it differs from the picture: the light sits where the value is (the picture's flare for 82 km/h sits at its 90); the bezel's
  shading is simpler; a generic car; the row sits higher (BMW's strip).
- Tests: 170 (`model`: AMBER's uniforms, its blend with LENS, the shader's tick and bezel formulas as the layout's; `bc`, `route`,
  `layout`, `picker`, `build`: the eighth look).

Dec 9 2026 (0.11.0, on the bench only): **LENS, a new look after the owner's picture of a lens-shaped BMW cluster** (with 0.10.2 below,
which was never merged on its own). The owner sent the picture and, asked, chose "a new look after it". Mode `LENS`, by hand only (the picker,
**Mode**, the setting), with text layers (M without them).
- **No new layer** (64 of 64): LENS draws in two layers that never show together with it: M's `shift` (its hairline) carries LENS's dials, the
  horizon and the row under them (2566 tokens), ID8 SPORT's `isport` its road and car (2676; `u_lv`); a morph fades one look's part into the
  other's. Each part is skipped (`if`) while its alpha is 0. No texture read, no loop.
- **The outline from the picture:** the two dials are one glass outline. The left lobe is a Fourier series of the radius round (430, 328)
  (`LN.c0`, `cs`, `sn`, fitted to the picture's edge), the right one its mirror; the notch between them a measured line; the bottom lines and
  the box under the road too. The whole pressed to 0.97 of its height about y 52 (`LN.ky`, `ay`), so the row under the dials ends over BMW's
  strip (y 652). A test holds the shader's numbers to the model's.
- **The scales:** knots 126 px apart along the outline (`LN_KNOTS`, arc length); the speed 0, 20, 40, 60, 100 ... 260 as the picture (20 apart
  to 60, 40 after), the rpm 0-7 linear (the picture's own spacing is uneven), red from the car's predicted limit. The glass lit from the 0 to
  the value: a band, a long glow inwards (stronger near the value), a white flare on the outline and a line across the band at the value, a
  beam into the dial (sharp on the unlit side); ticks under the outline. The numerals in CURVE's light set (Inter Light) at the picture's
  places; 180, 220 and 260 a few px lower (260 also left), clear of the lit band; the rpm's 4 deeper in, clear of the lamps' zone.
- **The middle:** a night road (dashed lanes in perspective, fading at the dials' foot) under a hazy horizon with hills, and a car from
  behind in Neskuchno's own drawing (its shadow, tyres, body, the rear window, tail lights round the corners, the exhausts; no badge).
- **The readings:** the speed big in the left lobe with km/h under it; `D` (`S4` / `M4`) in the right one with the drive mode under it
  (CURVE's short names), `1/min x 1000` or READY / OFF over the rpm's 0, the warm-up line and LIMIT under the gear. Under the dials: the fuel
  pump, the range with km over the fuel's bar (the tank's share), the coolant with °C over its bar (40-120 °C), a thermometer; dashes
  without data.
- **The widget** (BC, under the right dial, where the picture has its tyre pressure): the tyres (four wheels, `TYRES · BAR`, the pressures
  two by two) / now playing (the song over its singer, as CURVE's) / the trip; the route card in the middle over the road; the assistants
  (limit sign, set speed, lane mark) in the box under the road.
- **Not drawn:** the picture's clock, outside temperature and BMW logo (the cowl's zone; BMW's mark), its photo of an X5.
- **The picker:** seven looks; the status card one place wide (the choice and the status two lines each); the pictures re-baked.
- Where it differs from the picture: the light sits where the value is (the picture's flare for 82 km/h sits near 68 on its own scale);
  the glass's glow is an approximation of the picture's; a generic car; the bars' colours.
- Tests: 169 (`model`: the shaders' outline is the model's, the scales' values; `bc`: LENS's pages; `layout`: every LENS reading at its widest).

Dec 9 2026 (0.10.2, folded into 0.11.0, never merged on its own; on the bench only): **CURVE's chevrons 7 % larger; the tyre pressure widget laconic in every look.**
The owner, Dec 9 2026: "the cluster itself larger, in proportion to the larger numerals" and "the TPMS widget simpler, laconic and pleasant";
asked, they chose "+7 %, all of it seen" and "in every look".
- **CURVE:** the chevrons 1.07 times as large round (10, 245) (`CV_K`, `CV_A`), y 77..642 (88..616 before): the most the panel shows. The
  numerals' +26 % would not fit: the hood is 13 px over the right chevron's top corner (5 px now) and BMW's strip starts at y 652. The numerals,
  the speed and the gear keep 0.10.1's size; the speed starts at x 448 (423), clear of the larger glass. `shaders/curve.glsl` draws at the
  picture's size and scales the panel point back (`CA`, `CK`, the model's numbers; the uniforms go back with `cvBx` / `cvBy`). Moved to stay
  clear: the speed limit sign and the cruise mark 20 px right, the warm-up line and LIMIT 20 px left, the trip and range pages' lines under the
  speed's unit, the route card's bar and street. The scales' units went (the owner: "remove km/h and 1/min x 1000 from CURVE"): no `km/h`
  after the 220, no `1/min x 1000` over the rpm scale (READY / OFF still show there, 0.9.11); the speed's own km/h after its number stays.
- **The tyres, every look:** the car (`shaders/car.glsl`, one for all) is only its four wheels now, light pills where the wheels are: no
  body, no shadow (a line drawing of the car came first; the owner: "the simplest thing", and of three drawn: "four wheels"; mgauge
  2983 -> 2187 tokens). Each pressure beside its wheel with its temperature under it, smaller and dim, and one label `TYRES · BAR` (the unit
  of the car's pressures). M: the lines under the pressures and the `bar` / `°C` stacked beside TYRES went; the temperatures carry their unit
  (`34°C`). ID8 SPORT: the dotted rings round the car, the tyres' lines and leaders and the unit after each pressure went (the label over the
  car); `isport` 2722 -> 1797 tokens, `u_iv` gone. ID8, WHITE RING and CURVE: the new car on their tyre pages. Neutral as before: no tyre
  status, no warning colour.

Dec 9 2026 (0.10.1, on the bench only): **the gearbox programme from the signal BMW's cluster shows it by; the lane keeping's every value in the log;
CURVE's numerals, speed and gear larger.** The owner, Dec 9 2026, after driving 0.10.0: in S or M the cluster still said D; with the lane assistant on,
nothing of it showed; and the cluster could be larger (asked which: CURVE, its numerals and speed).
- **S / M** (all looks): the programme now comes from `MDrive.dataDisplayGearbox.displayProgramGearbox` (`de.bmw.infotainment.misc.MDrive`, subscribed only,
  optional in app.json): `S_MINUS_PROGRAMM` 1 = S, `M_MINUS_PROGRAMM` 2 = M, `DUNKELSCHALTUNG` 0 = D. Other apps for this unit read it so on their owners'
  cars, which send no programme with the gearbox status either (their notes, MIT, facts only); Neskuchno guessed it from the gearbox status's field names,
  and this car sends none there. An unknown value or no MDrive: the old guess decides (D here), never the last programme. Each raw value is logged once
  (`gearbox programme shown: raw ... -> S`) with the struct's fields (`gearbox display fields: ...`).
- **The lane assistant**: Neskuchno shows the lane keeping (the steering wheel between two lane lines, grey or green) only from
  `DisplayDataServer.functionalLibraryData.trafficJamAssist` (the steering and lane control assistant's display data; never read on this car), and whether
  this car fills it is unknown: what it sent is in the log, but the display data's lines keep to one every 5 s and 60 in all, so a long drive could use
  them up before the assistant was switched on. Now each new value of the lane keeping is logged once (16 at most) on its own
  (`assist DisplayDataServer: lane keeping {...} -> {...}`), among the Log view's display data key lines. Nothing drawn changes; the decoding waits for
  that line from the car (test plan step 17).
- **CURVE larger** (the owner: its numerals and the speed): the scales' numerals 29 px cap (23), the speed 130 (102), the gear 120 (95), the speed's unit
  25 (21), the scales' units 20 (19). The speed starts 10 px further right (clear of the glass's edge), the units sit on their numerals' baseline, the top
  numerals clear of the top line, the drive box 3 px lower under the 0, the sign, the cruise and lane marks 10 px lower under the speed; the glass's
  dark cut line starts 72 px off the inner line (60: the larger 90 reached it). `test/layout.test.js` holds it all clear.
- Tests: `test/engine.test.js` adds the programme (decoding, MDrive first, the fallback, MDrive gone) and the lane keeping's log lines.

Dec 9 2026 (0.10.0, on the bench only): **CURVE, a new look after the owner's picture of BMW's curved-display cluster; 0.9.15's route card shown on the car.**
**What the car showed** (the owner's word, Dec 9 2026, after installing 0.9.15: "все заработало"): the CarPlay route's turns show in the looks' widgets,
so the question asked without `INCLUDE_ALONG_MAIN_ROAD` is answered. No photo or log of the replies yet; whether the turn and the distance match the phone is
not reported (test plan step 13).

CURVE (the owner: "add a new cluster 1:1 as in this picture"; mode `CURVE`, by hand only: its picture on the app page, Mode, or the setting `manualMode`):
- **Drawn** by one new effect layer, `curve` (`shaders/curve.glsl`: 2795 tokens, no texture read, no loop, 11 uniform vectors; the 64th of the 64 layers): two
  glass chevrons with silver outer edges, a lattice of triangles round the cover (one family of lines upright, as the picture's). The left one is the speed, 0 to
  220 with the picture's numerals at the picture's places (0 30 60 90 120 150 180 220 km/h, each as far from the inner line as the picture's): its band lit from
  the foot to the speed (white at the value, then peach, rose-brown at the foot), a white line and a flare where the light ends. The glass is dark above a fixed
  cut through its edge's vertex along the upper arm and lit below it, as the picture: a glint along the cut, a pale beam about 100 px off the inner line fading
  down, mauve further out, dusk at the foot, shadow along the inner line under the numerals (the picture's cut sits at the same place on both sides at 98 km/h and
  at half the right scale: it does not follow the value; the band does). The right one is the rpm, 0 2 4 6 8 (the quarters of the scale's top), its band a little
  red above the car's limit (its numerals red), with the drive mode's name in a blue box at its foot. The speed is big with km/h after it, right of the left
  chevron; `D` (in S / M: `S4` / `M4`) left of the right one; in the middle, now playing as in the picture: a cover tile, the title in amber capitals, the artist
  in white.
- **The type is the picture's**: a thin round grotesque, Inter Light (SIL OFL 1.1), baked into the M font as a third set at U+E080 (`lt()` in the model: the
  digits, `- . /`, km/h, 1/min x 1000, the gears, READY, OFF; 31 glyphs, the M font's atlas 512 x 804, was 512 x 644, the old glyphs unchanged): the scales'
  numerals, the speed, the gear and the units. The drive mode's name stays in Saira (it is small).
- **The widget** (BC): now playing first (nothing playing: `NOW PLAYING` and a dash), the trip, the range, the tyres round the car; the route card in the middle.
- **Where it differs from the picture:**
  - the drive mode's name lies flat in its box: the service's text layers are not turned, and the box grows for a long name;
  - the rpm where the picture has ePower (the X5 has none), and `1/min x 1000` (or READY / OFF) where it has `ePower %`;
  - no song progress bar or time: the car sends neither;
  - a generic cover tile, shown only while a song plays: the car sends no album art;
  - the speed sits about 30 px further right, clear of the glass's edge (the picture's touches it);
  - the right scale's band is a little red above the car's limit (the picture's ePower scale has no red);
  - a dark line along the glass's cut only where the picture shows it (60 px and more off the inner line);
  - the assistants (the sign, the cruise control, the lane) sit under the speed, and the warm-up line and LIMIT under the gear: the picture shows none of them;
  - no temperatures; BMW's bottom strip as BMW draws it.
- **The picker** is a grid of four by two: AUTO, M, ID8 SPORT and CURVE over ID8, WHITE RING and the status card (two places wide). The pictures are 368 x 138
  (485 x 182 before). Mode goes round AUTO, M, ID8, ID8M, RING, CURVE.
- **64 of the 64 layers** (16 effect layers and 48 text layers; 6 without text layers): no room for another layer. A new piece now needs one to go, or the text layers.
- Tests:
  - `test/layout.test.js` measures CURVE's pages and every drive mode's name in its box, the glass's cut as a line, the band's width on each arm;
  - `test/model.test.js`: every glyph CURVE writes is in the M font's light set, the speed's advances are the font's;
  - `test/engine.test.js`'s Show waits until every asset the engine made (the atlas, the grain and, where the service draws text, the two fonts' atlases, which
    come after them) is at the mock with all its pixels (the old timing flake: the pixels stream after the layers, and under load the 30 ms that followed were
    not always enough; five runs in five pass at a load average of 66);
  - scenes `curve_drive`, `curve_sport`, `curve_night`, `assist_curve`, `page_curve_trip` / `_range` / `_tyres`, `route_curve`, `ready_curve`;
  - the zone check is clean, the morphs to and from CURVE included.
- **The web demo** (`tools/demo_template.html`; the owner: "update the demo, take the extra elements out of it"): CURVE in it, and it opens on CURVE; the
  looks (AUTO, M, ID8 SPORT, ID8, WHITE RING, CURVE, as the picker) apart from the car's drive modes (Comfort, Eco Pro, Sport, Sport+). Taken out: the designs
  (Neon only, the default), the gear chips, the oil and coolant sliders, the ignition chip, the static hints, the caption over BMW's bottom strip and the cards
  of each version's history (four cards now: CURVE, the five looks, the route's turn, read-only).

Dec 8 2026 (0.9.15, on the bench only): **the route card: the question asks only for the kinds of events this car knows.**
**What the car showed** (the owner's two photos of the Log view's key lines, Dec 8 2026, 0.9.12 and 0.9.13, parked, a CarPlay route running; times UTC):
- **CarPlay's flag comes**: `route flag CarPlay guiding: raw true -> yes`. 0.9.14's guess (that the flag never comes) was wrong; its changes stay: they do
  no harm here and cover cars without the flag.
- **Every question was refused**: `route: asking failed: viewConfigs: [0]: viewport: includedTypes: [2]: Enum 'INCLUDE_ALONG_MAIN_ROAD' not found`; the
  health line `route no turn now (none read yet), asked 6, replies 0, failed 6` (0.9.12; 4 and 4 on 0.9.13). This firmware's (07/2020) event list does not
  know the third kind of event the question names, and the binding refuses the whole question for it: no turn was ever read, so no card.
- Also: slot 0x103 (BMW's CarPlay turn box) holds content 0x1000310 (class 0, map 1) and 0x1000314 (class 1024, map 3) while the panel shows
  (`guide_disabled 0`), 0x105 nothing; 15 layers + 48 text, fail-safes 0, pop-ups 0, rss 115 / 135 MB.

In 0.9.15 (`shared/nsk_route.js`):
- A kind of event the refusal names is left out of every later question, which is asked again at once (no wait). The log says
  `route: asking without INCLUDE_ALONG_MAIN_ROAD: this unit's list does not know it; asking for ...` (a `route list` key line on the Log view) and the
  health line ends `without <kinds>`. Should the list then refuse another kind, it goes the same way; with none left nothing more is asked and the log says so.
- The unit's own list of kinds is not read ahead: its interface config is in BMW's format, not known here, and the refusal names the kind exactly.
- Without `INCLUDE_ALONG_MAIN_ROAD` the list gives no "keep left / right along the main road" events; turns, forks, exits, roundabouts and the
  destination are other kinds.
- Not on the car yet: whether this firmware answers the question without that kind, its replies' shape (the first replies are logged), the turns and
  distances against the phone, the `route` layer on the KOMBI (test plan step 13).

Dec 8 2026 (0.9.14, on the bench only): **the route card: CarPlay's route found another way; every merge to `main` raises the version.**
The owner, Dec 8 2026: **with 0.9.12 installed the CarPlay arrows did not show.** No log of it yet. The likely break, from the code and from other
apps' notes for this unit (facts only): Neskuchno asked for the turns only once CarPlay's `projectedGuidanceActive` said yes (or BMW's own guidance
was active, which stays INACTIVE during a CarPlay route). An app proven on a G21 with Apple Maps (Nov 2026) logged a whole CarPlay route without
that flag ever coming, and it counts a route by the guidance's `guidingProvider` (`CAR_PLAY`) too; another one finds units whose flag has a getter
but no notifier (no change is ever sent, and Neskuchno read it once, at the start). So, in 0.9.14:
- `Guidance.guidingProvider` is read (`rs`, `_optional` as its interface; `NONE`, `CAR_PLAY`, `ANDROID_AUTO`, `CAR_LIFE`, `OTHER` by name or number):
  a route runs while it names a phone, until CarPlay's flag has said yes once (a car that sends the flag ends its routes with it).
- The route flags (CarPlay's, the guidance's) are re-read every 2 s with their getters, as the speed is: a field without a notifier still gets read.
- The provider can stay `CAR_PLAY` after a route is cancelled, so the card now goes after 15 s without a turn (the widget shows its page, the card
  comes back with the next turn); the questions go on once a second while the provider says so.
- The Log view's key lines start with what this matters for: `unit lacks` (what the build left out for this unit: `this unit has no ...`),
  `route flags` (the raw values, the provider's too), `route` (the route's start, with what said so, its end, the card going) and `route list`.
  A photo of that screen during a CarPlay route tells which link broke, if the card still does not show.
- Not on the car yet: whether this car sends `guidingProvider`, the flag, or answers `queryContent` at all (test plan step 13).
- **Releases**: mgu Store installs a new commit only under a new version (the owner's photo of the Store, Dec 8: a commit under the version
  installed shows as `<version> -> <commit hash>`; the ID8 SPORT redraw of Dec 6 never reached the car so, and the demo PRs here were merged the
  same way). `CLAUDE.md` has a Releases section; `test/release.test.js` (3 tests): the version is x.y.z; this entry, `README.md` and `README.ru.md`
  name it; a branch that differs from `origin/main` in any tracked file has a higher version than main's (skipped without git or `origin/main`).

Dec 8 2026 (0.9.13, on the bench only): **the app page is a look picker** (the owner: "a menu with previews; I tap one and switch", in place
of pressing Mode round the looks). The page is a grid of three by two inside the part the car shows (x 12-1588, y 38-520): AUTO, M, ID8 SPORT over ID8,
WHITE RING and the status card (`shared/nsk_picker.js`):
- Each look is a **picture of it**, 485 x 182, baked from the bench renderings of its drive scene (`tools/bake_thumbs.py` writes `shared/nsk_thumbs.js`:
  a 256-colour palette and deflated indices, 177 KB of source, about 1.8 MB as RGBA once the page shows). AUTO's place shows M and ID8 SPORT side by side
  under SPORT · SPORT+ and ALL OTHER MODES, the one AUTO shows now lit (a green dot) and the other dimmed: what the car's drive mode picks even while a
  manual look is chosen. The chosen look is framed in blue with a tick by its name; the one on the cluster carries an `ON` mark while Neskuchno shows.
- **A tap on a picture**, or the iDrive controller turned onto it and pressed, chooses it: the same settings the Mode button set (`modeSource`,
  `manualMode`), so a look shown morphs to the new one at once; the choice is logged (`look picked on the page: ID8`). Show and Hide are unchanged.
- Taps reach the page only where the kit runs the screen (the Store's renderer `mgu-render/1`, the full-screen layout, which the car had on Dec 7: the
  Log view's photos were cut to that part); there the Mode button is left out of the bar. On the HMI's own PNG page (no renderer) the Mode button stays
  and goes round the looks as before, and the page frames the choice.
- The status card says what the page said before: SHOWING / OFF / OFF (fail-safe), the choice (`AUTO: now M · follows the car`, or `ID8 · shows M
  (no text layers)`), the engine's status and the signals, wrapped to two lines each.
- `test/picker.test.js` (8 tests): the grid inside the part shown, nothing on anything else, the pictures, choosing, the words fitting, the page's pixels;
  `test/build.test.js` checks the built app's page in the stub head unit. `node tools/make_page_preview.js` draws `preview/page_picker*.png` as the software
  path does. No new layer, no signal, nothing on the cluster: the pictures are the app page's only.
- Where the HMI shows the page as a PNG (no renderer) the page now draws 2 frames a second, not 4: with the pictures a frame is about 2.5 times the
  work (17 against 7 ms on a PC), so the page costs about what it did. Where the renderer shows it nothing changes (a frame's recording: about 0.1 ms).
- The manifest's words caught up with 0.9.12 (the widget on the right; the BC button's setting named the old places).

Dec 8 2026 (0.9.12, on the bench only): **the widget on the right in every look, as BMW's own G05 cluster** (the owner, after the study of the G05's
cluster (its owner's manual) and a proposal sheet: "да, делай по G05, виджет справа во всех темах"). BMW keeps the on-board computer's widget
right of the middle, by the rev counter; so does each look now:
- **ID8**: the info block's three bottom cards became one card in the right chevron (1.15 times the bottom layout's card); the gear moved from the right
  chevron to beside the speed (READY / OFF under it, the LIMIT chip under the speed). Pages: range (the fuel by its label, the consumption under it) / trip
  (four rows, each with its unit) / tyres (round the car) / now playing / nothing.
- **ID8 SPORT**: the widget right of the leaning rev bar, its left edge leaning with the bar, between the hairline (moved to y 266, out of the lamps' zone)
  and the gauges' tops; the car and its tyres stay on the plate on every page. Pages: trip / range / now playing.
- **WHITE RING**: the right dial (boost's) is the widget: boost is its first page; off it the boost scale, the turbo and - / + go and the page's words take
  its keys; boost's five dots are the page dots, always shown, twice the size. Fuel and, new, the range stay in the far left dial. Pages: boost / trip (the
  length in boost's big numerals) / tyres (round a small car) / now playing.
- **M**: its right wing already was the widget; nothing moved.
- The route card (0.9.10) follows the widget in each look. Saved pages of 0.9.11 that are gone (`info:main`, `id8m:tyres`, `ring:fuel`, `ring:range`)
  read as the first page. No new layer (63 of 64), no new signal; `shaders/info.glsl` scales its page dots (`u_ps`), `shaders/wring.glsl` hides boost off its
  page (2893 tokens). `test/layout.test.js` now also fails a string wider than its text layer (the service cuts it): it found M's tyre temperatures 3 px
  too wide and the M route distance 20 px too wide (both from before; fixed). Tests: `test/bc.test.js` and `test/model.test.js` rewritten for the pages;
  previews `page_*`, `route_*` and `id8_drive`, `id8m_drive`, `ring_drive` show the new places.

Dec 8 2026 (0.9.11, on the bench only): **READY and OFF in the tachometer, as BMW's own cluster** (the owner, after a study of the G05's own
cluster: "3. это тоже нужно добавить"). The G05 owner's manual: the rev counter shows OFF in standby (ignition on, the engine not running) and
READY while Auto Start/Stop has the engine stopped and will start it again. Neskuchno shows **READY** at vehicle state 10 (FAHREN, drive-ready) with a valid rpm
under 300 that has held 0.8 s (the 0 while the engine cranks is not READY), **OFF** at state 7 (PRUEFEN_ANALYSE_DIAGNOSE, ignition on) with a valid rpm under 300;
no word with a missing or stale rpm, an unknown state, during a mode change or the start-up sweep. The word takes the rev counter's unit text (M: `1/min x 1000`
at the right rev counter's foot; ID8 SPORT: `RPM x 1000` over the rev bar; WHITE RING: `x1000 r/min` in its plate); ID8, which has none, shows it under its
gear, over the LIMIT chip (the `bstL` key, empty there before). No new layer (63 of 64), no new signal: the vehicle state was read already (the switch-off
guard). The engine logs each change: `tachometer word: READY (vehicle state 10, rpm 0)`. Tests: `test/ready.test.js` (4), one engine test, the layout test
measures ID8's word; previews `ready_m`, `ready_id8`, `ready_id8m`, `ready_ring`, `off_m`.

Dec 8 2026 (0.9.10, on the bench only): **the route card: the next turn in every look's widget** (the owner: BMW's CarPlay turn box does not show over the
panel, and a see-through window onto it would show one look's layout through another's: "think how to draw them"; then "Да, делай, разрешаю queryContent").
- **The one method call, by the owner's word:** `GuidanceEventList.queryContent` (instance `Main_Instance`), a question that changes nothing, asked once a
  second only while a route runs (CarPlay's `projectedGuidanceActive`, or BMW's own `guidanceState` ACTIVE; both read-only, `_optional`), Neskuchno shows and the
  setting `route` (default on) wants it. The kit's `query()` asks only what its frozen `QUERIES` names; anything else is refused before the native binding is
  touched (a test asks for another method, another interface and inherited names). `shared/nsk_route.js`: the first event that is a manoeuvre is the next
  turn (turns, U-turns, roundabouts with their exit and angle, forks and motorway exits, keep / move, the destination and a stop, ferries; a direction the
  catalogue does not name is a "follow the route" dot, never a guessed arrow); the distance as the car writes it with its unit; the street. A turn counts for
  3 s after its reply, then dashes; a reply asked before the route ended is dropped; failures wait 2 s to 30 s. The log has what to do and the replies' shape,
  never a street (its length only); the Log view's key lines have `route list` and `route flags`.
- **The card**, in each look's widget, in its own manner: M's right wing, ID8's bottom card, ID8 SPORT's plate, WHITE RING's left dial. The words, the arrow
  (a new small layer `route`, `shaders/route.glsl`: no texture, no loop, 1955 tokens; a 1 px rectangle and alpha 0 while no card shows), the distance, a bar
  that empties over the last kilometre (the look's accent; WHITE RING: white), the street. The widget turns to it when the route's first turn is read (a
  route whose turns never come, Waze, leaves the widget alone) and back when the route ends; BC goes from the card to the page shown before it and on, after
  the last page back to the card (its dot the first); the card is never saved. Needs the text layers and the info block.
- **63 of the 64 layers** (15 effect layers and 48 text layers; 6 without text layers): room for one more.
- **Not seen on this car (firmware 07/2020):** whether it answers queryContent, the replies' shape (seen on a G21 with Apple Maps by other projects' notes;
  logged here), CarPlay's flag and the guidance state's values (logged raw), the arrow on the KOMBI. Waze sends the car no turns.
- Tests: `test/route.test.js` 13 (the decoder, the question's timing, staleness, failures, the log; the card in every look, BC, the setting), the engine (the
  route card end to end), safety (the one question), build (the manifest's one method), layout (the card in every look and design): 141.

Dec 7 2026 (0.9.9, on the bench only): **the Log view's key lines in full, its codes inside the part of the page the car shows.**
- **Key lines first**: Log's first press shows, large (22 px) and wrapped, the newest CarPlay turn box lines (3), `KOMBI slots shown` (2), cluster-render's
  target event (2), the snapshot (`log opened ...`) and the display data lines (4), each in full; what does not fit is left out by priority and the screen says
  so. One photo of it, read by eye, answers the CarPlay check (test plan step 12). `shared/nsk_logqr.js` keyLines / wrapText / drawKeys.
- **The QR screens follow**, every code inside x 12-1588, y 38-520: version 23 at level M (109 modules, 468 px at 4 px a module with the quiet zone; 0.9.8:
  version 26, 516 px, too tall), two a screen at x 650, y 45; the left column's lines are cut to its width (0.9.8: 46 characters). About a quarter more codes for
  the same log (0.9.8's 30 would be about 37). On the bench with the car's geometry: 2 of 2 codes read on each screen tried (0.9.8: 0 of 2).
- Tests: `test/qr.test.js` 8 (the key lines, too many of them, nothing drawn outside the part shown), the build test (the key screen, then a QR screen): 126.

Dec 7 2026 (0.9.8, on the bench only): **the log as QR codes, the drive mode by name, the turn box's slot in the log.**
- **Log as QR codes** (the owner: photographing the log's text pages is impossible for its size). Log shows the log newest first as QR codes, two a screen
  (version 26, level M, 4 px a module); each code stands alone (`NSK1:<export>:<n>:<of>:<base 32 of the raw-deflated lines>`), about 45 lines each, the whole
  96 KB tail in about 8 screens. `shared/nsk_qr.js` is our own encoder (alphanumeric and byte modes, every version, level and mask): on the bench its matrices
  equal segno's for 296 of 322 cases over every version, level and mask, the other 26 differ only where segno adds a padding byte the standard does not
  (both decode the same), and zxing-cpp reads all 322. `tools/read_log_qr.py` reads the photos back (zxing-cpp); simulated photos (tilted, blurred, noisy,
  JPEG, down to 2.2 px a module) read whole. The snapshot line says the version now (`log opened, version 0.9.8: ...`).
- **The drive mode by name**: `COMFORT` (seen) and the other modes spelled the same way (not seen) map as the numbers do; an unknown word is still a dash.
- **The CarPlay turn box's slot** (0x103 / 0x105, content 0x1000310, cluster-render's README) is logged as it changes whether shown or not (`CarPlay turn box
  ...`, 40 lines a Show), and the health line has it (`turn box ...`).
- Tests: `test/qr.test.js` (6), the drive mode by name (model), the turn box (engine), the QR screen in the stub head unit (build): 124 tests.

Dec 7 2026 (0.9.7, on the bench only): **a check for navigation under CarPlay** (the owner's route guidance is CarPlay's). No arrows of ours: during a
CarPlay route BMW's navigation stays inactive (its `Guidance` interface is empty), and the phone's turns reach the head unit only through a method call
(`GuidanceEventList.queryContent`, seen on another firmware), which the read-only rule (only `watch()`) does not allow. CarPlay does send turn-by-turn to the car,
and the cluster's own direction list comes from it; others' notes say the cluster draws that list above third-party layers. So BMW's own turn box is
expected over the panel, not tested. To see it on the car the engine now logs, read-only: the KOMBI's shown slots as their set changes (`KOMBI slots shown`,
60 lines a Show at most), so the slot the turn box takes can be found, and the panel target's `guide_disabled` as cluster-render sends it (`target panel ...
guide_disabled 1 / 0 / -`; cluster-render's `guide_hold` can hold BMW's turn box back; Neskuchno does not set it). Nothing gives way to the turn box yet:
the photo decides whether anything must. `docs/PARKED_TEST_PLAN.md` step 12; `test/engine.test.js` (118 tests).

Dec 7 2026 (0.9.6, on the bench only): **the ribbon layers taken out** (`dial_l`, `dial_r`, `shaders/dial.glsl`), which no look drew after SPORT went.
- **Checked first:** every look left draws with its own layers (M: mside, mgauge; ID8: hexa; ID8 SPORT: isport, isrev; WHITE RING: rings, wring), and
  on the bench the ribbons had a 1 px rectangle and alpha 0 in every look, every design, every change between two looks (a change of mind half way
  included), the car's drive modes in AUTO, the start-up sweep and on a service without text layers (the 0.9.0 looks show M there): 100,100 frames.
- **Two layers freed: 62 of the 64** a client may have (14 effect layers and 48 text layers; 6 without text layers). Room for two new pieces.
- Gone with them: the model's spline knots, the ribbons' styles, colour zones, stagger and rectangles, and the designs' ribbon numbers (plates, halo,
  glow, width, numeral ink). The glyph atlas stays: the temperatures, speed and gear layers read it.
- **Nothing on screen changes:** in every preview scene (42, and 24 caught mid-change) every other layer's shader, rectangle and uniforms are the same as
  in 0.9.5. A mode change still takes 1.1 s: one look's layers fade into the other's, the layout moves. In the middle of a change the layout test's lines
  are now both looks' own (the ribbons' before; the test checks settled looks).
- The budget test's guard on the ribbon shader (under 3000 tokens, 8 texture reads, a quarter of 0.2.0's loop load) now holds for every shader; the
  largest is `wring` (2988 tokens, no texture read).
- Not run on the car, like 0.9.1 to 0.9.5.

Dec 7 2026 (0.9.5, on the bench only), the owner: "1. remove the SPORT cluster 2. make WHITE RING and ID8 SPORT larger".
- **SPORT taken out.** The car's Sport and Sport+ show M (the default and the fallback); a choice of SPORT saved on the car shows M; the Mode button
  cycles AUTO, M, ID8, ID8M, RING. Gone with it: its arch, its boost bar (WHITE RING's boost dial keeps the sport display's boost), the info block's
  bottom layout in it (ID8 keeps its own), its previews. No layer was freed: the ribbon layers (`dial_l`, `dial_r`, `shaders/dial.glsl`) stay, though
  every look left has its own layers, so the ribbons now only ever send a 1 px rectangle (a later change may drop them and free two layers).
- **WHITE RING larger:** the rev counter 1.08 times as large (radius 250 -> 270), the speedometer and boost 1.079 (215 -> 232) and 41 px higher, their
  tops level with the rev counter's; fuel and the temperatures as large as they were, 29 px further out (fuel's left bezel just past the panel's edge,
  the temperatures' arcs and their hot ends still on it). Every word and number in a dial grows with it. The five already spanned the panel's width,
  so that is about as large as they go in a row; larger would cut the small dials' scales off at the panel's edges.
- **ID8 SPORT larger:** the plate and everything on it (the car, its tyres' lines and numbers, the gear, the speed, the pages) 1.12 times as large round
  the foot of its right end: its bottom and the rev bar stay, its top rises from y 157 to 106 (its edge passes under the cowl, where no reading is) and
  its left point goes from x 174 to 47. The drive mode's box, the limit sign and the cruise and lane marks (their size unchanged) moved along the bottom,
  under the plate's bottom left corner. The rev bar and the gauges are unchanged.
- Not run on the car, like 0.9.1 to 0.9.4.
Dec 7 2026 (0.9.4, on the bench only): **the BC button turns the widgets' pages** (the owner: the widgets should change on a press of BC; now
playing in every list; WHITE RING's left dial, the fuel, becomes pages with the fuel among them). A short press (under 1 s, counted when BC is let go)
turns the shown look's widget to its next page; a longer hold is left to BMW. The pages: SPORT and ID8's info block main / trip (four columns: the
trip, its time, the average speed, the average consumption) / tyres (round a larger car, each temperature outside its pressure) / now playing / nothing;
M's right wing averages / trip / now playing (the left wing's tyres stay); ID8 SPORT's plate tyres / trip / range / now playing; WHITE RING's left dial
fuel / range / trip / tyres (round a small car) / now playing. Page dots show for 2.6 s after a press, then fade. Each look keeps its page, saved in
`bcPage` (no setting of the settings screen; a new setting `bcButton` turns the pages off). The pages need the text layers and the info block, else each
widget shows its first page. **No new layer** (64 of 64): a page moves the info block's twelve text layers and sets their strings; the info layer draws the
dots, the cards, the car and the ring; M's bars move off the panel, ID8 SPORT's car and tyre lines and WHITE RING's fuel scale are switched off by a uniform.
**Not seen on this car:** the press is read from `de.bmw.body.Light` IndicatorSteeringColumn(Complete), member operationColumnStalks, bit 64 while BC is
held (other apps' notes for an X3 G01 LCI and an iDrive 7 5 Series; facts only). Whether this G05 sends it, and whether BMW's own BC page changes with the
same press, is unknown: every raw value of the field is logged (60 lines), every press too, and the health line counts the presses. Also fixed: a text layer
keeps the glyph count it was made with, so a Show in M made SPORT's now-playing lines 16 glyphs long; the info text layers now hold the same count in every look.
Dec 6 2026 (0.9.3, on the bench only), the owner's notes on the looks: **ID8 larger** ("small, make it as big as the screen": the chevrons 1.15
times as tall, y 105..605, their vertex 45 px nearer the panel's edge, the numerals, the speed, the gear and the temperatures a fifth to a quarter
larger, the info block's cards 1.15 times); **one car in every look** (ID8 SPORT's blue car was too busy: M's car from above, now
`shaders/car.glsl`, is drawn in M, ID8 SPORT and the info block's tyre card, where a red outline was; M's previews unchanged to the pixel);
**WHITE RING's smaller dials larger** (fuel and the temperatures 1.13 times, the speedometer and boost 1.12; as large as they go with each
scale clear of the dial in front and nothing past y 649; every word in a dial grows with it) and **no speed limit sign in WHITE RING** ("not
needed"): the speed sits in the speedometer's middle, a tenth larger, the cruise and lane marks centred under it. The other looks keep the sign.
Dec 6 2026 (0.9.2, on the bench only): **FIVE DIAL taken out** (the owner: "удали тему 5 dial"). A choice of it saved on the car shows M; the Mode
button cycles AUTO, SPORT, M, ID8, ID8M, RING. The rings layer keeps WHITE RING's dials only: FIVE DIAL's needle dials and temperature bars left
`shaders/rings.glsl` (2602 -> 1300 tokens, its loop load 1698 -> 848; WHITE RING's previews unchanged to the pixel). The ID8 SPORT previews were
regenerated (they still showed the look before its redraw).
Dec 6 2026 (0.9.1, on the bench only, see "ID8 SPORT redrawn"): **ID8 SPORT redrawn after the owner's picture "ID8 Sport"** (a new layer `isrev`: 64 of
the 64 layers a client may have).
Since 0.9.0 (Dec 5 2026, on the bench only, see "After 0.9.0"): **M redrawn after the owner's ID7 Sport picture** (boomerang rev counters to 8,
corner arcs for the coolant and the oil, the car from above with the tyres' pressures and temperatures, the averages' bars) and **the car's Comfort shows
ID8 SPORT** (the owner's answer; M without text layers).
Version **0.9.0** (see "What changed in 0.9.0"): **four more looks**, by hand only: ID8, ID8 SPORT, WHITE RING, FIVE DIAL; **the cruise control's set
speed and the speed limit sign** on every look; Neskuchno **gives way to BMW's assisted driving view** (cruise control, lane keeping); **COMFORT taken out**
(the owner, Dec 5 2026): M then showed for the car's Comfort, Individual, Eco Pro and Adaptive (ID8 SPORT since, see "After 0.9.0"), and is the default and the fallback.
0.8.0: **the warm-up line** (how long until the oil, and the gearbox oil when the car sends it, is warm; a warm mark on
the oil bar) and **a turbo cool-down countdown in P** after hard driving.
0.7.0: **three looks** (COMFORT, SPORT, M), the car's own drive mode on each, SPORT's boost bar, COMFORT larger, M lower.
0.6.0: **M redone as on the M8's photo**: two boomerang rev counters with a divided rim, the M8's squared numerals (a second
text font), side screens. 0.5.0 brought M in EFFICIENCY's place, drawn as the M cars' own cluster. 0.4.0 (below) brought COMFORT in the manner of
BMW's M cars' cluster (F95 X5 M), SPORT with MOTORSPORT's arch in harder red / blue colours, the check that nothing sits on anything else in any mode or design, and four
designs in the settings; **Neon** is the default since 0.6.0 (the owner's pick; Bold before).
Last full run (Dec 8 2026, 0.9.10): `node test/run_all.js` green but for engine timing asserts (model 24, bc 13, route 13, layout 2 (every look, design and page, the route card), engine 47, safety 10, build 4, logbook 4, qr 8, warmup 9, zones 2, budget 5 = 141 tests; the machine was loaded (load average about 60) and engine.test.js failed 1 to 12 Show / Hide timing asserts a run, as 0.9.9's own commit did on the same machine at the same time; the route card's engine test passed every run), the pixel zone
check 46 scenes and 24 mid-morph scenes (every ordered pair of the four looks at 35 % and 65 %), 0 violations; eslint (ES2017) clean. `test/engine.test.js` has a timing flake that 0.4.0 has too (about one run in four fails one or two Show / Hide timing
asserts against the mock; checked on the 0.4.0 commit): rerun it.

## ID8 SPORT redrawn (Dec 6 2026, on the bench only)
The owner: "Id8 sport: не сходится с дизайном", with a picture of it. Measured on the picture, drawn in Neskuchno's own shaders (nothing traced or copied):
- **The plate** (`isport`, rewritten, 2965 tokens, 15 uniform vectors, no loop, no texture read): a six-sided deep blue plate pointing left and right, cut by
  two gaps that lean with the rev bar; left of the first the car seen from above (blue, its front up) in dotted rings, a red stripe fading downwards, each
  tyre's line (neutral grey, brighter at its left end while its pressure is known: the picture's green would be a tyre status Neskuchno does not
  read, SAFETY.md rule 3) with a leader to the car; between the gaps a black band with the gear (`D6`) and the speed under it with
  km/h after it (both clear of the second gap and its line; NO DATA under the speed); light blue edges; the drive mode in a leaning box at the bottom left, sized to its name.
- **The rev bar and the gauges** (a new layer `isrev`, 2858 tokens, 11 uniform vectors, no loop, no texture read): a tall bar leaning right, 0 to 8 (the next
  even thousand over `rpmMax`) with RPM x 1000 over it; lit red from the foot up to the rpm, warmer from the predicted limit, white in the shift flash, a white
  line at the rpm; dark red wavy lines above it; a red stripe with a tick at each thousand, the squared numerals beside it (from the ceiling in red); a
  hairline to the right; **the coolant gauge** (50 at its foot, 100 half way, 160 at its top) and **the fuel gauge** (0, 1/2, 1/1 of 83 l), slanted bars in
  seven segments, lit in whole segments (the nearest; one at least above the foot), the coolant's from the segment that holds 115 °C in red (lit from about
  117 °C), with a thermometer and a fuel pump beside them.
- After an independent check against the picture: the lit fill brighter, warmer from the predicted limit (lower on cold oil, as the LIMIT chip says),
  paler from the shift point (the shift-soon cue) and flashing white at the limit; the white rpm line crosses the red stripe; the ticks hide under the
  lit fill; the numeral at the rpm white, the others grey; the gauges' right edges bright; the dotted rings closer to the car.
- After a second independent check: **a gauge without a value shows its empty dim track in a dim outline** (SAFETY.md rule 6; a mark in its middle read
  as 100 °C or half a tank); the segments light whole; the tyres' lines neutral (no green); km/h and the speed clear of the second gap's line (the
  layout test now has the plate's gaps as ribbons); the head and tail lights on the car's body; on the way to SPORT the look going out keeps its own
  text places and strings as they fade (M's corner readings flashed and the gear and the speed jumped before).
- The tyres: each pressure with its unit after it and its temperature under it (a dash where unknown); the temperatures follow the info block's setting.
- **Gone from this look, as in the picture**: the range, the average consumption, the trip and now playing, and the oil temperature (its warm-up line and
  LIMIT chip stay, under the plate). SPORT and the other looks keep them.
- The limit sign, the cruise set speed and the lane mark in a row at the bottom left, by the drive box.
- Layers: 16 effect layers and 48 text layers, **64 of the 64** a client may have (8 without text layers): the next new piece must share or replace a layer.
- Traffic: the measured mode change (ID8 SPORT to SPORT) is now 101.0 KB/s (98.6 KiB/s), just under the budget test's mark of 100 KiB/s.
- Tests: the layout check measures this look's tyres at their widest and its leaning bar and gauges as thin ribbons; a new check fits every drive mode's
  name (with S or M after it) inside its box with the font's own widths. SPORT's km/h now keeps its place on the shelf in a mode change (it slid left before);
  M's temperature slots, fading out on the way from M to SPORT, carry M's strings (COOLANT was cut to LANT in M's narrow slot).
- Not on the car: none of it has run on the KOMBI (two layers redrawn, one new layer, 64 layers in all).

## After 0.9.0 (Dec 5 2026, on the bench only)
- **The car's Comfort shows ID8 SPORT** (the owner's answer: "Да, ID8M в Comfort"): AUTO gives SPORT for Sport and Sport+ and ID8 SPORT (`ID8M`) for
  Comfort, Comfort+, every Individual, Eco Pro and Adaptive; on a service without text layers ID8 SPORT falls back to M. M stays the default `manualMode` and
  the fallback while the drive mode is unknown.
- **M redrawn after the owner's ID7 Sport picture** (a screenshot of a paid product's tile; measured on the picture, drawn in Neskuchno's own shaders, no
  code or asset of it copied; its BMW roundel, telltale icons and road picture are left out or replaced by words):
  - the rev counters (`mside`, rewritten): two mirrored boomerangs, each a band of dark brushed fibre between a white rim and a bright inner line, both
    edges fitted to the picture (hyperbola branches), the scale 0 to 8 (the next even thousand over `rpmMax`), the squared numerals 0 2 4 6 8 inside; long
    ticks at the even thousands, shorter at the odd ones, twelve small ones between; the band lit from 0 up to the rpm with a red bar at it and a red glow
    over it; the red end from the ceiling as a stripe in the band with a red glow beside the rim, amber under it from the predicted limit; a dark end under 0;
  - in the middle: the gear letter big (D with the gear's number left of it, `6D`; P, R, N alone), a rail under it with white end pieces and a grey
    triangle either side (the `shift` layer, never lit), the speed under it with km/h, the car's drive mode under the cowl, "1/min x 1000" at the right
    rev counter's foot;
  - the corner arcs (a new layer `mgauge`, 2962 tokens, no loop, no texture read, built only with text layers): the coolant bottom left, the oil bottom
    right, each a white rim on a superellipse fitted to the picture, a dark track with ticks, a blue mark at the cold end, red from the hot mark, an inner
    line lit up to the value with a glow, a red needle; the value over °C inside, COOLANT / OIL over the arc's top (words, not the picture's icons); the
    oil's warm mark (0.8.0) on the oil arc;
  - the left wing: the car seen from above (grey body, glass, neutral wheels, never coloured as a warning) with the four tyre pressures and, under them,
    **the tyre temperatures** (new signal, below); the pressure and temperature units beside the car; the speed limit sign, the cruise control and the
    lane mark under it;
  - the right wing: the average consumption over a bar (0 / 10 / 20 l/100 km; 0 / 30 / 60 mpg) and the average speed over a bar (0 / 50 / 100), white fills;
  - the background: dark wings with a lit top edge and a road in perspective under the speed (`bg`, only in M).
  - Gone from M with it: the side screens of 0.6.0, the range and now playing (M has no room for them; every other look keeps them), the two temperature bars.
  - Its text keys: the info block's 12 keys carry the wings' words and values; `wr0`..`wr3` the tyre temperatures, `wr4` / `wr5` COOLANT / OIL; the
    scale keys the rev counters' numerals and the bars' scales; `bstV` the gear's number, `bstL` the rev counters' unit.
- **Tyre temperatures** (TPMS `statusTyreTemperature`, optional, whitelisted and in app.json): raw - 40 in the car's temperature unit (as two other apps for
  this unit read it; not confirmed on this car), 65532 and up mean none; the unit from `statusNewCurrentUnitsStatusExt.unitOfMeasurementTemperature`
  (°C / °F); the first raw message is logged once. Shown only in M.
- **A tyre the car reports as none is a dash at once**: before, a tyre pressure kept its last value until its 10-minute age limit (the handler stored only
  valid values); now an explicit none is stored, for the pressures and the temperatures (the "never a last value" rule).
- Traffic: a look's own layer (and `shift`, `temps` when only one end shows them) keeps its own look's colours while it fades in a mode change (the blend
  cost a message per colour per tick and was not seen); the arcs have no start-up sweep. The measured mode change (Comfort to Sport, now ID8 SPORT to SPORT)
  is 99.6 KB/s, the start-up 292 messages/s, under the budget test's marks.
- 15 effect layers and 48 text layers, 63 of the 64 a client may have (8 without text layers). Every shader under 3000 tokens (`mgauge` 2962, `mside` 2737).
- What differs from the picture: no BMW roundel, no telltale icons, no road picture (a drawn road instead); words instead of the coolant and oil icons;
  Neskuchno's fonts: the M8's squared numerals stay (the picture's are rounder; the owner, asked, kept the squared ones, Dec 5 2026); the scale ends at 8
  for the default 7000 rpm (the picture's car too). Nothing of it has run on the car.

## What changed in 0.9.0
The owner asked for the designs of Iterio's Clusters (a paid, closed product for these cars: White Ring, Five Dial, ID8 Road, ID8 M, ID7 M Sport). Its source
and its pictures are not public, so nothing of it is copied or traced: the four looks below are drawn in Neskuchno's own way after BMW's own clusters,
with the same names for the same ideas. ID7 M Sport is the M look Neskuchno already has. Done on the bench:
- **ID8** (the curved-display cluster): two chevrons at the sides (the left one the speed 0-280, the right one the rpm, its mirror image), each a glass wedge with
  a silver edge lit along it up to the value, ticks inside, the numerals outside; a faint triangle mesh behind the big speed in the middle; the gear in the right
  wedge with the LIMIT chip under it, the temperatures (word, value, bar) in the left one; the info block under the speed.
- **ID8 SPORT** (the look `ID8M`; redrawn after the owner's example pictures of Dec 5 2026, in Neskuchno's own drawing, nothing traced): a wide arrow
  pointing right; left of a slanted divide, parallelogram tiles in deep blues, lighter round the car seen from above, the four tyre pressures round the car;
  a red stripe on the divide; right of it a dark plate with the gear (`D6`) over the speed; right of the arrow a tall slanted rev bar lit red from the bottom,
  its top from the ceiling in a brighter red, amber dashes from a lower predicted limit, white at the shift point, the squared numerals beside it; the coolant
  and oil bars and range / now playing on the right. Its own layer `isport` (`shaders/isport.glsl`, 2899 tokens, 17 uniform vectors, no loop, no texture read).
  Redrawn again Dec 6 2026 after the owner's picture (see "ID8 SPORT redrawn").
  The earlier ID8 M (neon chevrons round a hexagonal plate) is gone; `hexa` now draws ID8 only (2088 tokens).
- **WHITE RING** (redrawn again Dec 5 2026 after the owner's detailed picture of it, as close to it as Neskuchno's own drawing goes, nothing traced):
  five round dials in a row, black faces with thin bright bezels:
  - fuel: its share of the tank in big digits (the car sends litres; 83 l is the G05 xDrive40i's tank), a fuel pump, an arc from E up to F with its ticks,
    red near E, a red pointer;
  - the speedometer, 0-260 km/h: a tick every 2 km/h, the numerals every 20, the speed in digits with km/h, a red mark at the speed and a green one outside
    it at the cruise control's set speed; the set speed in green over the speed, the speed limit sign beside it, the cruise and lane marks under it in the
    picture's lime green;
  - the rev counter in the middle, 0-8: dark numerals on a wide white band, a thin circle round it with a tick every 1000 rpm (a short one every 500), the
    band's outer edge amber before the ceiling and red from it (amber from a lower predicted limit too), the red needle, D and the gear over an
    "x1000 r/min" plate, the car's drive mode under it, the LIMIT chip and the warm-up line in the speedometer's foot;
  - boost, -2..2 bar: the value big over PRESS BAR, dashes outside the arc lit up to the value, red past 1 bar, a red pointer, - and +, a turbo, five dots;
  - temperatures: the coolant's arc over the top (red near H), the oil's round the bottom (blue until warm, red hot), a red pointer on each, a thermometer
    in waves, both values.
  A new small layer `wring` (`shaders/wring.glsl`: 2970 tokens, 15 uniform vectors, no loop, no texture read; a 1 px rectangle and alpha 0 in the other
  looks) draws the scales and icons over `rings`' faces; its numerals are 7 more text layers (`wr0`..`wr6`, with the scales' 16), and the info block's 12
  keys carry its words (E, F, -1.0, 0, 1.0, PRESS BAR, H, C, the plate's label, the fuel share), shown whatever the info setting. WHITE RING has no range,
  now playing or tyres. What differs from the picture: Neskuchno's fonts (Saira and Jost at their baked weights, lighter than the picture's bold ones); a
  fuel pump instead of the picture's battery (a petrol car); C at the coolant's cold end (at the bottom the oil's pointer would cross it); the red end from
  the car's ceiling (6500 rpm by default), not 7.5; the drive mode under the plate.
- **FIVE DIAL**: five round dials in a row: temperatures, the speedometer and the rev counter (dark faces, polished bezels, red needles with a glow and a cap),
  range with now playing / trip, the tyres. The gear, the drive mode, the LIMIT chip and the warm-up line sit in the rev counter's foot, where its needle never goes.
- New effect layers, small and without a loop or a texture read: `hexa` (`shaders/hexa.glsl`, ID8, 2088 tokens), `rings` (`shaders/rings.glsl`, both round
  looks, 2602 tokens, 19 uniform vectors), `wring` (WHITE RING's scales, above), `isport` (ID8 SPORT) and `assist` (below). Every other look gives them a 1 px rectangle and alpha 0, and nothing that
  changes is sent to a hidden one. The ribbons fade out into these looks (and give a 1 px rectangle in a morph between two of them); the numerals, the gear, the
  speed and every word are text layers. 14 effect layers and 48 text layers, 62 layers in all (8 without text layers).
- They need text layers (cluster-render 0.8.11+): on a service without them the engine does not build `hexa`, `rings`, `wring`, `isport` and `assist` (8 layers, as
  before) and these looks show M (COMFORT until it was taken out, below).
- The Mode button now cycles AUTO, SPORT, M, ID8, ID8M (ID8 SPORT), RING (WHITE RING), FIVE (FIVE DIAL); the setting `manualMode` has the four new ones. AUTO:
  Sport / Sport+ give SPORT, everything else M (COMFORT until Dec 5 2026).
- **COMFORT taken out** (the owner, Dec 5 2026: "убери тему comfort", remove the comfort theme). M, the M cars' own cluster after the M8's photo (COMFORT
  was an M car's cluster too, the F95 X5 M's), takes its place: the car's Comfort, Comfort+, every Individual, Eco Pro and Adaptive, the default `manualMode`,
  a saved choice of COMFORT (as of MOTORSPORT, STEALTH, INDIVIDUAL before), and the four 0.9.0 looks on a service without text layers. Gone with it: its
  geometry (the two C-shaped scales), palette, layout and tables, the 12 shift lights at the top (the `shift` layer is M's hairline now), the tray with the
  look's name under the cowl, the swapped speedometer. The car's own drive mode is still named on every look (it says COMFORT when the car is in Comfort).
  Because M now shows most of the time, two things changed with it: M's rev-counter numerals are one-digit text layers (44 px wide, was 72: the empty top one
  reached into the cowl's rectangle), and the ribbons settled under M's or a 0.9.0 look's own layer, and a hidden `mside`, send nothing that changes (a 1 px
  rectangle and a zero `u_t`, as `hexa` / `rings` / `wring` / `isport` already did): driving now sends about 118 messages a second (was about 179 in M), the
  worst case 415 (was 500 in M, over the 450 `test/budget.test.js` allows). Previews: the COMFORT scenes are gone, `individual_m`, `night_m` and
  `morph_m_sport` (the car from Comfort to Sport) replace theirs; the scenes that follow the car's Comfort (`redline_cold_oil`, `stale_signals`,
  `park_idle`, `cooldown_park`, `startup`) now show M. Not verified on the car, like the rest of 0.9.0. Still open: a change between M and SPORT
  cross-fades M's text-layer readings with SPORT's shader readings for its 1.1 s (the numbers show twice, faintly, mid-way), as it did between M and
  COMFORT; with M in AUTO it is now the change the car makes most.
- Fixed on the way: a layer left hidden kept its last uniforms (the next morph that gave it its whole rectangle showed its old picture for a moment); hidden,
  `hexa` and `rings` now get alpha 0 (`test/model.test.js` checks it).
- **Cruise control and the speed limit** (the owner, Dec 5 2026: "cruise control is not shown, lane keeping is not shown"). BMW draws the set speed in its
  speedometer and the assisted driving view (lanes, the steering wheel, the distance) in the middle of the cluster; Neskuchno's panel lies over both. Two fixes:
  - Neskuchno's own marks, on every look: a cruise control symbol with the set speed (green while it holds it, grey in standby or while the driver's foot
    overrides it; the speed limiter's with a stop bar at the needle, white), a round speed limit sign with the limit the car shows, and the lane keeping
    (a steering wheel between two lane lines, each green or grey, solid or dashed, as the car's own). A small layer `assist` (`shaders/assist.glsl`: the
    sign's red ring, the symbol, the lane mark; no loop, no texture read) and two text layers (`ccV`, `slV`). Read only, optional:
    `DisplayDataServer.functionalLibraryData` (`ldmSym`: cruise control, limiter or driving assistant; `ldmSymColor`; `cruiseCtrlSpeedHUD`, plain km/h on
    a G20, 65535 none; `xSpeedLimitAssist`: `vSLISpeedValue` while `vSLISymbol` is the speed limit; `trafficJamAssist`: `steeringWheel`,
    `laneMarkingLeft` / `Right`, `staESA`) first (its set speed was logged on a G20), `DisplayDataServer2.functionalLibraryData` (`ldmSetSpeed`) where only
    it reports one. A value outside the plausible range is "none", and none, stale or missing shows nothing (no sign, no lane mark) or a dash (no set
    speed), never a last value. While the car warns (a yellow or red steering wheel, the evasive steering warning, a critical cruise control) Neskuchno
    shows none of its own marks for it: the warning is BMW's, and Neskuchno draws no warning. The raw values are logged
    (`assist DisplayDataServer: ...`, each change at most every 5 s, 60 lines in all) so the decoding can be checked against the car.
  - **Give way to BMW's assisted driving view** (setting `assistView`, on by default): the engine reads the KOMBI's slot table (the same `status` request as the
    pop-up give-way) and while slot 0x111 (BMW's assisted driving view, content 0x01000360) is shown, every layer turns see-through, so BMW's lanes, steering
    wheel and distance bars show. Every change of that slot's row is logged (`BMW assisted driving view (slot 0x111): ...`, 40 lines at most) for calibration.
  - The field names and enums come from the head unit's interface catalogue (other people's generated type files and catalogue notes, read for
    facts) and other cars' logs (a G20); nothing of it was seen on a G05. The raw values are in the log for checking.
- Not verified: all of it on the car; the new effect layers on the KOMBI (each under 3000 tokens, as the others); whether the car sends the display data
  above and whether the decoding is right (the field names come from the head unit's interface catalogue, not from this car); whether slot 0x111 is what the
  KOMBI shows for the assisted driving view on this car and whether BMW's setting switches to it at all (it can be turned off in the car's display settings);
  whether the look of each is what the owner expects.

## What changed in 0.8.0
The owner picked the warm-up from a study of the apps in the mgu Store worth writing anew (Dec 3 2026: the store's Warm-Up apps draw on the centre screen;
this is on the cluster, read-only, in Neskuchno's own looks). Done on the bench:
- **The warm-up line** (a text layer, `wrm`, M font, amber): COMFORT under the temperatures, SPORT under the LIMIT chip at the foot of the gear, M in the left
  screen under the LIMIT chip. While the engine runs (or stands in D: start / stop) and the oil is under the temperature from which the predicted redline is the
  ceiling (so the LIMIT chip and the warm-up end together: 83 degC at a 6500 ceiling, `oilReadyAt`), or the gearbox oil, when the car sends it, is under 60 degC:
  `WARM-UP · 12 MIN LEFT` once the warming rate is known (a straight line through a sample every 10 s of the last 4 minutes; at least 90 s of them and 0.3 degC
  a minute; at most 20 minutes ahead), else `WARM-UP · OIL TO 83 °C` (or `GEARBOX TO 60 °C`). Then `READY` for 8 s, once, after a warm-up was seen.
- **The oil bar's warm mark**: a small tick on the oil bar at that temperature (COMFORT and SPORT: the temperature rows; M: the left screen's oil bar).
- **Turbo cool-down**: an estimate of the turbo's heat from the load (the highest of power = torque x rpm, the sport display's boost and the rpm), rising with 40 s,
  falling with 60 s at gentle running. In P or N with the engine running: `TURBO COOL-DOWN · 1:58`, the time idling takes to cool it, then `TURBO COOLED` for 8 s.
  Not at a standstill in D (a traffic light), never while driving. No turbo temperature is read: it is advice from an estimate (the B58 also runs an electric
  coolant pump after switch-off).
- New signals, read-only and optional: `FES.statusActualValueTorque2` (the engine torque: raw x 0.5 - 1023.5 Nm, 4095 none) and
  `analytics.BasicDataSet.basicDataSet` (`valueTemperatureTransmissionOil`, raw - 48 degC, 255 none; it counts only once it has moved from its first value, as some
  cars hold one number). Names and scalings from cauliflowermossgrape's MIT Warm-Up, written again here; the gearbox unit itself is never asked (that app reads it
  over diagnostics: not here). The log has `engine torque: raw`, `gearbox oil (BasicDataSet)` and, each minute, a `warm-up ...` part of the health line.
- Setting `warmup` (on by default): the line and the warm mark. The pure logic is `shared/nsk_warmup.js` (the model steps it; the web demo loads it too).
- Budgets: 9 effect layers, 39 text layers; `temps` 2156 tokens (19 uniform vectors), `mside` 2984 (the warm mark folded into the bar's track: under 3000).
- Not verified: all of it on the car; whether this car sends the torque and the gearbox oil (and their scalings); whether 83 degC and the estimate feel right.

## What changed in 0.7.0
The owner's list (Dec 3 2026), done on the bench:
- **Three looks**: COMFORT for the car's Comfort, Comfort+, every Individual, Eco Pro and Adaptive; SPORT for Sport and Sport+; M by hand. MOTORSPORT, STEALTH and
  INDIVIDUAL (with its accents) are gone, with their settings (`indBase`, `indAccent`, `nightStealth`); a saved choice of one of them shows COMFORT. Mode button:
  AUTO, COMFORT, SPORT, M.
- **The car's own drive mode on every look** (a text layer, `drv`): its name as the car calls it (COMFORT, COMFORT PLUS, INDIVIDUAL, ECO PRO, ECO PRO PLUS, SPORT,
  SPORT PLUS, ADAPTIVE; `DRIVE_NAMES`), and `· S` / `· M` while the gearbox is in D with its sport / manual programme; a dash without the signal. COMFORT: in the tray
  (the look's own name gave way), SPORT: between the rpm number and the gear, M: over the gear. The names and the programme's fields come from other projects' notes:
  not confirmed on this car (the log has `drive mode value` and `gearbox status fields`).
- **SPORT's right bar is the boost** (0..2 bar, blue, violet past 1 bar, red past 1.6), with BOOST and the value beside its foot, in the car's pressure unit. It reads
  the sport display's `FES.statusSwitchDriveDynamicSport2.displayBoostPressure` (subscribe and the initial read, like the others; 0.01 bar a step, 0.1 psi on a car
  set to psi, 255 none; facts from cauliflowermossgrape's Redline, MIT). Not every car sends it and the scaling is unconfirmed on this one: without it the bar is empty
  and the value a dash. Nothing is read over OBD / diagnostics (other apps do that for boost; not here).
- **COMFORT larger**: the two scales about 8 % wider and 13 % taller (y 105..615, x 126..1794), the speed and the gear numerals 18 % / 16 % larger. The right scale stops
  short of the right-edge lamps (the numerals' slots are narrower for it).
- **M about 1 cm lower** (66 px: the panel is 6.6 px a mm): everything of M, its screens and its text layers (`M_DY`).
- Budgets: 9 effect layers, 38 text layers, 4 assets, 2 fonts. Not verified: all of it on the car, above all whether the car sends the boost.

## What changed in 0.6.0
- **M's rev counters as the M8 draws them** (the owner: "make the scales like the M8's: not plain ribbons but boomerangs, with divisions; the M8's font; the screens left
  and right"). A new layer `mside` (shader `shaders/mside.glsl`: 2939 inlined tokens, no texture read, no loop, one layer for both sides, the right half mirrored) draws:
  - the band as a boomerang between two measured edges (the M8 photo of the owner's design package, traced row by row, each edge a hyperbola branch: 0.9 / 0.4 px rms):
    42 px wide at its top, 65 at its bend, 46 at its foot; glass grey, darker in the middle, a bright inner edge, a hairline on its outer edge;
  - outside it, a gap and a white rim (a third measured edge, 0.9 px rms), **divided at every 1000 rpm**: a horizontal tick with a pointed end (34 px at the even
    thousands, 19 at the odd ones, 28 at the ends) and a cut in the rim just under it. The M8 spaces its thousands evenly along the rim; so does `M_F` (fitted on the rim's
    own terms within 0.6 px; the ticks are even within about 1 %);
  - as on the photo at idle: a grey dotted fill up to the rpm, a red bar at the rpm and a red dotted glow fading above it; the red end from the ceiling on the band's
    outer side, amber dashes below it from a lower predicted limit (cold oil), the bar and the glow flashing at the limit. The grey is shaded like brushed titanium
    (the owner: keep the grey but make it richer): light at the band's outer side, a polished streak along it, a dark core, darker towards 0 and along the edges, the
    bar's shadow under it; the bar has a hot top edge;
  - **the side screens**: dark plates with a rounded top-outer corner, the top edge rising towards the middle, the inner side following the rim. The left one has the
    coolant (70..130 degC) and oil (50..150) rows as the M8 has its coolant / boost bars: the word and the value above a bar (white fill with a slanted end, grey track,
    red end, a red start mark), the scale under it. The right one carries the info block (no cards any more).
  The ribbons give way: in M they have no alpha and a 1 px rectangle; the mside layer has a 1 px rectangle in every other look. A mode change into M or out of it morphs
  the ribbons onto the band's middle line and fades one into the other.
- **The M8's numerals**: a second text font, `shared/nsk_textfont_m.js` (`tools/bake_textfont_m.py`): squared numerals from Orbitron (wght 800 since the owner asked for a lighter one; drawn 1.22 times as
  wide; its O for the 0, which has a slash in Orbitron; Saira's expanded 7, Orbitron's has a hook), picked by `sq()` from the Private Use Area, and words from Saira
  (wght 500). Both SIL OFL 1.1 (`licenses/OFL-Orbitron.txt`, `licenses/OFL-Saira.txt`, NOTICE). In M the gear, the speed, its unit, the rev counters' numerals (0 2 4 6:
  an odd top would crowd the 6), the temperatures and the bars' labels are text layers in it (7 new: mGear, mSpeed, mUnit, mCoolL / V, mOilL / V; the bars' labels use
  the scale keys M had free). The shaders' own gear, speed and temperature rows fade out there. **COMFORT's scale numerals are in the squared numerals too** (the same
  text layers; an M car's numerals, a little smaller, further in; the owner kept them, Dec 2 2026).
- **Without text layers** (a cluster-render older than 0.8.11) M keeps the shaders' gear, speed and temperature rows and draws no bars: the speed is never missing.
- The hairline under M's gear has thick pieces at its ends, as on the M8 (`shaders/shift.glsl`).
- Budgets: 9 effect layers (8 without text layers: still fits a service that allows 8) and 35 text layers, 4 assets and 2 fonts, 3.12 MiB of pixel memory
  (`docs/BUDGET.md`). The ribbon shader is unchanged.
- **Also in 0.6.0** (the owner, after looking at it):
  - COMFORT's (and INDIVIDUAL's on COMFORT) speedometer is **0..280 km/h** with a numeral every 40 (it was 0..350 every 50, with no 120). `speedMax` 280: the
    ribbon's ticks stay where they were (a major every 10 steps), so a minor tick is 8 km/h. **The steps are now even along the scale**: COMFORT's (and
    STEALTH's) superellipse put equal steps of its angle on unequal lengths of the line (80 to 120 far apart, 160 to 240 crowded: 57 to 202 px); the knots
    are now taken at equal lengths (`even()` in the model), so every 40 km/h / 1000 rpm is 142..146 px of the scale (`model.test.js` keeps it within 6 %).
  - **Neon is the default design.** The lit part of every ribbon (tach and speedometer) **fades in over its last 30 px** instead of ending in a hard cut; the needle
    stays the exact mark. The ribbon shader got lighter doing it (2990 tokens).
  - The M font one step lighter: Orbitron 800, Saira 500 (the 7: 700).
  - **Log**: a button on the app page shows the app's log, newest first, a page per press, back to the status after the last page (`shared/nsk_logbook.js`). The
    kit already wrote every line to `<data>/neskuchno.log` (rotated at 256 KB); the engine adds a health line every minute while showing (state, mode, layers,
    frames, messages, pop-ups, fail-safes, the deadman, text layers, memory, the signals) and a snapshot whenever the log is opened. Only the app's own data
    directory is read or written.
- Not verified: everything on the car (the new layer on the KOMBI GPU, the second font, the look on the real panel, the Log page on the head unit's screen).

## What changed in 0.5.0
- **M replaces EFFICIENCY** (the owner's ask, Dec 2 2026, with photos of the F92 M8 and F90 M5 clusters as the reference): two rev counters, mirror images either side of the
  middle, both lit red from 0 to the rpm and both carrying the red end, the predicted limit and the
  shift flash; a dark channel in a light rim, thick outside and thin inside (the ribbon's plates kept narrow), short ticks inside, numerals 0 2 4 6 7 as text layers (the 7
  red; the M8's 8 is our 7). **Their line is measured, not drawn by eye**: the first try ran a spline through five hand-picked points and wobbled ("crooked lines", the
  owner). Both edges of the M8's band, traced on the photo in the owner's design package (`bmw-g05-cluster-design-package.zip`, its `cluster-reference.png`; its SVG is
  only a rough sketch), are hyperbola branches (fitted within 0.6 and 1.6 px rms), so they bend one way only; the centre line is the middle of the two. The M8's band is 54
  px wide at its ends and 84 at its bend; the ribbon shader has one width (70 px in Bold), and it stays at its token limit, so the band does not taper, and its ticks
  stay on the inner side (the M8's sit on the outer edge). The numerals are the service's text font (Jost 450): the M8's are bolder, and the service has no weight option.
  In the middle the gear big, a hairline under it (the shift layer drawn as one long unlit segment), the speed under that with KM/H on its right. The coolant and oil rows
  on a card on the left (where the M cars show coolant and boost; this car has no boost signal), the info block on a card on the right (where they show their drive
  settings; an X5 40i has no M setup), the LIMIT chip low on the left (their LIMIT button). No M logo or stripes. The dial shader is unchanged (2996 tokens): M is numbers
  in the model plus `twin` (both ribbons rpm), `unit` (where KM/H goes), `shift.n` / `shift.line`, `SCALE_LOOK` and `LOOK_INFO` (the info layout `side` in every design).
- **AUTO**: Eco Pro (7, 8, ECO_PRO_EFFICIENT) now gives COMFORT; the car never chooses M, only the Mode button or the setting do (the owner's choice). A saved choice of
  EFFICIENCY from an older version falls back to COMFORT.
- **The info block's plates are drawn under the readings** (layer order bg, dial_l, dial_r, info, temps, read, gear, shift): M's left card lies under the temperatures.
  Themes have a `card` colour for those plates (the ribbons' plate colour unless the theme has its own: M's rim is light, its cards dark).
- Previews: `m_drive`, `m_park` (P, cold oil: the limit comes down, the chip says why) and `shift_m` replace the EFFICIENCY scenes; the design scenes and mid-morph scenes
  include M.
- A live web demo is built from the repo: `node tools/make_demo.js` writes `tools/generated/demo.html` (not tracked) with the real model, the packed shaders, the atlas and
  the info block's font; the text layers are drawn from the baked font as the service lays them out.
- Not verified: everything on the car, M included (its look on the real panel, the two lit ribbons on the KOMBI GPU).

## What changed in 0.4.0
- **COMFORT after an M car's cluster** (the owner asked for the F95 X5 M look, first for SPORT, then moved it to COMFORT; reference: photos of the iDrive 7 M clusters of the
  F95 / F90 / G80): black floor, two thin white C-shaped scales with ticks inside, the speedometer on the LEFT (0..350 km/h; its numerals 0, 50, 100 ... 350 sit on the major
  ticks, a minor tick every 10 km/h) and the rev counter on the RIGHT (0..7, red end, 7 in red); both scales' numerals are cluster-render text layers (16), red needles, the
  speed big in the left bowl, the gear big in the right bowl, the temperatures in the middle, and **shift lights** at the top centre (`shaders/shift.glsl`, a layer of its
  own: twelve segments lit from both ends to the middle, amber then red, all flashing at the limit; advisory, in a forward gear only; no chevrons in this look). No BMW
  logo, M badge or M stripes are drawn. The APEX prototype's COMFORT dials are gone.
- **SPORT with MOTORSPORT's layout** (the arch across the top, the big gear on the left, the speed bar on the right, no tray) in harder colours: a black-red floor, the lit
  segments electric blue, then violet, the red end red, white numerals. MOTORSPORT is unchanged. The SPORT hexagon of 0.2.x/0.3.0 is gone.
- **Nothing sits on anything else** (`test/layout.test.js`): the model knows the box of everything it draws (`layoutBoxes()`: the speed for three digits, the rpm for four,
  the temperatures for three, the limit line, NO DATA, the tray, the ribbons' own numerals, the shift lights) and each ribbon's centre line with the reach of its paint; the
  test measures the info block's text with the font's own advances for its widest strings. In every mode, every design and every INDIVIDUAL base, nothing meets anything
  else, a ribbon, a zone or the hood. It found 60 places in 0.3.0 + the designs; all fixed: the SPORT gear block on the hexagon, the MOTORSPORT tray on the arch (no tray in
  MOTORSPORT now), the EFFICIENCY curves' 0 numeral in BMW's strip (the curves start 22 px higher), limit lines and selector letters too close, a heavier numeral on its
  shelf (the shelf moves with the weight), wide numerals touching (their slots widen with the width), APEX's bowl widget in EFFICIENCY (moved up) and in SPORT (the bottom
  layout there: its right bowl has the gear).
- **The reading layers' rectangles follow the layout** (`_layerRect`): the union of everything the layer can draw in the look shown and the one it comes from.
- **Designs** (`DESIGNS` in the model, setting `design`): Classic (0.3.0), APEX (three plates, a soft shadow, the range in the right bowl, two cards below), Bold (heavier
  numerals, larger and brighter labels, wider ribbons, a darker floor) and Neon (a glow round the lit parts and the speed, brighter edges, a near-black floor). The ribbon
  shader got a halo, a third plate, a glow and the hairline brightness for them (2998 inlined tokens, still under the 3000 the budget test allows); the needle takes the
  palette's second colour (red in SPORT).
- The speed scale is 0..350 km/h everywhere (50 km/h per major tick, so 100 has its numeral). Text layers change colour at most every third tick (about 10 a second).

0.3.0 (below) fixed on the bench what the first 0.2.1 run showed: no windows in the background, the right-hand ribbon a speedometer, the LIMIT line off the SPORT
ribbon, larger labels, an info block (range, tyres, now playing / trip) in place of BMW's media / trip widget (which the KOMBI takes off screen while the panel is up),
the speed also polled, and the layers giving way to BMW's pop-ups. The pixel zone check runs here on macOS with Chrome and a scratch Python (playwright / numpy / Pillow).

## What the first run on the car showed (0.2.1, Dec 1 2026, parked, SPORT chosen by hand, N, about 18 s)
- The cluster did not blank. The layers stayed up for the whole video (18 s); the rpm followed the idle (660-1890 rpm), the temperatures read 62 / 69 C.
- BMW's AUTO H and PARK lamps (right edge) and the bottom strip (range, clock, COMFORT N, outside temperature) were visible over our layers.
- The three windows of the background (top centre, "gear bracket", right edge) showed bits of BMW's own gauges through them: ugly, and of no use (marked in red by the owner).
- The right-hand ribbon carried no reading at all (0.2.1 took its lanes out); the owner reported that while driving it stayed dead whatever the speed ("the speedometer does
  not work").
- BMW's own media / tyre / trip widget (cycled with the BC button on the stalk) was gone. cluster-render's source says why: the KOMBI takes that widget (slot 0x200) off screen
  while the panel is shown, so no window could ever show it.
- The LIMIT line (cold oil) lay on the lower leg of the SPORT hexagon and could not be read; the labels (RPM, COOLANT, OIL, KM/H) were too small.

## What changed in 0.3.0 (after the first run)
Facts for these changes come from the source of cluster-render (robertnisipeanu/idrive-apps, native/cluster-render, v0.8.20: PROTOCOL.md, README.md, CHANGELOG.md)
and from other apps for this unit (cauliflowermossgrape/idrive7-apps, bimmer-lab/apps, eroobeeroo/idrive7-cluster-info, arefahmad/idrive7-apps,
PenguinDukeYDAuto/idrive7-EVAHUD; ALMSTRA/idv7lol docs read for facts only). No code was copied from any of them.
- **No windows.** `shaders/bg.glsl` and `shaders/dial.glsl` lost their window masks. `shared/visible.js` now has two kinds of zone: NEVER_PAINT (BMW's bottom strip with the
  gear letter, the belt lamp) and NO_READING (the top cowl, the AUTO H / PARK lamps); the "gear bracket" is no zone any more (BMW draws its fallback gear box there only when
  the strip's gear letter is covered, which we never do). The three window rectangles had been measured by another project on a G05 xDrive45e (a plug-in hybrid).
- **Speedometer.** The right-hand ribbon is lit from 0 to the car's speed over 0..260 km/h in 0.3.0, 0..350 since 0.4.0 (`dial_r` with its lane on; the same shader as the tach), in the mode's first colour,
  no red zone, not smoothed; the start-up sweep moves it with the tach. No numerals on it (the exact speed is the numeral in the centre).
- **Speed polled.** The car sends a speed only when it changes; the other apps read it every 2 to 5 s as well. Neskuchno now reads it every 2 s (and the engine values every 5 s),
  a getter read like the first one.
- **LIMIT and labels.** In SPORT the limit line moved between the RPM label and the gear (it lay on the hexagon's lower leg); every limit line has 13 px digits (was 11); the RPM,
  COOLANT / OIL, LIMIT and KM/H labels are about a quarter larger.
- **The info block.** Three plates under the speed (x 600..1320, y 468..636, the same in every mode): RANGE (range in km, average consumption of trip computer 1 in the car's
  unit), TYRES (the four pressures in the car's unit, a small car outline between them), and NOW PLAYING (title, artist) or, when nothing plays, TRIP (distance, time, average
  speed). The plates are a small effect layer of their own (`shaders/info.glsl`: no texture read, no loop); the words and numbers are 11 cluster-render text layers drawn from one
  font that `tools/bake_textfont.py` bakes from Jost (OFL) as a distance field with the Russian alphabet (`shared/nsk_textfont.js`, 512x372, 183 glyphs). The service lays out and draws
  the text itself (text layers: cluster-render 0.8.11+); a service whose hello has no `text` 1 gets no info block and the status line says so. A setting turns it off.
  New signals, all read-only and `_optional` in app.json: `vehicle.TPMS.statusTyrePressure`, `KombiIF.statusRangeTankStatus / statusBordcomputerAverage / statusBordcomputerTravelData`
  (polled every 10 s), `Vehicle.statusNewCurrentUnitsStatusExt` (the pressure unit), `hmi.hmimediastate.HmiMediaState.playerMetadata` on the instance `HMI_CID` (the unit names it;
  asking for "1" makes BMW's installer refuse the whole app). What is not valid is a dash. Which of BMW's two trip computers BC1 is, is not known.
- **Giving way to BMW's pop-ups.** Twice a second the engine asks the service for its status; while the KOMBI's slot table shows content in a cluster pop-up slot (0x201, 0x202),
  every layer of ours turns transparent (`u_t.w`, the text layers' alpha) and stays so 1.5 s after it went. Nothing is dropped; the slot stays ours. A setting turns it off.
  Whether pop-ups are under our panel at all is not settled: one project saw the KOMBI take app layers down for its pop-ups, another (on a G20) saw an opaque layout hide one.
- **The deadman** also covers the text layers: a `scale` animation shrinks them away 5 s after the last re-arm.
- Bench tooling: the Chrome path of `tools/render.py` / `tools/zone_check.py` / `test/zones.test.js` is `NSK_CHROME` or the Linux / macOS default, and the zone test finds its Python
  through `NSK_PYTHON`; `tools/render.py` draws the info block's text from the baked font as the service lays it out; a new scene `sport_cold_idle` is the car's first run.
- Budgets: 7 effect layers and 11 text layers (6 without the info block), 3 assets and 1 font, 2.49 MiB of pixel memory, the info shader far under every margin; the ribbon
  shader is unchanged apart from the window mask it lost (`docs/BUDGET.md`).

## What changed in 0.2.1 (a lighter ribbon shader)
Numbers from `tools/shader_budget.js` (static counts on the bench; the KOMBI's real cost is not known). "Loop load" is the inlined token count with every loop body counted as often
as it runs, times the share of the panel that the layer's largest rectangle covers.

| | 0.2.0 | 0.2.1 | v0.1.0 (for scale) |
|---|---|---|---|
| ribbon shader, tokens | 4844 | **2963** | 3841 |
| `dial_l` loop load (rectangle) | 25445 (2,0,1726,652) | **3493** (61,29,1666,623) | 2583 |
| `dial_r` loop load (rectangle) | 10039 (1239,0,681,652) | **1259** (1276,19,591,633) | 1096 |
| texture reads: ribbon / temps / read / gear | 1 / 10 / 10 / 14 | 1 / **6** / **6** / **8** | 1 / 10 / 6 / 3 |
| uniform vectors declared / packed, ribbon | 18 / 17 | 17 / 16 | 17 / 16 |

The ribbon's loop load is about one seventh of 0.2.0's (7.3 times lower on the left, 8 times on the right); it is still a little above v0.1.0's (1.35 and 1.15 times). `test/budget.test.js`
now guards this: the largest shader stays under 3000 tokens, at most 8 texture reads, the ribbon's loop load at most a quarter of 0.2.0's, no `break` / `continue` / `discard`
(another project's shader lint refuses `break`), no texture read inside a loop. What was taken out of `shaders/dial.glsl`:
- **Shadows** (the soft drop shadow under each plate) and **the third plate**: two plates are left, each with its hairline edges.
- **The lit lanes of the right ribbon** (coolant / oil as two thin lanes): the right ribbon is a plain plated ribbon now; the temperatures are the two rows on the right of the speed.
- **The spline search**: 12 knots (was 16) and one nearest-chord search (11 chords, one pass) followed by 3 Gauss-Newton steps on that one span, instead of Newton on every span.
  A pixel farther than the plates' reach from the centre line returns transparent before any of the rest runs.
- **Ticks**: the mid ticks (every 5) and the inner hairline of the channel are gone; ticks every 2 and major every 10 remain.
- **Digits**: `num3` / `num4` read only the glyph of the slot nearest to the pixel (one texture read per readout, was 3 or 4); `put()` is cheaper.
- **The layer rectangles** of both ribbons are tighter (the model computes them from the knot boxes and, during a morph, from the largest style reach of the blend).
- **Packing**: knots are still two coordinates in one float (`round(2x) * 4096 + round(2y)`), which needs true fp32 `highp` (values under 2^24); the shader declares `precision highp float`
  and a driver without it refuses the shader, which the app handles as a failure (all layers dropped). This is stated in `shaders/dial.glsl` and tested (`model.test.js`: knots exactly representable in fp32).
Safety is unchanged: layers still at most 6, nothing in a factory zone (`tools/zone_check.py`, 0 violations, 20 scenes and 40 mid-morph scenes; also 180 dense and 160 interrupted morph frames
checked once during this work), nothing from y = 652, signals read-only, `shared/vehicle_state.js`, the fail-safe and `apps/neskuchno/main.js` untouched.

### What got worse in 0.2.1 (honest list)
- The plates are flatter (no shadows, two plates instead of three); the look is closer to a drawing than to the prototype's glass.
- The right ribbon shows no coolant / oil lanes any more and no mid ticks.
- The spline through 12 knots follows the prototype's 71-point line a little less closely (largest deviation about 2 to 2.7 px, was about 1.4 to 2.5 px).
- SPORT: the hatch segments on the left leg of the hexagon are uneven (a segment is about 20 px wide on the left leg against 11 to 14 px elsewhere), and the corners can sit up to about 3 index steps
  from the prototype's (was about 2.5).
- A few pixels (8 to 17 in the checked scenes) of the digit readouts differ from 0.2.0 because only the nearest slot's glyph is read.
- Not measured: how much faster it really is on the KOMBI. Static counts only.

## What changed in 0.2.0 (the look; the ribbon part is superseded by 0.2.1 above)
The owner found the v0.1.0 previews did not correspond to the web prototype. The look was rebuilt from the prototype's own geometry and token tables:
- **Ribbons** (`shaders/dial.glsl`, a new shader): each gauge is a centre line of 71 points (one per 100 rpm) carried as 16 spline knots (two coordinates packed in one
  float, 0.5 px), drawn as a dark channel with the lit part, three stacked translucent plates with white hairline edges and shadows, ticks (every 2, major 10, mid 5),
  numerals 0..7, a needle marker and the predicted-redline strip. COMFORT is the superellipse C, SPORT the hexagon with hatched slanted segments, MOTORSPORT the shallow arch
  (aux: a vertical bar), EFFICIENCY the S-rings, STEALTH the hairline contour, INDIVIDUAL one of those with the chosen accent (8 accents).
- **Type**: the glyph atlas is re-baked from Archivo (variable width / weight, numerals and big letters) and Jost (labels); Inter is gone. Licences in `licenses/`, `NOTICE`.
- **Floor and light**: radial graphite floor with a vignette, an accent spot behind the speed, brushed-metal grain, two rim lights at the panel edges, day / night as in the
  prototype (floor x1.35 by day, x0.5 at night).
- **Speed**: the large Archivo numeral in a shelf with the speed bar and KM/H (NO DATA when missing); the mode tray (wordmark and mode label) sits under the top cowl.
- **Gear block**: gear, the D / M / S selector, the rpm number (turns red near the redline), RPM label, shift chevrons, and one line `LIMIT 4250 COLD OIL / HOT OIL`.
- **Temperatures**: two rows (coolant, oil) with a thin bar each, plus two thin lit lanes on the right ribbon.
- **Mode change**: one 1.1 s morph for every pair of looks (each knot moves a little after its neighbour, nothing is cross-faded). Changes involving MOTORSPORT no longer dissolve.
- Previews: `preview/` was rebuilt (26 files, about 5.7 MB): one picture per scene on a plain dark panel with only faint zone outlines and a legend line, three `*_zones.png` with
  strong outlines, `startup.png`, `atlas.png`, and the comparison sheets `compare_<mode>.png` / `compare_all.png` (prototype on top, app below). The old contact sheets are gone.
- New tools: `tools/make_previews.sh` (the whole preview pipeline), `tools/make_ref_scenes.js`, `tools/make_compare.py`. The prototype's 36 reference shots are in
  `/home/claude/ref_shots/` (outside this repo); the compare sheets are only rebuilt if `REF_DIR` has them.
- Visual tests changed: `test/model.test.js` and `test/engine.test.js` were moved to the new uniform interface (knots instead of the old dial parameters); the MOTORSPORT dissolve
  test was replaced by a morph test (stagger, rectangles stay put while morphing, ends on the target); the zone-centre test now covers the new layouts; `test/zones.test.js` also
  runs the 40 mid-morph scenes. `test/budget.test.js` is unchanged (the traffic worst case had to be brought under its limit by fixed-pitch digit layouts); `docs/BUDGET.md` is regenerated.

## What still differs from the prototype (honest list)
Since 0.9.5 (SPORT out) and 0.9.6 (the ribbon layers out) no look draws the prototype's ribbons: every look has layers of its own. The ribbon points below are history.
Left out on purpose (they are BMW's, or telltale-like, and must not be drawn): the navigation map, turn arrows, distance and street names (0.9.7: BMW's own turn box is expected above the panel during a CarPlay route, `docs/PARKED_TEST_PLAN.md` step 12), the speed-limit sign, remaining range and
fuel, odometer / trip / clock / outside temperature, the bottom info bar, turn-signal arrows, light and driving-assist icons. Where the prototype has them, the app leaves the panel dark.
Differences in the drawn instruments:
- **Right ribbon**: in the prototype it is a power / fuel / boost gauge with E, 1/2, F, kW, bar numerals and a read-out list (power, torque, boost, consumption). Here it is the
  speedometer since 0.3.0 (0.2.0 drew coolant and oil as two thin lanes on it, 0.2.1 nothing); the aux numerals and labels are not drawn. The right-hand read-outs are the two
  temperature rows at x 1236.
- **Info block**: not in the prototype (there BMW's own widget would have been). Added in 0.3.0 under the speed.
- **MOTORSPORT**: the arch is 80 px lower than the prototype's (the prototype's arch crosses the top cowl), its aux bar is shorter (y 304..620); the gear is big on the left; no G-force
  circle (it was telltale-like); the two temperature rows sit 34 px lower than in the other modes so they clear the arch numerals.
- **Plates**: two plates instead of the prototype's three, no drop shadows (0.2.1; see "What got worse").
- **Zone notches**: the ribbon plates are cut where a factory zone is (the eDrive box on the right ribbon, the gear bracket on the EFFICIENCY aux curve, the cowl at the top of the arch).
- **SPORT hexagon**: the six corner knots are pinned (12 knots in all, pinned at 0, 4, 5, 6, 7, 11), so the hatch segments vary in width (a segment on the left leg is about 20 px wide against 11 to 14 px elsewhere)
  and corners can sit up to about 3 index steps off the prototype's.
- **Predicted redline**: the prototype turns red from the redline; here the strip is amber from the predicted limit up to the ceiling and red above the ceiling (advisory, the car's limiter is untouched).
- **Speed numeral**: drawn from an Archivo wght 330 / wdth 74 atlas and weight / width emulated per mode; STEALTH is scaled 1.04, not the prototype's 1.16. The app shows the car's speed rounded to
  a whole km/h; in the comparison sheets the prototype's logged value can be a frame older or newer (1 km/h or 10 rpm apart).
- **Limit line**: the digits of `LIMIT 4250` come from the condensed numeral face (the label font has no digits in the atlas), so they look narrower than the prototype's Jost digits and have no thousands space.
- The inactive shift chevrons (drawn at 10 % opacity in the prototype) are not drawn; the chevrons appear only at the shift cue.
- The prototype's `motorsport_redline` reference shot was caught while its own arch was still morphing; the app shows the settled arch.

## Milestones

| | State | What it is |
|---|---|---|
| M0 skeleton | DONE (bench) | Engine states off / connecting / on / failed; Show connects and checks `hello`, builds 2 assets + 6 layers; Hide and every failure drop it all; starts OFF after every boot; mock cluster and 34 engine tests. |
| M1 core instrument | DONE (bench), look redone in 0.2.0, ribbon lightened in 0.2.1 | Six effect layers (bg, dial_l, dial_r, temps, read, gear): speed numeral, rpm ribbon with rpm fill, gear block, coolant / oil rows and ribbon lanes, mode name; glyph atlas (Archivo / Jost, OFL) and grain tile; signals whitelist with per-signal age; dashes / `NO DATA` for anything not valid. |
| M2 modes + morph | DONE (bench), redone in 0.2.0 | COMFORT, SPORT, MOTORSPORT, M (0.5.0; EFFICIENCY before), STEALTH, INDIVIDUAL (8 accents, 5 layouts); follow the car's drive mode, else manual; 1.1 s staggered morph between all looks. |
| M3 intelligence | DONE (bench) | Predicted redline from oil temperature (advisory), shift cue near the (predicted) redline in a forward gear, start-up animation (needle sweep only at a verified standstill in P), day / night follow plus Stealth-at-night, brightness; render-side deadman. |
| M4 hardening | DONE (bench) | Tests, budgets (`docs/BUDGET.md`), pixel-level zone check, `docs/SAFETY.md`, `docs/PARKED_TEST_PLAN.md` (RU + EN), README (EN) and README.ru.md, preview pictures and `preview/index.html`, source zip. |

## What was verified on the bench
- 77 automated tests (above): lifecycle, every fail-safe path, hello variants, signals whitelist and read-only scan, validity and age, drive-mode mapping, redline
  formula, shift cue rules, standstill-only sweep, the kit's real `build.py` (against a stub SDK in a temporary copy) and the built app in the stub head unit.
- Zones: every layer of every scene (40) and every sampled mid-morph frame (84, 0.9.0) is rendered alone; no pixel of alpha >= 48 in BMW's bottom strip or belt lamp; the reading layers have no pixel at all in any zone;
  no layer is cut by its own rectangle. Only two points of each morph are sampled (35 % and 65 %): the frames in between are not all rendered.
- Budgets (`docs/BUDGET.md`, Dec 7 2026, 0.9.6): 14 effect layers and 48 text layers (62 of the 64 a client may have; the ribbons out in 0.9.6), 4 assets and 2 fonts, 3.12 MiB pixel memory, every shader under 3000 inlined tokens (margin 7900), 8 texture reads (margin 20), 20 declared uniform vectors (margin 20);
  steady cruise sends nothing, driving about 117 small messages (7.3 KB) a second, the worst case 389 (23.0 KB), a 1.1 s mode change about 125 (8.6 KB) (the car's Comfort to Sport, ID8 SPORT to M; 1374 / 99.6 KB as of 0.9.4, ID8 SPORT to SPORT, whose ribbons travelled), the start-up 281.
- The shaders were compiled and run only by Chrome's ANGLE / SwiftShader; `glslangValidator` is not installed here.

## What is NOT verified (needs the car, `docs/PARKED_TEST_PLAN.md`)
1. **That factory pop-ups are not hidden by our layers, and that giving way to them works (the first parked check of 0.3.0).** The telltales: AUTO H, PARK and the bottom strip
   were visible over 0.2.1 on the car, and cluster-render's notes say telltales are above the panel; not every lamp has been seen.
2. The real look (brightness, colour, blur, legibility) on the panel; the previews are from a software renderer on a stand-in cluster.
3. **The shaders on the KOMBI's GPU over a long run, and the new pieces of 0.3.0.** 0.2.0 blanked the whole cluster about 1.5 s after the layers appeared (its ribbon shader: 4844
   tokens, loop load 25445). 0.2.1's ribbon shader (about one seventh of that) did not blank it in an 18 s parked run, which is one short run. 0.3.0 lights the right ribbon (the
   same shader), adds the info plates and 11 text layers drawn by the service; none of that has run on the KOMBI. Nothing says where the KOMBI's limit is,
   and it may be somewhere else (for example the sum over all layers, or something that is not the shader). The marks in `docs/BUDGET.md` are other cars'. The ribbons (and their need of
   fp32 `highp` for the knot coordinates) went in 0.9.6; every shader left keeps to the guard 0.2.1 put on them (under 3000 tokens, 8 texture reads, a quarter of 0.2.0's loop load).
   If it blanks again, the next steps are in `docs/PARKED_TEST_PLAN.md` (diagnostics).
4. The render-side deadman (`u_a` animation) and the cleanup of a client's layers when the socket closes.
5. The drive-mode wire values and the VehicleCondition values (from other projects' notes); an unknown value falls back to manual / holds Show.
6. Whether the speed signal equals BMW's own speedometer reading (BMW's own reads a little above true speed).
7. The cluster-render version on the car (0.8.18+ wanted; an older one drops app layers after ~10 s and allowed 8 layers per client: 6 fits, and such a service has no text layers, so no info block).
9. The info block's signals on this car: whether TPMS, KombiIF and HmiMediaState answer at all, the pressure unit, which trip computer BC1 is, whether CarPlay / Bluetooth fill now playing.
10. Whether the speed numeral and the speedometers (ID8's lit edge, WHITE RING's dial) move while driving. The owner reported that while driving one ribbon stayed dead whatever the
    speed (0.2.1's right ribbon carried no reading); whether the speed numeral moved then is not known. 0.3.0 lit that ribbon with the speed and also polls the speed (the ribbons went in 0.9.6).
8. The real `oap-sdk` build by mgu Store (not possible here; no package is shipped, only source).
11. 0.9.0's driving assistants: whether this car fills `DisplayDataServer` / `DisplayDataServer2` at all (on a G20 the set speed came as plain km/h; nothing from a
    G05), whether the decoding of the cruise control, the limiter, the speed limit sign and the lane keeping is right (the raw values are logged), whether the
    KOMBI shows BMW's assisted driving view in slot 0x111 on this car and whether the give-way to it works, and whether the marks' places suit the owner.
12. 0.9.10's route card: whether this firmware answers `GuidanceEventList.queryContent` at all and in what shape (other projects saw it on a G21 with Apple
    Maps), whether CarPlay's `projectedGuidanceActive` and the guidance state come as read, whether the turn, the distance and the street match the phone,
    the `route` layer on the KOMBI, and whether BMW's own turn box (without CarPlay's map on the cluster) sits on the card. `docs/PARKED_TEST_PLAN.md` step 13.
13. 0.9.11's READY / OFF: whether the car keeps vehicle state 10 while Auto Start/Stop has the engine stopped (and the rpm at a valid 0), and whether state 7
    is ignition on without the engine on this car (the states' names were read on the car Dec 7 2026, not while the engine was stopped);
    `docs/PARKED_TEST_PLAN.md` step 14.
14. 0.9.12's widget on the right: how each look's widget reads on the panel at its new place (ID8's card in the right chevron, ID8 SPORT's right of the
    rev bar, WHITE RING's right dial), and whether the pages turn there as on the bench (`docs/PARKED_TEST_PLAN.md` step 6c).
15. 0.9.13's look picker: whether a tap on a picture reaches the page on the car (the kit's targets need `mgu-render/1` with touch and the full-screen
    layout), whether the controller goes through the pictures, whether this renderer takes the pictures (pixmaps; without them each place shows the look's
    name), how sharp they look scaled up 1.165 times, and the app's memory with them (`rss` in the health line); `docs/PARKED_TEST_PLAN.md` step 15.

## Decisions where the brief was open (safer reading)
- Copyright holder in LICENSE is "Neskuchno authors" (no personal name in any file).
- No package is shipped: `kit/tools/build.py` needs the real `oap-sdk`; the repository is the source that mgu Store builds on the car. `dist/` is empty.
- `requireVehicleState` (default on): Show is refused until the car has sent its vehicle state at least once, because cluster-render's switch-off guard punishes a layer
  mapped while the car switches off. A setting turns it off for a car that never sends the state.
- No reconnect and no replay after any failure: only the user's next Show builds a fresh scene.
- Layer waiting / suspended / stalled is reported on the page but is not a failure (nothing is drawn while a layer waits).
- The deadman is a setting, default on; if cluster-render refuses it, the engine runs without it and says so. Unverified on a car.
- Every mode change morphs (1.1 s): one look's own layers fade into the other's; nothing paints into BMW's zones (checked at two points of every morph, see above).
- The kit's `build.py` lists native components (`codings`, `ecu`, ...) for every app it builds; our code never uses them (tested). Trimming `codings` / `ecu` from that
  list is a possible hardening after a first successful install; not done because it could not be built here.
- Text layers and hosting are not used (so `hello.text` 0 is fine); the numerals and labels come from a baked glyph atlas sampled by the shaders.
- Hide is unconditional (works in every state). Show is refused while the car is switching on or off, or in a vehicle state we do not know.
- Reading layers (speed, gear, temperatures) keep zero pixels in every factory zone, and the zone check finds no soft glow at all.

## Open points / caveats
- Preview colours and glow are those of a software WebGL render; the real panel will differ. Preview PNGs are 160-colour palette pictures to stay small.
- Log access on the head unit is not known to us; the app page itself shows the status line and the signal line (rpm, speed, oil, coolant, gear, drive mode, vehicle
  state) so photos are enough for the parked test.
- `tools/generated/` holds the intermediate scene files of the preview pipeline; they are regenerated by `tools/make_previews.sh`.
