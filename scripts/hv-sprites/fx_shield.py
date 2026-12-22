#!/usr/bin/env python3
"""방패 연출 스프라이트 시트 — 콤보 지키기 / 연속 학습 불꽃 지키기.

  uv run --with pillow python fx_shield.py <assets/hv 경로>

기존 그림(불꽃 flame@2x)과 같은 평면 화풍(굵은 갈색 외곽선 + 단색 면)으로 방패·번개·물방울을 직접 그린다.
24fps, 6열 격자. 마지막 칸이 쉬는 장면(멈춤)이다.
"""
import math
import sys
from PIL import Image, ImageDraw

S = 360          # 칸 크기(px)
SS = 3           # 도형 슈퍼샘플
COLS = 6
N = 30
BROWN = (91, 56, 36, 255)


def lerp(a, b, t):
    return a + (b - a) * t


def clamp(t):
    return max(0.0, min(1.0, t))


def ease_out_back(t, k=1.70158):
    t -= 1
    return 1 + (k + 1) * t * t * t + k * t * t


def ease_out(t):
    return 1 - (1 - t) ** 3


def bez(p0, p1, p2, n=24):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
             (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]) for t in [i / n for i in range(n + 1)]]


def shield_pts(w, h):
    """방패 윤곽(0..w, 0..h)"""
    top = bez((0.04 * w, 0.16 * h), (0.5 * w, -0.02 * h), (0.96 * w, 0.16 * h))
    right = bez((0.96 * w, 0.16 * h), (1.0 * w, 0.72 * h), (0.5 * w, 1.0 * h))
    left = bez((0.5 * w, 1.0 * h), (0.0 * w, 0.72 * h), (0.04 * w, 0.16 * h))
    return top + right[1:] + left[1:]


def inset(pts, cx, cy, f):
    return [(cx + (x - cx) * f, cy + (y - cy) * f) for x, y in pts]


def draw_shield(w, emblem=None):
    """평면 방패 한 장(RGBA). 은색 테두리 + 금색 판(오른쪽 반은 진하게)."""
    h = int(w * 1.12)
    W, H = w * SS, h * SS
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    o = shield_pts(W, H)
    cx, cy = W * 0.5, H * 0.5
    d.polygon(o, fill=BROWN)
    d.polygon(inset(o, cx, cy, 0.9), fill=(222, 217, 209, 255))
    # 은색 테두리 오른쪽 그늘
    rim = inset(o, cx, cy, 0.9)
    d.polygon([p for p in rim if p[0] >= cx] + [(cx, cy)], fill=(196, 188, 178, 255))
    inner = inset(o, cx, cy * 1.02, 0.72)
    d.polygon(inset(o, cx, cy * 1.02, 0.77), fill=BROWN)
    d.polygon(inner, fill=(245, 200, 110, 255))
    d.polygon([p for p in inner if p[0] >= cx - 1] + [(cx, inner[0][1] - 40), (cx, max(p[1] for p in inner))], fill=(232, 172, 82, 255))
    # 왼쪽 위 반짝임
    d.line([(W * 0.3, H * 0.3), (W * 0.3, H * 0.55)], fill=(255, 236, 190, 255), width=int(W * 0.05))
    im = im.resize((w, h), Image.LANCZOS)
    if emblem is not None:
        e = emblem.copy()
        e.thumbnail((int(w * 0.42), int(h * 0.42)), Image.LANCZOS)
        im.alpha_composite(e, (int(w * 0.5 - e.width / 2), int(h * 0.5 - e.height / 2)))
    return im


def poly_img(pts, fill, size, outline=BROWN, ow=7):
    W = size * SS
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    P = [(x * SS, y * SS) for x, y in pts]
    d.polygon(P, fill=outline)
    cx = sum(p[0] for p in P) / len(P)
    cy = sum(p[1] for p in P) / len(P)
    sh = [(cx + (x - cx) * 0.78, cy + (y - cy) * 0.78) for x, y in P]
    d.polygon(sh, fill=fill)
    return im.resize((size, size), Image.LANCZOS)


