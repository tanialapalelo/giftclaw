#!/usr/bin/env python3
"""Draws the pixel art behind each theme into public/scenes/.

One picture pixel is one stage unit (lib/claw-geometry.ts), so the pile covers
roughly the lower third and the claw rests at the top. No dependencies:

    python3 scripts/draw-scenes.py
"""
import math
import random
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "scenes"
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def rgba(color, alpha=255):
    return (*(int(color[i : i + 2], 16) for i in (1, 3, 5)), alpha)


class Canvas:
    def __init__(self, size):
        self.n = size
        self.px = [[(0, 0, 0, 0)] * size for _ in range(size)]

    def dot(self, x, y, color, alpha=255):
        x, y = int(x), int(y)
        if 0 <= x < self.n and 0 <= y < self.n:
            self.px[y][x] = rgba(color, alpha)

    def rect(self, x, y, w, h, color):
        for j in range(int(y), int(y + h)):
            for i in range(int(x), int(x + w)):
                self.dot(i, j, color)

    def disc(self, cx, cy, r, color, inside=lambda x, y: True):
        for y in range(int(cy - r), int(cy + r) + 1):
            for x in range(int(cx - r), int(cx + r) + 1):
                if math.hypot(x - cx, y - cy) <= r and inside(x, y):
                    self.dot(x, y, color)

    def sky(self, colors, bottom):
        """Dithered bands instead of a smooth gradient"""
        for y in range(self.n):
            t = min(y / bottom, 0.999) * (len(colors) - 1)
            band, part = int(t), t % 1
            for x in range(self.n):
                step = part > (BAYER[y % 4][x % 4] + 0.5) / 16
                self.dot(x, y, colors[band + step])

    def ridge(self, height, color, edge=None):
        for x in range(self.n):
            top = int(height(x))
            for y in range(top, self.n):
                self.dot(x, y, edge if edge and y < top + 2 else color)

    def sprite(self, x, y, rows, colors, alpha=255):
        for j, row in enumerate(rows):
            for i, key in enumerate(row):
                if key in colors:
                    self.dot(x + i, y + j, colors[key], alpha)

    def save(self, name):
        def chunk(tag, data):
            body = tag + data
            return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

        raw = b"".join(b"\0" + bytes(v for p in row for v in p) for row in self.px)
        head = struct.pack(">IIBBBBB", self.n, self.n, 8, 6, 0, 0, 0)
        (OUT / name).write_bytes(
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", head)
            + chunk(b"IDAT", zlib.compress(raw, 9))
            + chunk(b"IEND", b"")
        )


CLOUD = [
    "......WWWW..........",
    "....WWWWWWWW.WWW....",
    "...WWWWWWWWWWWWWWW..",
    ".WWWWWWWWWWWWWWWWWW.",
    "WWWWWWWWWWWWWWWWWWWW",
    ".SSWWWWSSSWWWWWSSSS.",
]
HEART = [".R.R.", "RRRRR", "RRRRR", ".RRR.", "..R.."]
STAR = ["..Y..", ".YYY.", "YYYYY", ".YYY.", "..Y.."]
SPARK = [".W.", "WWW", ".W."]
PETAL = ["PP.", "PPP", ".P."]


