# portfolio design

## the feeling

this should not read as a portfolio template with scenery added to it.

the first viewport is a letterpress alpine morning or night: sky, weather, a mountain range, and a small amount of writing. the scene should feel alive enough to hold attention without turning into an effects demo. nothing on the page explains that intention. there is no copy about craft, calm, mountains, dithering, or "experience." the effect only works if the page simply behaves that way.

the work underneath is closer to a field notebook than a résumé. exact technical details are welcome, but lists of technologies and claims of competence are not the point. a few specific things should make the rest believable.

## composition

desktop and mobile are different crops of the same place.

on desktop, the writing stays compact in the upper-left and the range rises into the lower half without becoming a wall. the highest ridge begins below the copy. empty sky is part of the composition, but it is no longer inert: the atmosphere gives it time and depth.

on mobile, the text gets its own breathing room above the ridge without leaving a vacant middle. it must not become a desktop layout squeezed into a narrow column. navigation remains small, the headline stays compact, and the mountain still arrives as a range rather than a wallpaper crop.

below the hero, the scenery ends cleanly. content sits on an opaque reading ground with thin rules, quiet labels, and generous vertical rhythm. no cards.

## image

the mountain is rendered from the real annapurna photograph in `public/assets/annapurna-circuit.jpg`.

the photograph supplies the terrain geometry and every luminance value used by the dither. `public/assets/annapurna-skyline.json` is a small ridge trace derived directly from that same photograph. keeping the photo-derived ridge explicitly avoids trying to rediscover the rock/sky boundary from jpeg colours on every device, which was fragile around bright snow.

at runtime the ridge trace is mapped through the current desktop or mobile crop, the photographed terrain luminance is transformed separately for light and dark themes, and atkinson error diffusion runs at canvas resolution. the output is one ink colour with alpha, so the page background is the paper between dots.

the skyline stays faithful to the photograph and deliberately crisp. the terrain itself never moves.

## the living boundary

the ridge should look decisive at a glance and alive only when watched.

a very thin band outside the photographed skyline uses a slowly evolving fbm/noise field underneath a fixed ordered-dither threshold pattern. the base mountain never fades or translates. instead, a sparse set of individual pixels just outside the edge can appear, disappear, or lift by roughly a pixel as the field changes.

this is not blur, glow, feathering, or an animated mountain silhouette.

## motion

motion belongs to the air, not the mountain. it should be noticeable when someone stays with the first viewport, but it must never become a looping effect pasted over the photograph.

the celestial layer uses the fixed coordinates of vadodara, india. `suncalc` resolves the current sun and moon altitude, azimuth, sunrise and sunset, lunar illumination, waxing direction, and bright-limb angle. the browser refreshes that projection once a minute. it never asks for the visitor's location and does not call a weather service.

### dark

- the sky is visibly populated, with an irregular field rather than a decorative star pattern. portrait gets roughly one hundred stars and desktop gets roughly one hundred and seventy, leaving calm gaps around the writing.
- stars twinkle on short, mismatched cycles; brighter ones occasionally resolve into a tiny cross-shaped glint. a small subset fully fades out and returns at another seat.
- a group of anchor stars keeps a visible floor while fainter stars breathe more freely. the sky should look inhabited immediately, not only after staring at it.
- when the moon is above vadodara's horizon, a dithered moon is projected into the sky. its illuminated fraction, waxing or waning side, and terminator angle come from the current lunar phase. sparse rim pixels twinkle independently: each vibrates by less than a pixel, eases a few pixels outward, and dims at its furthest point on a long private cycle. there is no shared pulse or solid halo. if the moon is below the horizon, the honest result is no moon.
- a second faint mist field gives the valley a little more depth without competing with the sky.
- the first comet arrives between 4.5 and 7.5 seconds; later ones return at irregular tens-of-seconds intervals. they stay quick and constrained above the ridge.
- dim satellites cross often enough that a person lingering in the hero is likely to catch one, while remaining easy to miss in a quick visit.

### light

