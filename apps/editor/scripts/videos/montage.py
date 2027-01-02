#!/usr/bin/env python3
"""Monte les prises de film.mjs en vidéos pour la page d'accueil.

    python3 apps/editor/scripts/videos/montage.py <dossier des prises> <dossier de sortie> [sujet...]
    python3 apps/editor/scripts/videos/montage.py <dossier des prises> --etapes [sujet...]

La seconde forme ne refait que les étapes écrites de la page « Pas à pas ».

Il faut ffmpeg, Pillow, NumPy et la police Inter. La vidéo « visite » reprend des
étapes des autres sujets, avec un titre pour chacun. La musique vient de son.py.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from son import soundtrack

W, H, FPS = 1280, 800, 30
MOVE = 0.55  # durée d'un mouvement de caméra, en secondes
CARD = 1.3  # durée d'un titre de la visite
FADE = 5  # images de fondu entre deux étapes
FONT = "/usr/share/fonts/opentype/inter/Inter-%s.otf"
PINK = "#ff4d8d"
STEPS = Path(__file__).resolve().parents[2] / "src/model/videoSteps.json"

# La visite : un titre, puis des étapes (numéros) prises dans un sujet.
TOUR = [
    ("1. Choisissez un modèle", "creer", [1, 2, 4]),
    ("2. Changez ce que vous voulez", "modifier", [1, 2, 3, 4, 5, 6, 12, 13]),
    ("3. Ajoutez ce qui manque", "ajouter", [1, 6, 7, 8]),
    ("4. Demandez à Claude ou ChatGPT", "ia", [5, 9, 11]),
    ("5. Essayez, comme sur un téléphone", "tester", [1, 2, 6]),
    ("6. Récupérez le vrai code", "code", [1, 7, 9]),
]

# L'image fixe avant la lecture : la dernière, sauf si une autre montre mieux le sujet.
POSTER = {"ajouter": 8, "ligne": 5, "code": 1, "photos": 12, "idees": 34, "connexion": 3}


def font(weight, size):
    return ImageFont.truetype(FONT % weight, size)


def caption(text):
    """La légende, sur une pastille sombre en bas de l'image."""
    size = 30
    while font("SemiBold", size).getlength(text) > W - 160:
        size -= 1
    f = font("SemiBold", size)
    width, height = int(f.getlength(text)) + 60, 64
    big = Image.new("RGBA", (width * 2, height * 2))
    ImageDraw.Draw(big).rounded_rectangle((0, 0, width * 2 - 1, height * 2 - 1), 40, fill=(27, 26, 43, 240), outline=(255, 255, 255, 70), width=3)
    pill = big.resize((width, height), Image.LANCZOS)
    ImageDraw.Draw(pill).text((width / 2, height / 2), text, font=f, fill="white", anchor="mm")
    return pill, (W - width) // 2


def title(text):
    card = Image.new("RGB", (W, H), "#2a1f6b")
    d = ImageDraw.Draw(card)
    d.text((W / 2, H / 2 - 50), "WordMobile", font=font("SemiBold", 28), fill="#b9a8ff", anchor="mm")
    d.text((W / 2, H / 2 + 10), text, font=font("Bold", 54), fill="white", anchor="mm")
    return card


def camera(step):
    """Le cadre à montrer : centre et zoom, sans sortir de la page."""
    zoom = step["zoom"]
    x, y = step["look"] or (W / 2, H / 2)
    half_w, half_h = W / zoom / 2, H / zoom / 2
    # La légende couvre le bas : on garde l'endroit touché au-dessus.
    y += 40 / zoom if zoom > 1 else 0
    return min(max(x, half_w), W - half_w), min(max(y, half_h), H - half_h), zoom


def ease(t):
    return t * t * (3 - 2 * t)


def view(image, cam):
    x, y, zoom = cam
    k = image.width / W
    hw, hh = W / zoom / 2, H / zoom / 2
    box = ((x - hw) * k, (y - hh) * k, (x + hw) * k, (y + hh) * k)
    return image.resize((W, H), Image.BILINEAR, box=box, reducing_gap=1.5)


def dot(frame, at, t):
    """Un rond rose qui s'ouvre là où il faut toucher."""
    x, y = at
    box = (int(x) - 60, int(y) - 60, int(x) + 60, int(y) + 60)
    patch = frame.crop(box)
    over = patch.resize((240, 240))
    d = ImageDraw.Draw(over)
    q = (t % 1.0)
    r = 34 + 80 * q
    d.ellipse((120 - r, 120 - r, 120 + r, 120 + r), outline=PINK, width=7)
    d.ellipse((90, 90, 150, 150), fill=PINK)
    frame.paste(Image.blend(patch, over.resize((120, 120), Image.LANCZOS), 0.85 * (1 - 0.5 * q)), box[:2])


def length(step, start, end):
    """Les images du mouvement de caméra, puis celles de toute l'étape."""
    moves = 0 if step.get("cut") and start == end else FADE + int(MOVE * FPS)
    return moves, max(int(step["seconds"] * FPS), moves)


