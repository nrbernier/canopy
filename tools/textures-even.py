"""Leaf scans that are lit unevenly look like little balls from afar. Measures how much darker the rim of each scan is than
its middle, and evens out the ones above 6%. Run once on the files in tex/: python3 tools/textures-even.py [--write]"""
import json, os, sys, cv2, numpy as np
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tex')); R = json.load(open('leaves.json'))
for k, rects in R.items():
    f = f'leaf_{k}_c.jpg'; c = cv2.imread(f).astype(np.float32); m = (cv2.imread(f'leaf_{k}_d.jpg')[:, :, 0] > 200).astype(np.float32); H, W = m.shape; lum = c @ np.float32([.1, .65, .25])
    def rim():
        v = []
        for x, y, w, h, _ in rects:
            a = slice(int(y * H), int((y + h) * H)), slice(int(x * W), int((x + w) * W)); mm = m[a].astype(np.uint8); d = cv2.distanceTransform(mm, cv2.DIST_L2, 5)
            if d.max() > 8: L = lum[a]; v.append(L[(d > 3) & (d < d.max() * .22)].mean() / L[d > d.max() * .6].mean())
        return float(np.mean(v)) if v else 1.
    r0 = rim()
    if r0 < .94 and k not in ('fir', 'grass', 'fern') and '--write' in sys.argv:
        gain = np.ones_like(m)
        for x, y, w, h, _ in rects:
            a = slice(int(y * H), min(H, int((y + h) * H) + 1)), slice(int(x * W), min(W, int((x + w) * W) + 1)); mm, L = m[a], lum[a]; s = w * W * .11
            b = cv2.GaussianBlur(L * mm, (0, 0), s) / (cv2.GaussianBlur(mm, (0, 0), s) + 1e-4); mean = (L * mm).sum() / mm.sum(); gain[a] = np.clip(mean / np.maximum(b, 20), .72, 1.75) ** .9
        gain = cv2.GaussianBlur(gain, (0, 0), 3); c = np.clip(c * gain[..., None], 0, 255); lum = c @ np.float32([.1, .65, .25]); cv2.imwrite(f, c.astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
    print(f'{k:9s} rim/middle {r0:.2f} -> {rim():.2f}')