- there are no daytime stars.
- the empty paper has a fixed, extremely sparse dither texture so it reads as material rather than unfinished space.
- when the sun is above vadodara's horizon, its progress between local sunrise and sunset controls its horizontal position and its calculated altitude controls its height. its ordered-dither edge and stippled corona use the same print language as the mountain; there is no glow or gradient.
- the sun's heat lives in independently moving edge pixels. each pixel has its own long cycle, tiny tangential vibration, and short radial range. they continuously but asynchronously ease away from the disc and dim, so the edge blazes without bursts, rays, or a synchronized breathing halo.
- there is no horizontal cirrus strip. a bounded cloud field exposed its rectangular sampling region and looked like a line of interface noise, so it was removed.
- daylight is weather-led through systems that leave the terrain geometry fixed.
- **thermal shimmer** lives exclusively along the ridge edge: a thin band of sparse individual pixels just above the skyline that appear, disappear, and occasionally lift by ~1px as a warped noise field slowly evolves. the effect reads as high-altitude wind blowing snow off the summit or thermal convection shimmering at the rock/sky boundary. it uses the same ink colour and bayer-threshold gating as the terrain, so it looks native rather than applied.
- a deterministic summit gust arrives within the first few seconds, pushing the highest loose pixels rightward as visible spindrift. later gusts repeat quietly.
- **diurnal shadow breathing** lives in the valley and couloir areas of the terrain: translucent paper-coloured dots that modulate which terrain pixels are partially lightened. two interacting warped-noise fields at different scales and speeds (roughly 25 to 40 second cycles) create the impression that the sun angle is imperceptibly shifting. the mountain "feels different" after ten seconds while its geometry stays fixed. the dots are 1px, sparse, and capped at low alpha so they lighten rather than erase.
- neither effect translates across the page. both reform in place through noise field evolution.

`prefers-reduced-motion` freezes the same composition at a stable phase.

live weather is deliberately excluded. a remote weather feed would make the hero dependent on a third party and surrender the composition to noisy, coarse conditions such as a generic `cloudy` status. the existing solar heat, spindrift, and shadow systems provide atmosphere without pretending to be a forecast.

## voice

lowercase is part of the voice, not a gimmick.

copy should be plain and specific. avoid résumé verbs stacked into bullets. avoid abstract claims such as "building resilient systems at scale." show one failure mode, one strange bug, one concrete implementation detail instead.

project links should not turn every row into an interface. project names are plain text; github is available once, quietly, after the list and in the footer.

## palette

light mode is warm paper, charcoal ink, and a single rust accent.

dark mode is near-black, bone ink, and the same rust made slightly brighter.

the themes are composed separately. mountain tone mapping and weather have theme-specific density/alpha; dark gets the active sky, light gets the heavier weather. neither is an inversion of the other.

## September editorial revision

The daytime scene now uses a cool upper sky, warm horizon and an irregular,
moving dithered cloud banks to balance the copy. The hero fills the viewport.
Clouds swell at midday, flatten and warm near sunset, and thin at night.
Double-clicking the sun or moon enters a reversible, unobstructed watch mode;
the explicit watch button provides the same view without a timed animation.
Solar timing and lunar phase remain calculated, but screen placement is composed
for legibility: the sun occupies the right of the desktop scene and celestial
bodies continue behind the writing. This is an illustration driven by a real clock,
not a sky chart. These choices supersede exact screen-position constraints above.

Three work examples lead; the remaining seven are preserved in native details.
The handover figures precede the examples. CBManager has a real screenshot from
its repository, and contact ends with a readable email address. Mobile labels
use whole-pixel font sizes and roomier tap targets.

## September lighting revision

Cloud layers now travel sideways at distinct, readily visible speeds. Daytime
snow has a cool surface colour rather than inheriting white page paper. Night
terrain and snow glints follow moon illumination and altitude, with a restrained
ambient floor for moonless nights. This is an illustrative exposure curve.

Watch mode belongs to the landscape: its entry sits in the lower-right corner,
away from selected work. A small close glyph replaces the boxed exit label,
while retaining a 44px target, accessible name and Escape support.

## Continuous weather and celestial paths

Clouds retain an identity while travelling left to right. Only after leaving
the frame are they replaced offscreen with varied width, height, form and wind
speed. Randomness happens at birth, never per frame.

The sun traverses one left-to-right daylight arc. Both celestial bodies use a
shared altitude projection and are occluded by the terrain, with no copy-avoidance
position changes. Reading and watch modes use the same sky, including behind
the text. The sunset glow follows the solar position.

Double-click, Konami and the timelapse/month words dispatch the same day/month
handlers; those handlers own entering watch mode and starting their timers.

## Sky behind the text

The sky continues behind the hero text at full density. Clearing even feathered
gaps around individual lines left pale patches in the sunset and made the text
look pasted on. Clouds, afterglow, the sun's corona and the moon's aura no longer
measure or fade around the copy. The selected-work link has no backing either.

