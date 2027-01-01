"""La musique des vidéos : écrite ici, note par note, donc libre de droits.

Quatre accords doux qui tournent, une petite mélodie, et un clic à chaque geste.
`soundtrack` rend un fichier WAV de la durée demandée.

    python3 son.py son.json son.wav   # {"seconds", "taps", "effects": [[nom, instant]]}
"""
import json
import sys
import wave

import numpy as np

RATE = 44100
BEAT = 60 / 92
BAR = 4 * BEAT
# Do majeur 7, la mineur 7, fa majeur 7, sol 6 : numéros MIDI, basse d'abord.
CHORDS = [(36, 60, 64, 67, 71), (33, 57, 60, 64, 67), (29, 57, 60, 65, 69), (31, 59, 62, 64, 67)]
# La mélodie, sur huit mesures : (temps, note, durée en temps).
TUNE = [
    (0, 79, 1.5), (1.5, 76, .5), (2, 74, 2), (4.5, 72, .5), (5, 76, 1), (6, 74, 2),
    (8, 72, 1.5), (9.5, 69, .5), (10, 72, 2), (12.5, 74, .5), (13, 71, 1), (14, 74, 2),
    (16, 79, 1.5), (17.5, 81, .5), (18, 79, 2), (20.5, 76, .5), (21, 72, 1), (22, 76, 2),
    (24, 77, 1), (25, 76, 1), (26, 72, 2), (28, 74, 1.5), (29.5, 71, .5), (30, 67, 2),
]


def pitch(note):
    return 440 * 2 ** ((note - 69) / 12)


def bell(note, seconds, soft=1.0):
    """Un piano électrique : une note ronde qui s'éteint."""
    t = np.arange(int((seconds + 1.2) * RATE)) / RATE
    f = pitch(note)
    ring = np.sin(2 * np.pi * f * t + 1.1 * soft * np.exp(-5 * t) * np.sin(2 * np.pi * f * 2 * t))
    ring += 0.18 * soft * np.exp(-9 * t) * np.sin(2 * np.pi * f * 4 * t)
    return ring * np.exp(-2.1 * t) * np.minimum(1, t / 0.006) * np.minimum(1, (t[-1] - t) / 0.2)


def pad(note, seconds):
    """Une nappe, très en arrière."""
    t = np.arange(int((seconds + 0.6) * RATE)) / RATE
    f = pitch(note)
    tone = sum(np.sin(2 * np.pi * f * k * d * t) / k ** 2 for k in (1, 2, 3) for d in (0.998, 1.002))
    return tone * np.minimum(1, t / 0.5) * np.minimum(1, (t[-1] - t) / 0.6)


def kick():
    t = np.arange(int(0.28 * RATE)) / RATE
    return np.sin(2 * np.pi * (48 * t + 5 * (1 - np.exp(-28 * t)))) * np.exp(-14 * t)


def shaker(rng):
    t = np.arange(int(0.07 * RATE)) / RATE
    return np.diff(rng.normal(size=t.size + 1)) * np.exp(-60 * t)


def click():
    t = np.arange(int(0.09 * RATE)) / RATE
    return (np.sin(2 * np.pi * 1900 * t) * np.exp(-90 * t) + 0.6 * np.sin(2 * np.pi * 950 * t) * np.exp(-55 * t)) * np.minimum(1, t / 0.001)


def breath(rng):
    """Un souffle, pour un changement de plan."""
    t = np.arange(int(0.55 * RATE)) / RATE
    noise = rng.normal(size=t.size)
    soft, sharp = np.convolve(noise, np.ones(40) / 40, "same") * 5, np.convolve(noise, np.ones(9) / 9, "same") * 2
    rise = np.sin(np.pi * t / t[-1]) ** 2
    return (soft * (1 - rise) + sharp * rise) * rise


def key():
    """Une touche de clavier."""
    t = np.arange(int(0.04 * RATE)) / RATE
    return np.sin(2 * np.pi * 1350 * t) * np.exp(-170 * t) * np.minimum(1, t / 0.001)


def chime():
    """Deux notes qui montent : c'est réussi."""
    both = np.zeros(int(2 * RATE))
    add(both, 0, bell(84, 0.5, 0.5), 1)
    add(both, 0.11, bell(91, 0.6, 0.5), 1)
    return both


def add(track, at, sound, gain):
    start = int(at * RATE)
    if start >= track.size:
        return
    end = min(track.size, start + sound.size)
    track[start:end] += gain * sound[: end - start]


def room(track, rng):
    """Une pièce : l'écho court qui lie les notes."""
    t = np.arange(int(1.4 * RATE)) / RATE
    echo = rng.normal(size=t.size) * np.exp(-4.5 * t)
    echo = np.convolve(echo, np.ones(12) / 12, "same")
    size = 2 ** int(np.ceil(np.log2(track.size + echo.size)))
    wet = np.fft.irfft(np.fft.rfft(track, size) * np.fft.rfft(echo, size), size)[: track.size]
    return wet / (np.abs(wet).max() + 1e-9) * np.abs(track).max()


def soundtrack(path, seconds, taps, effects=()):
    size = int(seconds * RATE)
    rng = np.random.default_rng(7)
    notes, low = np.zeros(size), np.zeros(size)
    knock, hiss = kick(), shaker(rng)
    for bar in range(int(seconds / BAR) + 1):
        at, chord = bar * BAR, CHORDS[bar % 4]
        for i, step in enumerate((1, 2, 3, 4, 3, 2, 3, 2)):
            add(notes, at + i * BEAT / 2, bell(chord[step], BEAT / 2, 0.6), 0.15 if i % 2 else 0.2)
        for n in chord[1:]:
            add(notes, at, pad(n, BAR), 0.022)
        for beat, length in ((0, 1.5), (2.5, 1)):
            add(low, at + beat * BEAT, bell(chord[0], length * BEAT, 0.3), 0.32)
        # La batterie arrive après deux mesures, tout bas.
        if bar >= 2:
            for beat in (0, 2):
                add(low, at + beat * BEAT, knock, 0.4)
            for half in range(1, 8, 2):
                add(notes, at + half * BEAT / 2, hiss, 0.02)
        if bar >= 2 and bar % 8 == 2:
            for beat, note, length in TUNE:
                add(notes, at + beat * BEAT, bell(note, length * BEAT), 0.21)
    left, right = notes + 0.28 * room(notes, rng), notes + 0.28 * room(notes, rng)
    t = np.arange(size) / RATE
    fade = np.minimum(1, t / 0.6) * np.minimum(1, (t[-1] - t) / 2.2)
    both = np.stack([left + low, right + low]) * fade
    both *= 0.48 / np.abs(both).max()
    tick = click()
    for at in taps:
        for side in both:
            add(side, at, tick, 0.31)
    kinds = {"souffle": (breath(rng), 0.13), "touche": (key(), 0.1), "carillon": (chime(), 0.13)}
    for name, at in effects:
        for side in both:
            add(side, at, *kinds[name])
    pcm = (np.clip(both.T, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(pcm.tobytes())


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as asked:
        soundtrack(sys.argv[2], **json.load(asked))
