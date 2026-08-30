"""
ItsFlag AI — raster logo export.

Draws the mark from its geometric definition (no SVG rasteriser needed) with
16x supersampling, then downsamples with LANCZOS. Three optical cuts:

  128 / 48 px -> the 32-unit master geometry
  16 px       -> a redrawn small cut (2px staff snapped to the pixel grid,
                 shallower swallowtail) because the master turns to mush there

Run:  python brand/logo/export-png.py
"""

from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).parent
SS = 16  # supersample factor

INK = (23, 26, 33, 255)        # #171A21
PAPER = (243, 245, 246, 255)   # #F3F5F6
WHITE = (255, 255, 255, 255)
RED = (195, 34, 40, 255)       # #C32228  Flag Red
RED_LIFT = (234, 83, 88, 255)  # #EA5358  Flag Red, dark-ground cut


def qbez(p0, c, p2, steps=16):
    """Sample a quadratic bezier — used for the softened swallowtail apex."""
    pts = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        pts.append((u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0],
                    u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1]))
    return pts


# (staff x, y, w, h, r) and pennant control points, per cut.
MASTER = {
    "staff": (6.0, 3.0, 3.4, 26.0, 1.7),
    "pennant": [(9.4, 5.0), (26.0, 5.0), (21.99, 11.58)]
    + qbez((21.99, 11.58), (21.0, 13.2), (21.99, 14.82))
    + [(26.0, 21.4), (9.4, 21.4)],
    "box": 32.0,
}

SMALL = {  # 16-unit space: staff spans exactly 2px, edges on whole pixels
    "staff": (3.0, 1.0, 2.0, 14.0, 1.0),
    "pennant": [(5.0, 2.0), (13.5, 2.0), (11.6, 5.75)]
    + qbez((11.6, 5.75), (11.1, 6.5), (11.6, 7.25), 8)
    + [(13.5, 11.0), (5.0, 11.0)],
    "box": 16.0,
}


def draw(size, cut, staff_fill, pennant_fill, tile=None):
    """tile: None for transparent, else (fill, corner_radius_ratio, inset_ratio)."""
    px = size * SS
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    box = cut["box"]
    if tile:
        fill, radius_ratio, inset = tile
        d.rounded_rectangle([0, 0, px - 1, px - 1], radius=px * radius_ratio, fill=fill)
        # Fit the artwork bounds (x 6..26 / y 3..29 in master terms) inside the inset.
        xs = [p[0] for p in cut["pennant"]] + [cut["staff"][0], cut["staff"][0] + cut["staff"][2]]
        ys = [p[1] for p in cut["pennant"]] + [cut["staff"][1], cut["staff"][1] + cut["staff"][3]]
        aw, ah = max(xs) - min(xs), max(ys) - min(ys)
        avail = px * (1 - 2 * inset)
        s = avail / max(aw, ah)
        ox = px * inset - min(xs) * s + (avail - aw * s) / 2
        oy = px * inset - min(ys) * s + (avail - ah * s) / 2
    else:
        s = px / box
        ox = oy = 0.0

    def T(p):
        return (p[0] * s + ox, p[1] * s + oy)

    d.polygon([T(p) for p in cut["pennant"]], fill=pennant_fill)

    x, y, w, h, r = cut["staff"]
    x0, y0 = T((x, y))
    x1, y1 = T((x + w, y + h))
    d.rounded_rectangle([x0, y0, x1, y1], radius=r * s, fill=staff_fill)

    return img.resize((size, size), Image.LANCZOS)


def main():
    for size in (128, 48, 16):
        cut = SMALL if size == 16 else MASTER

        draw(size, cut, INK, RED).save(OUT / f"itsflag-mark-{size}.png")
        draw(size, cut, PAPER, RED_LIFT).save(OUT / f"itsflag-mark-on-dark-{size}.png")
        # App / extension tile: reads on any browser theme, unlike a bare mark.
        draw(size, cut, WHITE, RED_LIFT, tile=(INK, 0.22, 0.17)).save(
            OUT / f"itsflag-icon-{size}.png"
        )
        print(f"  {size:>3}px  mark / mark-on-dark / icon")

    print("done ->", OUT)


if __name__ == "__main__":
    main()