The paragraph uses the normal ink colour for contrast. The existing placement
logic still lifts the copy above the mountain on short screens. Watch mode
hides the text without changing the sky underneath it. The homepage hero has a
42rem minimum height so wrapped copy and the link clear the ridge on small phones.

## What stands over this range

Four forms, each with its own altitude, speed and edge: cirrus high and quick on
the jet stream; cumulus lower, slower and lumpier, and far more of it by day
because convection needs the sun; the lenticular lens that forms in the standing
wave downwind of the ridge, domed on top, cut flat underneath at the
condensation level, tapering to points, and almost stationary; and the bank that
lies at pass height. The summit banner is not modelled, because nothing in a field of
drifting viewport fractions can be honest about a cloud that belongs to one
mountain rather than to the sky.

The sheets run off both edges of the frame and the discrete forms do not, which
is the actual difference between them. Cirrus and stratus are one layer laid
over the whole sky; a cumulus is a single body of air and a lenticular is one
wave standing over one ridge. Sheets cut to half the width read as islands and
left the sky looking sparse. Their surface wobble is written in cloud-relative
units, so it is scaled by width as well, or a sheet three times the size of a
puff gets the same few undulations stretched across the frame and comes out
glassy.

An ordered dither is also a lattice, and a lattice at roughly half density is a
checkerboard. Daylight hides it; at night every lit cell is bright against
near-black and the grid is the first thing you see. The fix is a nudge and not a
replacement: the ordering is what makes a smooth density field read as one body
rather than as grain, and swapping in a per-cell hash outright scatters the cells
at random and the cloud comes out as static. The hash takes an eighth of the
threshold. The cell itself is two CSS pixels rather than three, because the
terrain dithers at one and a cloud lying on the ridge is read directly against
that grain.

## Cloud does not stop at the skyline

A sky that ends in a clean line along the ridge is what reads as a sticker, and
over this range it is also wrong: the ordinary sight in the sanctuary is a deck
lying in the valley with the summits standing clear of it, cloud pouring through
the passes, cloud on the mid-slopes while the tops are in sun. So the low forms
are allowed below the skyline and the high ones are not. Cirrus is eight
kilometres up and can no more lie on a slope than the moon can.

Anything in front of the mountain prints bright. Ink on shadowed rock is not
merely invisible, it is backwards, which the valley fog had already learned. The
cloud layer keeps two plates and sorts cells into them by the ridge height under
their own column; that sorting is also what replaced a clip path the renderer was
building a thousand line segments for on every frame. On the range the deck is
thinned to well under half, because the photograph is the point.

The valley fog stays daylight-only. Radiation fog is genuinely at its thickest
overnight, and running it after dark was tried: at the exposure the night terrain
can carry it read as a grey wash lying over the left of the range rather than as
mist in a basin, and it took the mountain's shape down with it. The cloud deck
that crosses the ridge covers the same ground more honestly, so the fog was left
where it works.

## Timed runs give the page back

The day run and the month run are finite theatre. They open watch mode, and when
their timer is up they close it again and return the reader to the page. The
watch button is the mode you stay in. A run started while already watching leaves
that view alone, because the visitor chose it.

That last rule needs one qualification, and it is the whole reason the runs used
to strand people. A run restarted while another is still going must not ask the
page who opened watch mode: the mode is already open, the answer comes back "the
visitor did", and the run then politely declines to close a view nobody chose.
Pressing the code twice, or double-clicking the sun again while watching, which
is the obvious thing to do, left no way out but Escape. A restarted run inherits
the previous run's answer instead of recomputing it.

## One clock, and a word to speed it up

Every layer now takes its time from a single scene clock kept by the shared
loop, rather than from the wall. That is what makes `fast` a one-line change:
the multiplier lives in the loop, and the clouds, the corona, the lunar aura,
the ridge motes, the snow, the birds and the comets all follow without any of
them knowing it happened. It steps the sky through double and triple speed and
back. It does not move the hour, because the words for walking the clock
already exist.

The layers must not mix clocks. Several used to seed a rebuild with
performance.now() and then take frame times from the loop, which was harmless
only while the two agreed. Under a multiplier they do not: deltas come out
negative and the layer either runs backwards or stops. Wall time is still the
right answer for three things and they keep it, being the frame-rate meter, the
double-tap window and the pointer velocity, none of which belong to the scene.

## Nothing is laid out at one pixel

