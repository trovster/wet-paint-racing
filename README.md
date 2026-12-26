![Wet Paint Racing. Leave your mark on every corner.](public/assets/img/og-image.jpg)

# Wet Paint Racing

> **Leave your mark on every corner.**

[![Play Wet Paint Racing](play-the-game.svg)](https://wet-paint-racing.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/wet-paint-racing/)

A watercolour racer, built with three.js. The track is a sheet of paper, and your tyres are wet with paint. Every lap leaves hair-thin lines, every drift leaves a wash, and when the race is over the road is a painting that you can sign, keep and send.

| | Touch | Keyboard |
| --- | --- | --- |
| Steer | Hold ← or → on the pad | ← / → or A / D |
| Go and brake | It goes by itself. Hold Brake to stop, and then to reverse | ↑ / ↓ or W / S |
| Handbrake | Hold Drift | Space |
| Use a pot | Tap the pot | Shift or E |
| Pause | Button, top right | P or Escape |
| Mute | Button beside it | M |

The handbrake is what paints. On a straight it drags the back wheels, and in a corner it lets the tail slide out. Either way it's slower than driving cleanly. So there are two results, and they pull against each other: where you came, and how much of the road is yours. First at both is three stars.

- **Race:** three laps against four rivals. Rigger is neat, Mop slides everywhere, Fan always goes wide, and Sable is smooth and quick.
- **Turf:** two minutes. Whoever has the most road in their colour wins.
- **Doodle:** no rivals, no clock, no barriers and no end to the paint. Drive over anything.

You start with one colour and a full tank. Drifting empties it, and an empty tank only draws pencil lines, so look out for pots:

| Pot | What it does |
| --- | --- |
| Refill | Half a tank, in the colour of the pot |
| Second Colour | One colour from each side, for a lap |
| Fat Brush | Washes are nearly twice as wide for 8 seconds |
| Water | Dry paint runs again wherever you drive |
| Splatter | Drops a big blot that others slide on |
| Flick | A burst of speed and a spray of drops |

There are eight sheets: First Wash, Teacup, Figure of Ate, Greenhouse, Harbour, Ink Well on dark paper, Big Top, and Blank Page, which has gates and no road.

The last 24 paintings are kept in your portfolio, on your own device. Give them names, and pin the ones you love so that they stay. **Paint more** goes on with a painting where you left off, with no rivals and no clock. Finishing it again replaces the one in the portfolio, and leaving doesn't change it. **Share** makes a picture of the whole sheet, the best square of it, or a tall one for a phone's wallpaper. Nothing is uploaded.

## Development

Use Node 24 (`.nvmrc`). Run `npm ci`, then `npm run dev`. `npm test` checks the tracks, the driving and the races, with rivals that finish every sheet by themselves. `npm run build` type-checks and builds `dist/`.

Add these to the URL to jump to a view:

- `?sheet=teacup` and `?mode=race|turf|doodle` start straight away. The sheets are `first-wash`, `teacup`, `figure-of-ate`, `greenhouse`, `harbour`, `ink-well`, `big-top` and `blank-page`.
- `?bot` drives by itself, and doesn't count towards your best results.
- `?laps=1` is a short race.
- `?seed=7` sets out the same pots, with the same rivals.
- `?print` goes straight to the finished picture.
- `?touch=1` shows the touch controls.
- `?stats` shows the driving numbers.

`window.game` is available in development.

## How it works

- `src/sim/`: tracks, driving, rivals, pots and who has painted what. It doesn't use three.js and runs on a fixed 120 Hz step, so tests can replay it exactly. A race leaves a list of marks and events behind, and knows nothing about how they look or sound.
- `src/game/`: the paper, the paint, the scenery, the cars, the synthesised sound, the pictures for sharing, and the game itself (`Game.ts`).

**The paint** (`Paint.ts`) is two pictures of the whole sheet: one wet, one dry. They don't store colours but how much light the paint soaks up, so laying one colour over another multiplies them, as real watercolour does. Marks go into the wet picture. Thirty times a second, water creeps from there into dry paper along its grain, pigment follows wherever there's water on both sides, and what dries goes into the other picture for good. Only squares of the sheet that are still wet are worked on.

**The paper** (`Paper.ts`) is drawn in one shader from the shape of the road and those two pictures. The race paints straight on to the ground you're driving over, so the finished painting isn't made afterwards. It's the track with the cars taken off.

**A kept painting** is a picture for looking at, and a second one with the paint itself, wet and dry together, that goes straight back into the dry picture when you paint more. Both are in IndexedDB.

**The scenery** starts pale and takes up colour as paint runs near it, so the picture fills in as the race goes on.

If a device can't keep up, the game draws fewer pixels, and then the paint bleeds in slower steps.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds and deploys the game on every push to `main`. Set the repository's Pages source to **GitHub Actions**. It gets the public URL and base path from GitHub, so it works at a repository path and at a custom domain. To build for a particular URL by hand:

```sh
VITE_SITE_URL=https://example.com/wet-paint-racing/ npm run build -- --base=/wet-paint-racing/
```

The build also emits `sw.js`, which stores the whole game so that it plays offline after the first visit (on https or localhost).

## Assets

The tracks, scenery, cars and paint are made in code, and the sound is synthesised, so there are no models, textures or recordings to download. For the logo, icons, social card and launch images, see [docs/artwork.md](docs/artwork.md).

- Lettering in the game: [Caveat Brush](https://github.com/googlefonts/caveat) by Impallari Type (SIL Open Font License).
