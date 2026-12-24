"""Draws the home-screen icon: a squirrel against a view rendered by the game itself.
python3 tools/icon.py   (needs cairocffi, opencv, numpy, pillow)"""
import sys, os, math, random
import cairocffi as C, cv2, numpy as np
from PIL import Image
S = 1024; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons'); random.seed(4)

def layer(): s = C.ImageSurface(C.FORMAT_ARGB32, S, S); return s, C.Context(s)
def arr(s): return np.frombuffer(bytes(s.get_data()), np.uint8).reshape(S, S, 4)
def spline(P, closed=True):  # Catmull-Rom through hand-placed points
    n, o = len(P), []
    for i in range(n if closed else n - 1):
        a, b, c, d = (P[(i + k) % n] if closed else P[min(max(i + k, 0), n - 1)] for k in (-1, 0, 1, 2))
        for j in range(24):
            t = j / 24; o.append(tuple(.5 * (2*b[k] + (c[k]-a[k])*t + (2*a[k]-5*b[k]+4*c[k]-d[k])*t*t + (3*b[k]-a[k]-3*c[k]+d[k])*t**3) for k in (0, 1)))
    return o
def fill(c, L):
    c.move_to(*L[0]); [c.line_to(*p) for p in L[1:]]; c.close_path(); c.fill()
def fur(c, L, size, lean):  # short hairs along an outline, combed one way
    cx = sum(p[0] for p in L) / len(L); cy = sum(p[1] for p in L) / len(L)
    for i, (x, y) in enumerate(L):
        a, b = L[i - 3], L[(i + 3) % len(L)]; tx, ty = b[0] - a[0], b[1] - a[1]; l = math.hypot(tx, ty) or 1; tx /= l; ty /= l; nx, ny = ty, -tx
        if (x + nx * 9 - cx) ** 2 + (y + ny * 9 - cy) ** 2 < (x - cx) ** 2 + (y - cy) ** 2 and lean > 1: pass
        for _ in range(3):
            h = size * random.uniform(.5, 1.1); k = lean * random.uniform(.7, 1.3); u = random.uniform(-3, 3); x0, y0 = x + tx * u - nx * 5, y + ty * u - ny * 5
            c.move_to(x0 - tx * 3, y0 - ty * 3); c.line_to(x0 + tx * 3, y0 + ty * 3); c.line_to(x0 + nx * h + tx * h * k, y0 + ny * h + ty * h * k); c.close_path(); c.fill()

# ---- outlines run clockwise; the animal sits on a branch, facing left
TAIL = [(600,742),(560,690),(590,610),(612,520),(598,430),(590,330),(628,236),(710,196),(792,222),(832,292),(812,352),(764,360),(742,398),(764,470),(778,560),(752,660),(690,730)]
BODY = [(330,352),(372,316),(424,306),(468,330),(500,384),(548,436),(596,520),(618,620),(610,706),(560,752),(470,756),(404,752),(420,716),(436,680),(410,610),(398,540),(396,478),(372,446),(330,430),(294,408),(290,384)]
EAR1 = [(404,322),(396,268),(412,206),(434,252),(452,326)]; EAR2 = [(438,326),(444,268),(474,216),(484,270),(474,344)]
ARM = [(420,500),(462,520),(450,566),(392,570),(338,546),(318,522),(330,508),(366,522)]
FOOT = [(560,716),(570,752),(470,768),(384,768),(372,750),(420,736),(480,716)]
NUT = [(286,500),(312,484),(334,498),(332,528),(306,544),(284,528)]
def squirrel(c):
    for L, h, k in ((TAIL, 30, .9), (BODY, 10, 1.0)): P = spline(L); fill(c, P); fur(c, P, h, k)
    for L, h in ((EAR1, 9), (EAR2, 9), (ARM, 5), (FOOT, 4)): P = spline(L); fill(c, P); fur(c, P, h, .8)
    for (x, y) in ((412, 214), (472, 224)):  # ear tufts of the red squirrel
        for _ in range(26): c.set_line_width(3.2); c.move_to(x + random.uniform(-7, 7), y + 14); c.line_to(x + random.uniform(-15, 13), y - random.uniform(12, 42)); c.stroke()