A hidden or restoring pane measures the hero at nothing, and the renderer used
to round that up to a pixel. That does not rescue the measurement, it launders
it: a one-pixel plate was baked into the canvas and into the state every layer
above reads, each of them drew its single column stretched across the frame, and
the mountain came out as horizontal bands. Nothing corrected it afterwards,
because every layer's staleness check compares against what it last built, and a
bad build looks settled.

The measurement is refused now, and a refusal schedules its own retry rather
than waiting to be told. None of the signals that would tell us are guaranteed:
resize is not fired for a pane being restored, and a ResizeObserver on an element
that is not being laid out has nothing to report. The layers above hold the same
line, and they watch skylayout as well as the frame loop, because that loop is
halted while the tab is hidden, never starts under reduced motion, and is
stopped outright by `still`.

## Overcast is real and it is still not here

Eight oktas is the commonest sky there is, and over this range in monsoon season
it is most days, so a layer that fills the frame was built. It came out again.
An overcast sky is the one sky with nothing in it, and the subject of this page
is a mountain: a weather state whose entire content is that you cannot see the
mountain makes the page worse for every minute it is up. Being true to the place
is not the only bar a thing has to clear. Nothing in the field spans the frame
now.

## Long is not the same as unbroken

A thin ellipse stretched across half the frame is a lozenge, not a cirrus, and at
sixty to one it reads as a rule drawn on the picture. Cirrus is ice falling
through wind shear: it arrives as strands with sky between them and it varies
along its length. So the forms carry a fibre value, and the body of a fibrous one
is cut by two slow waves beaten against each other and clipped at zero, which
thins it and parts it as it goes. Cirrus is fully fibrous, the bank about half,
the overcast barely, and the lens not at all, because an unbroken outline is the
entire reason a lens reads as a lens.

That is also the answer to length. A long form does not need to be short, it
needs to stop being one continuous object.

## Lopsided and leaning

An ellipse is perfectly symmetric about its centre, so every cloud was putting
its densest point exactly in the middle and lying exactly level. At cumulus
proportions nobody notices. Stretched to a band across most of the sky it is the
whole problem: it reads as a lozenge ruled onto the picture, and no amount of
breaking it into strands fixes a shape that is still bilaterally symmetric.

So each cloud is born with a heavy end and a slope. One side carries up to half
again what the other does, and the long axis walks off level as it crosses,
further for the fibrous forms than the solid ones. The shape was never the
problem with a long cloud. The symmetry was.

## Type knocked out of the discs

The sky still runs behind the copy at full density, but the two solid things in
it no longer erase it. The moon is a bone disc and the night ink is bone, so a
moon rising through the paragraph took whole words with it, and the rust sun
does the same to charcoal. Moving the bodies would make the sky lie, and clearing
the sky around the copy was already tried and rejected. So where a disc touches
part of the copy, that part gets a hairline of ground around its letters. In
print that is a knockout, and it is the same move the sun's rim already makes to
cut its own corona. On open sky the hairline is the colour of the sky and cannot
be seen. The ground is its own token, `--knockout`, because through civil
twilight the hero keeps dark inks over a lit sky while the page colour has
already turned to night.

## The deck prints at the terrain's pitch

The land plate used to be laid down in the same two-pixel cells as the sky,
thinned to well under half so the photograph reads through it. Thinned that far,
an ordered dither is a lattice of isolated squares, and paper squares on dark
rock came out as a strip of lit LEDs, by day and by night. The land plate now
prints in one-pixel dots, the grain of the mountain under it. Density is still
worked out once per two-pixel cell, because it is smooth at that scale, and only
the threshold runs per dot, into a pixel buffer that is wiped and uploaded only
where the deck was or now is. Most builds have no deck on the range at all, and
those skip the land plate entirely.

## Below the fold is the same press

The hero was printed and everything under it was a tidy document: a hard cut,
then hairlines at every level, `01 WORK` in small capitals, four big numbers in a
row. Nothing down there could have told you which site it belonged to. These rules
replace what is said above about the scenery ending cleanly, and about quiet
labels.

**The seam.** The range runs 64px past the first viewport and breaks up into
paper. It is the page colour rising over the plate, not rock drawn onto the page,
so it is right at every hour without being told the hour. It is stippled in
dots the size of the terrain's own, one device pixel, because paper cells any
larger than the rock's are the LED strip again; that is why there are two tiles. The 64px come out of the photograph's overscan, which sky-v3 was already
drawing below the canvas and throwing away, so nothing above the fold moved:
`frame` is the first viewport and the composition is measured from that, `height`
is the canvas. Keep the seam under a tenth of the shortest hero or the crop starts
to change.

