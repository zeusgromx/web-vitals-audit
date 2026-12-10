"""Senaryo dosyasından terminal GIF'i üretir. Komutlar gerçekten çalıştırılır; çıktı olduğu gibi çizilir.

    uv run --with pillow python demo/terminal-gif.py demo/senaryo.json assets/demo.gif

Senaryo: {"baslik": "...", "adimlar": [
    {"tur": "kart", "baslik": "...", "satirlar": ["...", ...], "sure": 2.5},
    {"tur": "komut", "goster": "ekranda yazılan komut", "calistir": ["node", "..."], "bekle": 3}
]}
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1000, 560, 10
BG, PANEL, BAR = (13, 17, 23), (22, 27, 34), (33, 38, 45)
RENK = {"0": (201, 209, 217), "31": (255, 123, 114), "32": (86, 211, 100), "33": (227, 179, 65),
        "36": (121, 192, 255), "35": (210, 168, 255), "34": (121, 192, 255)}
SOLUK = (125, 133, 144)


def font(adlar, boy):
    for ad in adlar:
        for kok in ("C:/Windows/Fonts", "/usr/share/fonts/truetype/dejavu", "/Library/Fonts"):
            if Path(kok, ad).exists():
                return ImageFont.truetype(str(Path(kok, ad)), boy)
    return ImageFont.load_default()


MONO = font(["consola.ttf", "DejaVuSansMono.ttf"], 15)
MONOB = font(["consolab.ttf", "DejaVuSansMono-Bold.ttf"], 15)
BUYUK = font(["arialbd.ttf", "DejaVuSans-Bold.ttf"], 34)
ORTA = font(["arial.ttf", "DejaVuSans.ttf"], 20)
SATIR_Y = 21
UST = 52
GORUNUR = (H - UST - 16) // SATIR_Y


def ansi_parcala(satir):
    """'\x1b[1;31m[YÜKSEK]\x1b[0m metin' → [(metin, renk, kalın, soluk), ...]"""
    parcalar, renk, kalin, soluk = [], RENK["0"], False, False
    for parca in re.split(r"(\x1b\[[\d;]*m)", satir):
        m = re.fullmatch(r"\x1b\[([\d;]*)m", parca)
        if m:
            for kod in (m.group(1) or "0").split(";"):
                if kod == "0":
                    renk, kalin, soluk = RENK["0"], False, False
                elif kod == "1":
                    kalin = True
                elif kod == "2":
                    soluk = True
                elif kod in RENK:
                    renk = RENK[kod]
        elif parca:
            parcalar.append((parca, renk, kalin, soluk))
    return parcalar


def pencere(baslik):
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((8, 8, W - 8, H - 8), 10, fill=PANEL)
    d.rounded_rectangle((8, 8, W - 8, 40), 10, fill=BAR)
    d.rectangle((8, 30, W - 8, 40), fill=BAR)
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        d.ellipse((24 + i * 20, 18, 36 + i * 20, 30), fill=c)
    d.text(((W - d.textlength(baslik, font=ORTA)) / 2, 12), baslik, font=font(["arial.ttf", "DejaVuSans.ttf"], 15), fill=SOLUK)
    return im, d


def ciz_satirlar(d, satirlar):
    for i, s in enumerate(satirlar[-GORUNUR:]):
        x = 24
        for metin, renk, kalin, soluk in ansi_parcala(s):
            r = tuple(int(c * 0.62) for c in renk) if soluk else renk
            f = MONOB if kalin else MONO
            d.text((x, UST + i * SATIR_Y), metin, font=f, fill=r)
            x += d.textlength(metin, font=f)


def kart(adim, baslik):
    im, d = pencere(baslik)
    y = H / 2 - 40 - 18 * len(adim.get("satirlar", []))
    d.text(((W - d.textlength(adim["baslik"], font=BUYUK)) / 2, y), adim["baslik"], font=BUYUK, fill=RENK["0"])
    for i, s in enumerate(adim.get("satirlar", [])):
        d.text(((W - d.textlength(s, font=ORTA)) / 2, y + 64 + i * 34), s, font=ORTA, fill=SOLUK)
    return [im] * int(adim.get("sure", 2.5) * FPS)


def komut(adim, baslik, gecmis, kok):
    env = {**os.environ, "FORCE_COLOR": "1"}
    cikti = subprocess.run(adim["calistir"], cwd=kok / adim.get("cwd", "."), capture_output=True, env=env).stdout
    satirlar = cikti.decode("utf-8").rstrip("\n").split("\n")
    kareler = []
    istem = "\x1b[32m$\x1b[0m "
    for i in range(0, len(adim["goster"]) + 1, 3):
        im, d = pencere(baslik)
        ciz_satirlar(d, gecmis + [istem + adim["goster"][:i] + "▌"])
        kareler.append(im)
    kareler += [kareler[-1]] * 4
    gecmis = gecmis + [istem + adim["goster"]]
    for s in satirlar:
        gecmis = gecmis + [s]
        im, d = pencere(baslik)
        ciz_satirlar(d, gecmis)
        kareler.append(im)
    kareler += [kareler[-1]] * int(adim.get("bekle", 3) * FPS)
    return kareler, gecmis + [""]


def main():
    senaryo_yolu, cikti = Path(sys.argv[1]), Path(sys.argv[2])
    kok = senaryo_yolu.resolve().parent.parent
    senaryo = json.loads(senaryo_yolu.read_text(encoding="utf-8"))
    kareler, gecmis = [], []
    for adim in senaryo["adimlar"]:
        if adim["tur"] == "kart":
            kareler += kart(adim, senaryo["baslik"])
            gecmis = []
        else:
            if adim.get("temizle"):
                gecmis = []
            k, gecmis = komut(adim, senaryo["baslik"], gecmis, kok)
            kareler += k
    with tempfile.TemporaryDirectory() as t:
        for i, im in enumerate(kareler):
            im.save(Path(t, f"{i:04d}.png"))
        cikti.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", str(FPS), "-i", str(Path(t, "%04d.png")), "-vf",
                        "split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
                        str(cikti)], check=True)
    print(f"{len(kareler)} kare, {len(kareler) / FPS:.0f} sn, {cikti.stat().st_size / 1e6:.2f} MB → {cikti}")


if __name__ == "__main__":
    main()
