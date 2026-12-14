# Art provenance

The original sky, forest layers, tiling textures, and title were generated on 2026-12-12 with the Codex CLI's built-in image generation tool
through `tools/codex-image.sh`, which wraps each prompt as:

> Use your image generation tool to create {prompt} Only generate the image; do not write or edit any files.

The originals live in this folder. The game ships processed copies:

- `public/textures/*.jpg`: resized to 1024×1024, JPEG quality 88 (ImageMagick).
- `public/backdrops/sky.jpg`: resized to 2048 wide, keeping the painted aspect, JPEG quality 88.
- `public/backdrops/{far,mid,near}.png`: resized to 2048 wide, then chroma-keyed on magenta with
  `tools/key-backdrop.py` (alpha from magenta-ness, spill removed, transparent pixels filled with
  the layer's mean color). Magenta replaces the plan's green key because the art is mostly green.
- `public/ui/title.jpg`: resized to 1920 wide, JPEG quality 86.

The project owner modeled the badger boss in the Tripo studio, so no badger concept was generated
(see `assets/models/PROVENANCE.md`).

| File                        | Prompt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `textures/bark.png`         | a seamless, tileable, top-down texture: rough old oak bark with deep vertical furrows, cool grey-brown and chocolate tones, a little green moss in the cracks. Square, evenly lit with no lighting gradient or vignette, no text, no logos, no people. The left/right and top/bottom edges must tile seamlessly. Hand-painted stylized animated-feature look, soft shapes, rich saturated color, gentle detail.                                                                                                                                                                                           |
| `textures/moss.png`         | a seamless, tileable, top-down texture: a soft cushion of lush forest moss, rich green with yellow-green highlights and tiny sprigs. Square, evenly lit with no lighting gradient or vignette, no text, no logos, no people. The left/right and top/bottom edges must tile seamlessly. Hand-painted stylized animated-feature look, soft shapes, rich saturated color, gentle detail.                                                                                                                                                                                                                     |
| `textures/dirt.png`         | a seamless, tileable, top-down texture: packed forest-floor earth path, warm umber soil with small pebbles and a few tiny roots. Square, evenly lit with no lighting gradient or vignette, no text, no logos, no people. The left/right and top/bottom edges must tile seamlessly. Hand-painted stylized animated-feature look, soft shapes, rich saturated color, gentle detail.                                                                                                                                                                                                                         |
| `textures/leaf_litter.png`  | a seamless, tileable, top-down texture: forest floor covered in fallen autumn and green leaves, acorn caps and twigs, warm ochre, rust and olive. Square, evenly lit with no lighting gradient or vignette, no text, no logos, no people. The left/right and top/bottom edges must tile seamlessly. Hand-painted stylized animated-feature look, soft shapes, rich saturated color, gentle detail.                                                                                                                                                                                                        |
| `textures/stone.png`        | a seamless, tileable, top-down texture: rounded mossy river stones and boulder surface, soft blue-grey with warm lichen spots. Square, evenly lit with no lighting gradient or vignette, no text, no logos, no people. The left/right and top/bottom edges must tile seamlessly. Hand-painted stylized animated-feature look, soft shapes, rich saturated color, gentle detail.                                                                                                                                                                                                                           |
| `textures/mushroom_cap.png` | a seamless, tileable, top-down texture: the surface of a cartoon toadstool mushroom cap, warm red with soft cream spots of varied sizes. Square, evenly lit with no lighting gradient or vignette, no text, no logos, no people. The left/right and top/bottom edges must tile seamlessly. Hand-painted stylized animated-feature look, soft shapes, rich saturated color, gentle detail.                                                                                                                                                                                                                 |
| `textures/wood_end.png`     | a square texture of a sawn log cross-section filling the whole frame edge to edge: concentric honey-colored tree rings, a few radial cracks, no bark visible. Square, evenly lit with no lighting gradient or vignette, no text, no logos, no people. Hand-painted stylized animated-feature look, soft shapes, rich saturated color, gentle detail.                                                                                                                                                                                                                                                      |
| `backdrops/sky.png`         | a side-on painted background layer for a 3D animated-film-style forest side-scroller, the sky only: a soft late-morning sky, warm cream near the bottom horizon rising to gentle clear blue at the top, a few soft rounded painterly clouds, warm late-morning light from the left, atmospheric perspective, no characters, no text, horizontally seamless: the left and right edges must continue into each other so the image tiles side by side. Wide landscape format.                                                                                                                                |
| `backdrops/far.png`         | a side-on painted background layer for a 3D animated-film-style forest side-scroller, distant rolling forested hills in hazy blue-green filling only the bottom 40 percent of the image as one continuous band, everything above the hills is a perfectly flat solid pure magenta (#FF00FF) chroma-key background with no gradient, warm late-morning light from the left, atmospheric perspective, no characters, no text, horizontally seamless: the left and right edges must continue into each other so the image tiles side by side. Wide landscape format.                                         |
| `backdrops/mid.png`         | a side-on painted background layer for a 3D animated-film-style forest side-scroller, a middle-distance band of soft rounded deciduous tree canopies and slender trunks in muted sage green and warm brown, occupying the bottom 70 percent, all sky and gaps are a perfectly flat solid pure magenta (#FF00FF) chroma-key background with no gradient, warm late-morning light from the left, atmospheric perspective, no characters, no text, horizontally seamless: the left and right edges must continue into each other so the image tiles side by side. Wide landscape format.                     |
| `backdrops/near.png`        | a side-on painted background layer for a 3D animated-film-style forest side-scroller, close foreground forest silhouettes: large rounded fern fronds, bushes and the bases of thick tree trunks in deep shaded greens and browns along the bottom 35 percent only, everything else is a perfectly flat solid pure magenta (#FF00FF) chroma-key background with no gradient, warm late-morning light from the left, atmospheric perspective, no characters, no text, horizontally seamless: the left and right edges must continue into each other so the image tiles side by side. Wide landscape format. |
| `ui/title.png`              | a wide cinematic key-art painting for an animated-film-style forest adventure game: a sunlit ancient oak forest vista with golden light shafts through the canopy, mossy roots and a winding path, floating pollen, rich saturated warm greens and golds; keep the left third of the image calm and uncluttered (soft dappled foliage) so a title can sit there, no characters, no animals, no text, no logos. Wide landscape format.                                                                                                                                                                     |

## Whispering Oaks vistas and foliage

Created with the built-in image generation tool on December 12, 2026.
The prompts below summarize the art direction. Each panorama atlas has three
full-width rows with no gutters. The game crops inside each row and scrolls the view
with the camera. ImageMagick encoded the atlases as JPEG at quality 94 without
resizing and the transparent oak spray as 512 × 512 WebP at quality 93.

| Source                  | Art direction, from top to bottom                                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backdrops/valleys.png` | An acorn village among spring oaks, a mill beside turquoise waterfalls, and a lantern-lit hollow in a thorny clearing at sunset.                                |
| `backdrops/heights.png` | A blue cavern beneath roots with luminous mushrooms, lookout towers linked by bridges above the clouds, and an autumn hillside pagoda surrounded by red maples. |
| `textures/oak.png`      | An isolated cluster of overlapping oak leaves, with yellow-green translucent edges and teal shadows.                                                            |

## Lantern Lane panoramas

The built-in image generation tool created five original plates. The PNG sources are in
`assets/art/backdrops/`. ImageMagick encoded the matching JPEGs in `public/backdrops/`
at quality 92. Each request used the following shared prompt followed by its section description.

> Produce ONE ultra-wide 2.5:1 cinematic panoramic environment matte painting, edge to edge, as an original background plate for a 3D family animated film set in Lantern Lane, a whimsical Japanese hillside neighborhood of little timber homes with sculpted curved ceramic blue roof tiles. Pixar movie quality, sophisticated shape language and appealing stylized hand-crafted forms, luxurious tactile details, beautiful cinematic color script, rich global illumination, atmospheric perspective, luminous soft bounced light, crisp foreground edges and depth layers, feature quality stylized CGI. Side view across the district from afar, medium wide lens, no large foreground objects. The far or middle distance occupies the entire image. Focal landmarks in the upper half with generous sky. A side-scrolling playfield will obscure the bottom third, keep it simple and in cool shadow. No characters, no animals, no people, no typography, writing, signs, text, watermark, borders or UI, no platforms.

### `lane-shops`

> Bright peach late afternoon sunshine. A welcoming view down a descending shopping street to a blue bay. Staggered little houses on both sides, a steamed bun bakery, a tiny rooftop windmill, scarlet parasols, hanging indigo textiles, sunlit potted tangerines and colorful laundry on the balconies. A row of painted carp windsocks sails across the sky. Big ivory clouds, a soft turquoise sky and distant hills.

### `lane-canal`

> Turquoise neighborhood canal in luminous late afternoon. A gracefully arching vermilion pedestrian bridge spans the canal in the middle distance, its bright reflection shimmers, with colorful moored skiffs. Cascades of lavender wisteria over cream plaster waterside houses, stone quay steps and copper gutters. Distant clouds and rooftops stacked up the hillside, honey sunlight from upper left. No waterfalls.

### `lane-roofs`

> High above an endless sea of dark teal roof ridges with chunky handmade finials and curved eaves at blazing golden hour. Majestic apricot and coral sky with billowing pink clouds. Amber light silhouettes a distinctive tall old wooden fire watchtower with a pitched roof on the left third, a thin plume of steam curls above a bathhouse chimney on the right. Long glints of reflected sunset on the distant harbor, rooftops in violet shadow below.

### `lane-market`

> Blue hour festival at the market with luscious deep periwinkle sky and a thin crescent moon. A glowing winding alley with canopies over tiny food stalls, orange pools of lantern light, bamboo baskets of produce, curling steam, festive strings of luminous round rice paper lanterns garlanded across the top from house to house, dark indigo timber facades. A large decorative red paper goldfish lantern floats above the roofs on the right. Warm rich gold and cool indigo.

### `lane-courtyard`

> A breathtaking quiet rooftop sanctuary under a HUGE luminous ivory full moon suspended in a midnight cobalt sky with silver clouds and stars above the distant scattered warm window lights of the sleeping town on the hillside below, soft rolling sea mist between hills, dark sweeping temple rooftops at the far edges, pink cherry blossom branches with petals glowing along the two upper corners. Unobstructed central sky and open middle; no temple or bell in center. Strong dark blue, lilac, and pale icy cyan palette.