**Reading pages open on the last of that ink.** They still have no scene, for the
reasons already given. They get the foot of the seam across the top and then
paper. Only the foot: the first half of the tile is solid ink and on its own is a
slate bar. It fits above the masthead, which stays on the same line on every
page.

**One dot each.** The Excloud figures are printed as their own count of dots, at
the cell the clouds are made of. 4,000 is a hundred by forty. If a number changes,
`--cols` times `--rows` has to equal it, or it is decoration pretending to be a
chart. The running VMs are the one set in the accent.

**Two columns.** The margin says what a thing is and the body says what there is
to say about it: `--margin-col`, shared by work, projects, the footer, the
colophon, the writing index and a post, so a title does not jump sideways between
the list and the piece. The two columns meet on their first baseline. Dotted rules
separate entries, solid ones separate sections, and nothing inside an entry gets a
rule.

**The screenshot stands on the evening sky.** A dark window floating on paper with
a drop shadow is the one thing on the page that was not printed.

**One kind of link.** A row of dots that prints solid when you reach it. The hero's
link is solid already, because dots over a dithered sky are just more sky.

**Code is legible first.** Vitesse is drawn for white and for black. On this paper
its comments were 1.8:1. The hues are kept and their lightness is capped by day
and floored at night, in writing.css and again in admin.css.

## What moves below the fold, and why

Four things, and each has its own reason. Type holds still.

**The edge of the ink.** The front changes shape in place, slowly and all the time,
and a few specks are always coming away from it. The threshold under each dot is
fixed and only the tone above it moves, so the grain never swims. That is also why
the edge is blue noise and not the terrain's error diffusion, which reshuffles a
whole row when one end of it is nudged. On reading pages the loose ink is stopped
short of the masthead. Gusts were tried and taken out: a wave tearing across the
whole front is an event, and it kept landing just as somebody first scrolled to it.

These keep moving while the page scrolls, and are already moving when you reach
them. The sky's canvases are the size of the screen and still stand down for a
scroll, but a strip that freezes under a moving hand is worse than anything
stopping it saves. The edge and the evening are drawn on the graphics card at the
display's own rate: printed a dot at a time in the page's thread they managed
fifteen frames a second, and the specks hopped.

**The tally.** Every plate prints at the same number of dots a second. Twenty land
at once and four thousand take two seconds, so the wait says what the area says.
Afterwards only the machines that were running keep working. They dim and never go
out, because the count has to stay true. The plates are blanked only as they come
within reach of the window, so the page is whole for anything that reads it
without scrolling.

**The evening.** Weather, at a cloud's pace.

**Between pages.** The masthead stands still and a title travels from the list to
the top of its piece. Only from where you can see it: anything off screen fades
instead, or it arrives from thousands of pixels away. It is the stylesheet asking the browser, and a browser that
cannot simply changes pages.

The still tiles are the same functions at time zero, printed by
`node tools/print-tiles.mjs`. Run it after touching `ink-fields.js`, or the page
jumps when the canvas takes over. The shaders in `ink-gl.js` are the same functions
again, so a change to one is a change to both. Where there is no graphics card, and
under reduced motion, the tiles simply stay.

Everything runs on the shared loop, and the loop now stops when nothing on screen
needs it. That includes the sky: it used to paint all five layers at full rate
behind the whole page, so everything under the hero scrolled against a sky nobody
could see.

## The faces, as other people see them

Iowan Old Style exists on Apple devices and nowhere else. Everyone else was
getting Palatino, Georgia or DejaVu, set to letterspacing chosen for Iowan.
Petrona is second in the stack now: the nearest open face in width and colour,
scaled by `size-adjust` to Iowan's x-height. A Mac never downloads it. If you
design on a Mac, check the site somewhere else before believing the type.

Posts are set in the serif. This file, the comments and the editor all said they
were already, and the stylesheet never did it.

Departure Mono is drawn on an 11-unit grid, so whole pixels are necessary and not
sufficient. 11px and 22px are exact; 12 and 13 smear at one device pixel per CSS
pixel. Labels are 11, section titles and years are 22, where the face's own pixel
is the clouds' two-pixel cell. The masthead stays at 13 where the display is dense
enough to carry it and drops to 11 where it is not. Code is the known exception:
11 is too small to read a listing at, so it is 13 everywhere, inline and in
blocks.
