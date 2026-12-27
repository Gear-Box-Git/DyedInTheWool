"""Measures the WAV files from audio-measure.cjs and draws a spectrogram of each. python3 scripts/audio-check.py [take ...]"""
import sys, glob, os
import numpy as np
from PIL import Image, ImageDraw
D = os.path.join(os.path.dirname(__file__), '..', 'tmp', 'audio')
SR = 48000
def kweight(x):
    f = np.fft.rfftfreq(len(x), 1 / SR)
    hp = (f / 60) ** 2 / (1 + (f / 60) ** 2)
    shelf = 1 + 0.585 * (f / 1500) ** 2 / (1 + (f / 1500) ** 2)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (hp * shelf)[:, None], len(x), axis=0)
def loud(x, win):
    k = kweight(x); n = max(1, int(win * SR)); m = len(k) // n
    return -0.7 + 10 * np.log10((k[:m * n] ** 2).reshape(m, n, -1).mean(1).sum(1) + 1e-12)
def picture(name, x, ev=None):
    W, H, win = 1400, 260, 4096
    m = np.pad(x.mean(1), (win // 2, win)); hop = max(1, len(x) // W)
    S = np.abs(np.array([np.fft.rfft(m[i * hop:i * hop + win] * np.hanning(win)) for i in range(W)])).T
    f = np.fft.rfftfreq(win, 1 / SR); S = S[np.searchsorted(f, np.geomspace(50, 12000, H)).clip(0, len(f) - 1)]
    d = 20 * np.log10(S + 1e-5); v = ((d - d.max() + 75) / 75).clip(0, 1)[::-1]
    im = np.dstack([v * 255, v ** 2 * 220, v ** 4 * 120 + (1 - v) * 80 * (v > 0)]).astype(np.uint8)
    L = np.zeros((90, W, 3), np.uint8)
    l = loud(x, 0.1); 
    for i in range(W):
        h = int(np.clip((l[min(len(l) - 1, i * len(l) // W)] + 60) * 1.5, 0, 89)); L[90 - h:, i] = (90, 170, 230)
    im = Image.fromarray(np.vstack([im, L])); dr = ImageDraw.Draw(im); dr.text((5, 3), name, fill='white')
    for s in range(0, int(len(x) / SR), 5): dr.text((s * SR * W // len(x), H - 12), str(s), fill='white')
    im.save(os.path.join(D, name + '.png'))
print('%-14s %6s %6s %6s %6s %6s %8s %6s %6s %s' % ('take', 'peak', 'LUFS', 'max.4s', 'p10', 'p90', 'dc', 'cent', 'width', 'clicks'))
for p in sorted(glob.glob(D + '/*.wav')):
    n = os.path.basename(p)[:-4]
    if len(sys.argv) > 1 and n not in sys.argv[1:]: continue
    x = np.frombuffer(open(p, 'rb').read()[44:], '<f4').reshape(-1, 2).astype(float)
    assert np.isfinite(x).all(), n
    l = loud(x, 0.4); on = l[l > l.max() - 40]
    I = 10 * np.log10((10 ** (l[l > max(-70, 10*np.log10((10**(on/10)).mean()) - 10)] / 10)).mean())
    m = x.mean(1); P = np.abs(np.fft.rfft(m)) ** 2; f = np.fft.rfftfreq(len(m), 1 / SR)
    # A click is one sample step far bigger than everything in the 5 ms round it.
    j = np.abs(np.diff(x[:, 0], 2)); w = 240; k = len(j) // w; b = j[:k * w].reshape(k, w)
    r = b.max(1) / (np.sort(b, 1)[:, w * 9 // 10] + 2e-4); c = np.flatnonzero((r > 18) & (b.max(1) > 0.02))
    side = (x[:, 0] - x[:, 1]).std() / (x.sum(1).std() + 1e-9)
    print('%-14s %6.3f %6.1f %6.1f %6.1f %6.1f %8.5f %6.0f %6.2f %d %s' % (n, np.abs(x).max(), I, l.max(), np.percentile(on, 10), np.percentile(on, 90), x.mean(), (P * f).sum() / P.sum(), side, len(c), np.round(c[:6] * w / SR, 2)))
    picture(n, x)