def bold():
    """Midnight city with the lights on"""
    rnd = random.Random(5)
    c = Canvas(100)
    c.sky(["#090d2c", "#171a55", "#3a2583", "#7d3398", "#d9528f", "#ff9a7a"], 66)
    for _ in range(38):
        c.dot(rnd.randrange(20, 100), rnd.randrange(3, 34), "#cfd8ff")
    for x, y in ((30, 15), (52, 30), (72, 27)):
        c.sprite(x, y, SPARK, {"W": "#cfd8ff"})
        c.dot(x + 1, y + 1, "#ffffff")
    c.disc(87, 21, 8, "#f4f1ff", lambda x, y: math.hypot(x - 90, y - 18) > 7)
    x = 0
    while x < 100:
        w = rnd.randrange(6, 12)
        c.rect(x, rnd.randrange(45, 57), w, 60, "#4b2c86")
        x += w
    x = 0
    while x < 100:
        w = rnd.randrange(8, 14)
        top = rnd.randrange(44, 66)
        c.rect(x, top, w, 60, "#14143f")
        c.rect(x, top, w, 1, "#2f2c78")
        for wy in range(top + 3, 92, 4):
            for wx in range(x + 2, x + w - 2, 3):
                if rnd.random() < 0.55:
                    lit = rnd.choice(["#ffc861", "#ffc861", "#52e3f6", "#ff7fb0"])
                    c.rect(wx, wy, 1, 2, lit)
        if w > 10:
            c.rect(x + w // 2, top - 6, 1, 6, "#14143f")
            c.dot(x + w // 2, top - 7, "#ff5c9e")
        x += w + rnd.randrange(0, 2)
    c.save("bold.png")


def soft():
    """Rose dusk, a gold moon and a cherry branch"""
    rnd = random.Random(11)
    c = Canvas(100)
    c.sky(["#4a1a3b", "#7d2f55", "#b9506f", "#e58a86", "#f8c3a0"], 62)
    c.disc(40, 38, 14, "#f6cf9c")
    c.disc(40, 38, 12, "#fde6b8")
    c.disc(36, 34, 2, "#f6d6a2")
    c.disc(44, 42, 3, "#f6d6a2")
    c.ridge(lambda x: 57 + 5 * math.sin(x / 11) + 2 * math.sin(x / 4), "#a3496a", "#c0647c")
    c.ridge(lambda x: 65 + 5 * math.sin(x / 9 + 2), "#7b3055", "#93406a")
    c.ridge(lambda x: 76 + 4 * math.sin(x / 13 + 4), "#5a2142")
    # Branch from the right wall
    y = 15.0
    tips = []
    for x in range(99, 65, -1):
        y += 0.32 + 0.5 * math.sin(x / 4)
        c.rect(x, y, 1, 3 if x > 84 else 2, "#3b1428")
        if x % 5 == 0:
            up = -1 if x % 10 else 1
            for k in range(6):
                c.dot(x - k // 2, y + up * k, "#3b1428")
            tips.append((x - 3, y + up * 6))
        if x % 4 == 0:
            tips.append((x, y))
    for tx, ty in tips:
        for dx, dy in ((-2, 0), (2, 0), (0, -2), (0, 2), (0, 0)):
            c.disc(tx + dx, ty + dy, 1.2, rnd.choice(["#ffb3c6", "#ffd0dc", "#f58ea9"]))
        c.dot(tx, ty, "#fff0c2")
    for _ in range(16):
        c.sprite(rnd.randrange(22, 96), rnd.randrange(28, 68), ["PP", ".P"], {"P": "#ffc4d2"})
    c.save("soft.png")


def cute():
    """Candy hills under a rainbow"""
    c = Canvas(100)
    c.sky(["#6f45c9", "#9a5ddb", "#cf78dc", "#f79ccb", "#ffd0d6"], 64)
    for k, color in enumerate(["#ff7d9c", "#ffb26b", "#ffe680", "#8fe3b0", "#8cc8ff"]):
        c.disc(60, 72, 41 - 3 * k, color, lambda x, y, k=k: math.hypot(x - 60, y - 72) > 38 - 3 * k)
    for x, y in ((24, 22), (80, 12), (92, 34), (36, 8)):
        c.sprite(x, y, STAR, {"Y": "#fff0a0"})
    for x, y in ((20, 48), (78, 50)):
        c.sprite(x, y, CLOUD, {"W": "#fffaf0", "S": "#ffd9ea"})
    c.sprite(48, 40, CLOUD[1:], {"W": "#fff3fa", "S": "#ffd0e6"})
    c.ridge(lambda x: 62 + 5 * math.sin(x / 10 + 1), "#f27bb8", "#ffa6d2")
    for x, y, color in ((30, 50, "#ff6b8f"), (72, 55, "#6fd6c6"), (94, 52, "#ffc94d")):
        c.rect(x, y, 1, 30, "#fff6e6")
        c.disc(x, y - 1, 5, color)
        c.disc(x, y - 1, 3, "#fff6e6")
        c.disc(x, y - 1, 1.5, color)
    c.ridge(lambda x: 74 + 4 * math.sin(x / 8 + 3), "#c755b0", "#e27cc8")
    rnd = random.Random(3)
    for _ in range(26):
        c.dot(rnd.randrange(19, 100), rnd.randrange(82, 92), rnd.choice(["#ffe680", "#a9f0d8", "#ffffff"]))
    c.save("cute.png")


def classic():
    """A bright first level"""
    c = Canvas(100)
    c.sky(["#3f9fe8", "#6bbcf5", "#9ad7fb", "#d3f1ff"], 64)
    c.disc(88, 17, 8, "#ffe27a")
    c.disc(88, 17, 6, "#fff3b8")
    for x, y in ((22, 12), (74, 33), (33, 34)):
        c.sprite(x, y, CLOUD, {"W": "#ffffff", "S": "#cfeaf9"})
    c.ridge(lambda x: 56 + 8 * abs(math.sin(x / 16 + 0.6)), "#8fd69a", "#b4e8ae")
    c.ridge(lambda x: 66 + 7 * math.sin(x / 9 + 1.5), "#53b26c", "#7cd07f")
    rnd = random.Random(8)
    for _ in range(30):
        x, y = rnd.randrange(19, 100), rnd.randrange(76, 92)
        c.rect(x, y, 1, 2, "#3f9458")
    for x in (24, 57, 91):
        c.rect(x, 53, 2, 14, "#8a5a3c")
        c.disc(x + 0.5, 50, 5, "#3f9d5c")
        c.disc(x - 1, 48, 2, "#6cc676")
    c.save("classic.png")


def tile(name, sprites, seed):
    """Sparse, faint page wallpaper that repeats without a seam"""
    rnd = random.Random(seed)
    c = Canvas(96)
    cells = [(i, j) for i in range(4) for j in range(4)]
    rnd.shuffle(cells)
    for k, (i, j) in enumerate(cells[:11]):
        rows, colors, alpha = sprites[k % len(sprites)]
        c.sprite(i * 24 + rnd.randrange(3, 17), j * 24 + rnd.randrange(3, 17), rows, colors, alpha)
    c.save(name)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    bold()
    soft()
    cute()
    classic()
    tile("bold-tile.png", [(["W"], {"W": "#cfd8ff"}, 150), (SPARK, {"W": "#7ef0ff"}, 70), (["W"], {"W": "#ff8fc0"}, 150)], 2)
    tile("soft-tile.png", [(PETAL, {"P": "#ffb3c6"}, 64), (["PP", ".P"], {"P": "#f2c98a"}, 64), (["P"], {"P": "#ffd9e2"}, 90)], 4)
    tile("cute-tile.png", [(HEART, {"R": "#ff8cc4"}, 44), (STAR, {"Y": "#ffe680"}, 38), (["W"], {"W": "#ffffff"}, 110)], 6)
    tile("classic-tile.png", [(SPARK, {"W": "#8fb4ff"}, 46), (["W"], {"W": "#ffcc33"}, 130), (["W"], {"W": "#ffffff"}, 80)], 9)
