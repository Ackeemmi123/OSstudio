"""Metric-matched fallback @font-face rules for the services design's web fonts.

For each web font: size-adjust makes the fallback's average character as wide as
the web font's, and ascent/descent/line-gap overrides give it the same vertical
metrics, so text takes the same space before and after the web font arrives
(no layout shift on swap). Same method as next/font and capsize.
Usage (needs Python with fontTools and brotli, on a Mac for Arial and Times New Roman):
  python3 scripts/font-fallbacks.py design-systems/services/fonts
Paste the printed rules into design-systems/services/styles.ts when a font is added
or changed, and list "<Family> Fallback" right after "<Family>" in its font stacks.
The services tests check that every web font has one.
"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

# Words as these sites use them: Finnish, Swedish and English, with spaces.
SAMPLE = (
    "Immateriaalioikeuksia koskevia asiantuntijapalveluita ja oikeudellisia arvioita "
    "suojien sisällöstä. Välkommen till vårt café, öppet alla dagar med nybakat bröd. "
    "Carefully built websites for small businesses and associations, in three languages. "
    "ÅÄÖ åäö 2026 – 12,50 €"
)

FALLBACKS = {
    "serif": ("/System/Library/Fonts/Supplemental/Times New Roman.ttf", ['local("Times New Roman")', 'local("Times")', 'local("Liberation Serif")', 'local("Tinos")']),
    "sans": ("/System/Library/Fonts/Supplemental/Arial.ttf", ['local("Arial")', 'local("Helvetica")', 'local("Liberation Sans")', 'local("Arimo")']),
}

# The weight a variable font is measured at: the one the design sets most text in
# (statement's display is 900, editorial's 300, statement's body Archivo 400).
WEIGHTS = {"Big Shoulders Display": 900, "Fraunces": 300, "Archivo": 400}

# Fonts the design only ever sets in capitals (statement's display: h1-h3, marks, prices). Their widths
# are measured on capitals: a condensed display font's capitals compare very differently with Arial's
# than its lower case does (Big Shoulders: 70 % instead of 90 %).
UPPERCASE = {"Big Shoulders Display"}

# Rendered width of the sample in Chrome, stand-in / web font, measured with the values this script
# gave before (scratchpad fallback-widths.mjs). The font files' advance widths leave out kerning, so
# each size-adjust is divided by its own ratio; a ratio above 1 means the stand-in ran wider and
# made a header name wrap that fits in the web font.
# Young Serif is the café's header name as well as its headings: names heavy in capitals ran 2.5 %
# wider in its stand-in and wrapped onto a second line (a shift of the whole page), so it is set by
# that, not by the sample's 1.005 (checked: nothing moves from 360 to 1440 px).
RENDERED_RATIO = {"Young Serif": 1.0255, "Figtree": 0.986, "Fraunces": 1.002, "Instrument Sans": 1.002, "Work Sans": 1.002}

FAMILIES = [
    # family, file, kind
    ("Fraunces", "fraunces-display-normal.woff2", "serif"),
    ("Instrument Sans", "instrument-sans-latin-wght-normal.woff2", "sans"),
    ("Bodoni Moda", "bodoni-moda-latin-wght-normal.woff2", "serif"),
    ("Hanken Grotesk", "hanken-grotesk-latin-wght-normal.woff2", "sans"),
    ("Big Shoulders Display", "big-shoulders-display-latin-wght-normal.woff2", "sans"),
    ("Archivo", "archivo-latin-wdth-normal.woff2", "sans"),
    ("Young Serif", "young-serif-latin-normal.woff2", "serif"),
    ("Figtree", "figtree-latin-wght-normal.woff2", "sans"),
    ("Cormorant Garamond", "cormorant-garamond-latin-wght-normal.woff2", "serif"),
    ("Work Sans", "work-sans-latin-wght-normal.woff2", "sans"),
]


def metrics(path, weight=None, sample=SAMPLE):
    font = TTFont(path)
    if weight and "fvar" in font:
        font = instancer.instantiateVariableFont(font, {"wght": weight})
    upm = font["head"].unitsPerEm
    cmap = font.getBestCmap()
    hmtx = font["hmtx"].metrics
    widths = [hmtx[cmap[ord(ch)]][0] for ch in sample if ord(ch) in cmap]
    missing = [ch for ch in sample if ord(ch) not in cmap]
    os2 = font["OS/2"]
    use_typo = bool(os2.fsSelection & (1 << 7))
    if use_typo:
        ascent, descent, gap = os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap
    else:
        hhea = font["hhea"]
        ascent, descent, gap = hhea.ascent, hhea.descent, hhea.lineGap
    return {"upm": upm, "avg": sum(widths) / len(widths) / upm, "ascent": ascent, "descent": descent, "gap": gap, "missing": missing}


def pct(value):
    return f"{value * 100:.2f}%"


def main(fonts_dir):
    rules = []
    for family, file, kind in FAMILIES:
        sample = SAMPLE.upper() if family in UPPERCASE else SAMPLE
        base = metrics(FALLBACKS[kind][0], sample=sample)
        m = metrics(Path(fonts_dir) / file, WEIGHTS.get(family), sample)
        size_adjust = m["avg"] / base["avg"] / RENDERED_RATIO.get(family, 1)
        upm = m["upm"]
        ascent = m["ascent"] / (upm * size_adjust)
        descent = abs(m["descent"]) / (upm * size_adjust)
        gap = m["gap"] / (upm * size_adjust)
        locals_ = ",".join(FALLBACKS[kind][1])
        rules.append(
            f'@font-face{{font-family:"{family} Fallback";src:{locals_};size-adjust:{pct(size_adjust)};'
            f"ascent-override:{pct(ascent)};descent-override:{pct(descent)};line-gap-override:{pct(gap)}}}"
        )
        if m["missing"]:
            print(f"/* {family}: no glyph for {''.join(sorted(set(m['missing'])))} */", file=sys.stderr)
    print("\n".join(rules))


main(sys.argv[1])
