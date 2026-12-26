# Wet Paint Racing artwork

- **The logo** (`public/assets/ui/logo.webp`) comes from `brand/logo.png`: heavy brush lettering in title case, with the tagline close below it.
- **Icons** (`public/assets/ui/`) come from `brand/icon.png`: tyre marks in the six pigments, lined up like a tread. They are square and full-bleed, because iOS and Android cut their own corners.
- **The social card** (`public/assets/img/og-image.jpg`) is 1200 × 630 and is also the picture at the top of the README. It was drawn for the game, not taken from it, so it doesn't change when the game does.
- **Launch images** (`public/assets/startup/`) aren't committed: the workflow makes them before each build. The matching `<link>` tags are in `index.html`. For a new device, add its size to `DEVICES` in `scripts/startup-images.py`, run `python3 scripts/startup-images.py` (it needs Pillow), and replace the tags with the ones it prints. `npm run startup` makes the images without printing the tags.

To make the smaller files again:

```sh
magick brand/logo.png -resize 1200x -quality 90 public/assets/ui/logo.webp
magick brand/icon.png -resize 512x public/assets/ui/icon-512.png        # and 192, 180 for apple-touch-icon, 32 for favicon-32
```

The page background, `#splash`, the launch images, the manifest and `theme-color` all use `#f4efe6`, and the logo is the same size on the loading screen and in the launch images. If you change one, change them all.