def moments(steps):
    """Les étapes écrites de la page « Pas à pas » : [seconde, légende], et la durée."""
    frames, cam, found = 0, (W / 2, H / 2, 1), []
    for step in steps:
        if isinstance(step, str):
            # Un titre de la visite (Film.card).
            found.append([round(frames / FPS, 1), step])
            frames, cam = frames + int(CARD * FPS) + (8 if frames else 0), (W / 2, H / 2, 1)
            continue
        if not found or found[-1][1] != step["caption"]:
            found.append([round(frames / FPS, 1), step["caption"]])
        end = camera(step)
        frames += length(step, cam, end)[1]
        cam = end
    return {"seconds": round(frames / FPS), "steps": found}


def write_moments(takes, only):
    """Met à jour src/model/videoSteps.json ; les vidéos d'un autre montage y restent."""
    everything = json.loads(STEPS.read_text()) if STEPS.exists() else {}
    for take in sorted(takes.glob("*/etapes.json")):
        name = take.parent.name
        if not only or name in only:
            everything[name] = moments(json.loads(take.read_text()))
    if not only or "visite" in only:
        tour = []
        for text, take, numbers in TOUR:
            steps = json.loads((takes / take / "etapes.json").read_text())
            tour += [text.split(". ", 1)[1]] + [steps[n] for n in numbers]
        found = moments(tour)
        titles = [text.split(". ", 1)[1] for text, _, _ in TOUR]
        found["steps"] = [s for s in found["steps"] if s[1] in titles]
        found["seconds"] += 2  # Le titre de fin.
        everything["visite"] = found
    lines = [f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in sorted(everything.items())]
    STEPS.write_text("{\n" + ",\n".join(lines) + "\n}\n")


class Film:
    def __init__(self, path):
        self.path, self.taps = path, []
        self.frames, self.last, self.cam = 0, None, (W / 2, H / 2, 1)
        self.out = subprocess.Popen(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
             "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)],
            stdin=subprocess.PIPE)

    def put(self, frame, count=1):
        data = frame.tobytes()
        for _ in range(count):
            self.out.stdin.write(data)
        self.frames += count
        self.last = frame

    def card(self, text, seconds=CARD):
        card = title(text)
        if self.last:
            before = self.last
            for i in range(8):
                self.put(Image.blend(before, card, (i + 1) / 8))
        self.put(card, int(seconds * FPS))
        self.cam = (W / 2, H / 2, 1)

    def step(self, folder, step):
        image = Image.open(folder / step["file"]).convert("RGB")
        pill, left = caption(step["caption"])
        start, end, before = self.cam, camera(step), self.last
        # En bas, sauf si c'est là qu'il faut regarder.
        low = step["look"] and (step["look"][1] - end[1]) * end[2] > H * 0.22
        where = (left, 26 if low else H - pill.height - 26)
        moves, total = length(step, start, end)
        still = None
        for i in range(total):
            if i < moves and start != end:
                # L'image change d'abord, la caméra bouge ensuite.
                t = ease(max(0, i + 1 - FADE) / (moves - FADE))
                frame = view(image, tuple(a + (b - a) * t for a, b in zip(start, end)))
            else:
                still = still or view(image, end)
                frame = still.copy()
            if step.get("tap") and i >= moves:
                x, y, zoom = end
                dot(frame, ((step["tap"][0] - x) * zoom + W / 2, (step["tap"][1] - y) * zoom + H / 2), (i - moves) / FPS)
            frame.paste(pill, where, pill)
            if before is not None and i < FADE and not step.get("cut"):
                frame = Image.blend(before, frame, (i + 1) / (FADE + 1))
            self.put(frame)
        if step.get("tap"):
            self.taps.append(self.frames / FPS)
        self.cam = end

    def close(self):
        self.out.stdin.close()
        self.out.wait()
        self.sound()
        return self.frames / FPS

    def sound(self):
        """Pose la musique et les clics sous les images, sans les recoder."""
        with tempfile.TemporaryDirectory() as folder:
            music, both = Path(folder) / "son.wav", Path(folder) / "film.mp4"
            soundtrack(music, self.frames / FPS, self.taps)
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", str(self.path), "-i", str(music), "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
                 "-movflags", "+faststart", str(both)], check=True)
            self.path.write_bytes(both.read_bytes())


def main():
    takes, out, only = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:]
    if sys.argv[2] == "--etapes":
        return write_moments(takes, only)
    out.mkdir(parents=True, exist_ok=True)
    for name in ["creer", "modifier", "ajouter", "ia", "tester", "code", "idees", "photos", "photos-ia", "a-jour", "parcours", "verifier", "ligne", "espace", "equipe", "connexion", "visite"]:
        if only and name not in only:
            continue
        film = Film(out / f"{name}.mp4")
        if name == "visite":
            for text, take, numbers in TOUR:
                film.card(text)
                steps = json.loads((takes / take / "etapes.json").read_text())
                for n in numbers:
                    film.step(takes / take, steps[n])
            film.card("À vous de jouer", 1.8)
            poster = takes / "creer" / "04.png"
        else:
            steps = json.loads((takes / name / "etapes.json").read_text())
            for step in steps:
                film.step(takes / name, step)
            poster = takes / name / steps[POSTER.get(name, -1)]["file"]
        seconds = film.close()
        Image.open(poster).convert("RGB").resize((W, H), Image.LANCZOS).save(out / f"{name}.jpg", quality=82)
        print(f"{name} : {seconds:.0f} s, {(out / f'{name}.mp4').stat().st_size // 1024} Kio")


main()