def branch(c):
    top = spline([(-40,812),(140,786),(330,768),(520,760),(720,744),(900,700),(1070,660)], False); low = spline([(-40,930),(160,892),(360,856),(560,836),(760,806),(920,754),(1070,706)], False)
    fill(c, top + low[::-1])
    for A, w in (([(150,800),(110,740),(60,700),(-20,680)], 26), ([(880,740),(940,800),(1000,830),(1060,840)], 22)):
        P = spline(A, False)
        for i in range(len(P) - 1): c.set_line_cap(C.LINE_CAP_ROUND); c.set_line_width(w * (1 - .6 * i / len(P))); c.move_to(*P[i]); c.line_to(*P[i + 1]); c.stroke()

bg = cv2.resize(cv2.imread(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'icon-background.jpg')), (S, S), interpolation=cv2.INTER_AREA)
bg = cv2.GaussianBlur(bg, (0, 0), 7).astype(np.float32) / 255
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32); d = np.hypot(xx - 520, yy - 430)
bg *= (.34 + .8 * np.exp(-(d / 470) ** 2))[..., None]; bg = np.clip(bg * np.array([.72, 1.0, .98], np.float32), 0, 1)
bg = 1 - (1 - bg) * (1 - np.exp(-(d / 300) ** 2)[..., None] * np.array([.42, .82, .93], np.float32) * .92)      # the sun, low behind the animal
s, c = layer(); c.set_source_rgb(1, 1, 1); c.translate(-32, 6); squirrel(c); m1 = arr(s)[..., 3].astype(np.float32) / 255
s, c = layer(); c.set_source_rgb(1, 1, 1); branch(c); m2 = arr(s)[..., 3].astype(np.float32) / 255
m = np.maximum(m1, m2)
def soft(a, r): return cv2.GaussianBlur(a, (0, 0), r)
rim = np.clip((1 - soft(m, 13)) * 1.9, 0, 1) * m1 * np.clip((790 - yy) / 90, 0, 1); rim2 = np.clip((1 - soft(m2, 9)) * 1.5, 0, 1) * m2
body = np.array([.030, .055, .115], np.float32) + rim[..., None] ** 1.5 * np.array([.10, .40, .90], np.float32)          # dark russet, fur lit through at the edge
wood = np.array([.030, .048, .052], np.float32) + rim2[..., None] ** 1.6 * np.array([.12, .40, .42], np.float32) * np.exp(-(d / 420) ** 2)[..., None]
im = bg * (1 - m2[..., None]) + wood * m2[..., None]; im = im * (1 - m1[..., None]) + body * m1[..., None]
s, c = layer(); c.set_source_rgb(1, 1, 1); c.arc(336, 382, 11, 0, 7); c.fill(); e = arr(s)[..., 3:4] / 255.; im = im * (1 - e) + e * np.array([.01, .01, .015])
s, c = layer(); c.set_source_rgb(1, 1, 1); c.arc(333, 377, 4.2, 0, 7); c.fill(); e = arr(s)[..., 3:4] / 255.; im = im * (1 - e) + e * np.array([.8, .95, 1.])
im = np.clip(im + soft(np.clip(im - .7, 0, 1).astype(np.float32), 40) * .8, 0, 1)
full = Image.fromarray((im[..., ::-1] * 255).astype(np.uint8)); os.makedirs(OUT, exist_ok=True)
for n, z in (('icon-512', 512), ('icon-192', 192), ('apple-touch-icon', 180), ('favicon-48', 48)): full.resize((z, z), Image.LANCZOS).save(f'{OUT}/{n}.png')
