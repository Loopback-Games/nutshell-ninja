"""Chroma-keys a painted backdrop layer on flat magenta into an RGBA PNG.

Usage: python3 tools/key-backdrop.py <in.png> <out.png> <width>

Magenta is the key because the forest art is full of greens. Alpha comes from how much
min(R, B) exceeds G; the same amount is subtracted from R and B to remove magenta spill on the
edges, and fully transparent pixels take the layer's average color so mipmaps don't fringe.
"""

import sys

from PIL import Image, ImageChops, ImageStat

LOW, HIGH = 40, 150  # magenta-ness at which a pixel starts / finishes being transparent


def main() -> None:
    src, dst, width = sys.argv[1], sys.argv[2], int(sys.argv[3])
    im = Image.open(src).convert("RGB")
    im = im.resize((width, round(im.height * width / im.width)), Image.Resampling.LANCZOS)
    r, g, b = im.split()
    magenta = ImageChops.subtract(ImageChops.darker(r, b), g)
    alpha = magenta.point(
        lambda v: 255 if v <= LOW else 0 if v >= HIGH else round(255 * (HIGH - v) / (HIGH - LOW))
    )
    rgb = Image.merge("RGB", (ImageChops.subtract(r, magenta), g, ImageChops.subtract(b, magenta)))
    solid = alpha.point(lambda v: 255 if v > 200 else 0)
    mean = tuple(round(c) for c in ImageStat.Stat(rgb, mask=solid).mean)
    rgb = Image.composite(rgb, Image.new("RGB", rgb.size, mean), alpha.point(lambda v: 255 if v > 8 else 0))
    out = rgb.copy()
    out.putalpha(alpha)
    out.save(dst, optimize=True)
    print(dst, out.size, "mean", mean)


if __name__ == "__main__":
    main()