BOLT = [(30, 0), (62, 0), (46, 34), (66, 34), (18, 92), (30, 48), (10, 48)]


def star(d, x, y, r, a):
    """네 꼭지 반짝이"""
    pts = []
    for i in range(8):
        ang = i * math.pi / 4 - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.32
        pts.append((x + rr * math.cos(ang), y + rr * math.sin(ang)))
    d.polygon(pts, fill=(255, 226, 120, int(255 * a)))


def paste(frame, im, cx, cy, scale=1.0, rot=0.0, sx=1.0, sy=1.0, alpha=1.0):
    if scale <= 0.01 or alpha <= 0.01:
        return
    w = max(1, int(im.width * scale * sx))
    h = max(1, int(im.height * scale * sy))
    t = im.resize((w, h), Image.LANCZOS)
    if rot:
        t = t.rotate(rot, resample=Image.BICUBIC, expand=True)
    if alpha < 1:
        a = t.getchannel('A').point(lambda v: int(v * alpha))
        t.putalpha(a)
    frame.alpha_composite(t, (int(cx - t.width / 2), int(cy - t.height / 2)))


def ring(frame, cx, cy, r, width, color, alpha):
    if alpha <= 0.01:
        return
    W = S * SS
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([(cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS], outline=color + (int(255 * alpha),), width=int(width * SS))
    frame.alpha_composite(im.resize((S, S), Image.LANCZOS))


def sparkles(frame, f, f0, cx, cy, n=5, spread=130, seed=0):
    W = S * SS
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i in range(n):
        t = (f - f0 - i * 1.5) / 9
        if t <= 0 or t >= 1:
            continue
        ang = (i * 2.4 + seed) % (2 * math.pi)
        dist = spread * (0.65 + 0.35 * ((i * 37) % 10) / 10)
        x = cx + math.cos(ang) * dist * (0.7 + 0.3 * t)
        y = cy + math.sin(ang) * dist * (0.7 + 0.3 * t)
        r = 22 * math.sin(math.pi * t)
        star(d, x * SS, y * SS, r * SS, 1.0)
    frame.alpha_composite(im.resize((S, S), Image.LANCZOS))


def combo_frames():
    sh = draw_shield(196)
    bolt = poly_img(BOLT, (107, 184, 238, 255), 96)
    shard = poly_img([(0, 0), (26, 8), (8, 30)], (107, 184, 238, 255), 32)
    cx, cy = 180, 196
    hit = 10
    frames = []
    for f in range(N):
        fr = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        # 방패 등장(통) → 맞고 흔들림
        if f < 8:
            sc = ease_out_back(clamp(f / 7)) if f < 7 else 1.0
        else:
            sc = 1.0
        rot, sx, sy = 0.0, 1.0, 1.0
        if f >= hit:
            k = f - hit
            rot = 9 * math.exp(-k / 3.2) * math.cos(k * 1.3)
            sq = 0.1 * math.exp(-k / 2.2) * math.cos(k * 1.6)
            sx, sy = 1 + sq, 1 - sq
        if f == N - 1:
            rot, sx, sy, sc = 0.0, 1.0, 1.0, 1.0
        # 번개가 오른쪽 위에서 날아와 방패에 부딪힌다
        if 4 <= f < hit:
            t = ease_out((f - 4) / (hit - 4))
            paste(fr, bolt, lerp(345, 248, t), lerp(10, 118, t), 1.0, rot=-12)
        if f >= hit and f < N - 1:
            k = f - hit
            ring(fr, cx, cy, 96 + k * 9, max(2, 7 - k * 0.5), (255, 214, 102), clamp(1 - k / 10))
        paste(fr, sh, cx, cy, sc, rot, sx, sy)
        # 번개가 부서져 조각이 튄다
        if f >= hit and f < N - 1:
            k = f - hit
            for i in range(6):
                ang = -math.pi * 0.05 - i * 0.42
                v = 15 + i * 2
                x = 248 + math.cos(ang) * v * k + 0
                y = 118 + math.sin(ang) * v * k + 1.6 * k * k
                paste(fr, shard, x, y, 0.9 - i * 0.06, rot=i * 47 + k * 25, alpha=clamp(1 - k / 12))
        if f < N - 1:
            sparkles(fr, f, hit + 3, cx, cy, n=6, spread=125, seed=0.6)
        frames.append(fr)
    return frames


DROP = [(20, 0), (34, 26), (34, 36), (27, 44), (13, 44), (6, 36), (6, 26)]


def streak_frames(flame):
    sh = draw_shield(150)
    drop = poly_img(DROP, (126, 195, 240, 255), 44)
    fcx, fcy = 166, 168
    scx, scy = 236, 250
    hit = 11
    frames = []
    for f in range(N):
        fr = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        # 불꽃: 물방울이 다가올 때 움츠렸다가, 막히면 다시 커진다
        if f < hit:
            fs = 1 - 0.1 * clamp((f - 3) / 7)
        else:
            k = f - hit
            fs = 0.9 + 0.1 * clamp(k / 4) + 0.08 * math.exp(-k / 4) * math.sin(k * 0.9)
        if f == N - 1:
            fs = 1.0
        if f >= hit + 2 and f < N - 1:
            k = f - hit - 2
            ring(fr, fcx, fcy, 110 + k * 8, max(2, 7 - k * 0.5), (255, 170, 90), clamp(1 - k / 10))
        paste(fr, flame, fcx, fcy + (1 - fs) * 60, fs * 0.82)
        # 물방울이 오른쪽 위에서 쏟아진다 → 방패에 맞아 튄다
        for i in range(5):
            t0 = 1 + i * 1.6
            t = (f - t0) / 7
            if t <= 0:
                continue
            x0, y0 = 360 + i * 14, -20 - i * 22
            x1, y1 = 262 - i * 4, 192 + i * 14
            if t < 1 and f < hit + i:
                paste(fr, drop, lerp(x0, x1, t), lerp(y0, y1, t), 0.8, rot=-35)
            elif f < N - 1:
                k = f - max(t0 + 7, hit + i)
                if 0 <= k < 8:
                    for j in range(3):
                        ang = -math.pi * (0.15 + 0.28 * j)
                        paste(fr, drop, x1 + 10 + math.cos(ang) * 9 * k, y1 + math.sin(ang) * 9 * k + 1.5 * k * k, 0.34, rot=j * 60, alpha=clamp(1 - k / 8))
        # 방패: 왼쪽 아래에서 뛰어 올라 불꽃 앞을 막는다
        if f >= 5:
            t = clamp((f - 5) / 6)
            sc = ease_out_back(t)
            rot = 0.0
            if f >= hit:
                k = f - hit
                rot = 7 * math.exp(-k / 3) * math.cos(k * 1.4)
            if f == N - 1:
                sc, rot = 1.0, 0.0
            paste(fr, sh, lerp(150, scx, ease_out(t)), lerp(330, scy, ease_out(t)), sc, rot)
        if f < N - 1:
            sparkles(fr, f, hit + 4, fcx, fcy - 10, n=5, spread=120, seed=1.3)
        frames.append(fr)
    return frames


def sheet(frames, out):
    rows = math.ceil(len(frames) / COLS)
    im = Image.new('RGBA', (COLS * S, rows * S), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        im.alpha_composite(fr, ((i % COLS) * S, (i // COLS) * S))
    im.save(out, 'WEBP', quality=88, method=6)
    prev = Image.new('RGBA', im.size, (251, 246, 238, 255))
    prev.alpha_composite(im)
    prev.convert('RGB').save(out.replace('.webp', '_preview.png'))
    print(out, im.size, len(frames))


if __name__ == '__main__':
    base = sys.argv[1].rstrip('/')
    flame = Image.open(f'{base}/streak/flame@2x.webp').convert('RGBA')
    sheet(combo_frames(), f'{base}/learn/fx_shield_combo.webp')
    sheet(streak_frames(flame), f'{base}/streak/fx_shield_streak.webp')
