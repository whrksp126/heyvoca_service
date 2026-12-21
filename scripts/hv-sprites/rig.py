#!/usr/bin/env python3
"""마스코트 스프라이트 — 원본 그림 한 장을 뼈대(조절점)로 움직여 프레임을 굽는다.

AI 로 프레임을 따로 그리면 매 장 크기·선·얼굴이 조금씩 달라져 뚝뚝 끊겨 보인다.
여기서는 Spine/Live2D 처럼 '원본 한 장'을 Moving Least Squares(강체) 변형으로 움직이므로
모든 프레임이 같은 그림·같은 크기이고, 마지막 프레임은 원본과 픽셀 단위로 같다.

  python rig.py <job> <out.webp> [preview.png]
  job: cheer | comfort | perfect | good

출력: 가로 cols 칸 격자 시트(webp). 프레임 순서 = 등장 동작들 → 멈춤(원본) → 눈 감은 멈춤(blink 있을 때).
메타(프레임 수·칸 수·크기)는 표준출력 JSON 한 줄.
"""
import json
import math
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import map_coordinates

ASSET = '/Users/whrksp126/other/project/heyvoca/heyvoca_service/.wt/hamdoku-style/heyvoca_front/src/v2/assets/hv/learn/'
FPS = 24


# ── 보간 ───────────────────────────────────────────────────────────────
def ease_io(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def track(keys, t):
    """keys: [(time, value), ...] 시간순. 구간마다 부드럽게(smoothstep) 잇는다."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            k = ease_io((t - t0) / (t1 - t0))
            if isinstance(v0, tuple):
                return tuple(a + (b - a) * k for a, b in zip(v0, v1))
            return v0 + (v1 - v0) * k
    return keys[-1][1]


def rot(p, c, deg):
    a = math.radians(deg)
    x, y = p[0] - c[0], p[1] - c[1]
    return (c[0] + x * math.cos(a) - y * math.sin(a), c[1] + x * math.sin(a) + y * math.cos(a))


# ── MLS 강체 변형(역방향) ───────────────────────────────────────────────
def warp(img, src_pts, dst_pts, glob, out_w, out_h, ox, oy, alpha=1.6, step=3):
    """img: premultiplied float RGBA (H,W,4). src_pts=원본 위치, dst_pts=움직인 위치(원본 좌표계).
    glob: (sx, sy, rot_deg, tx, ty, pivot) — 전체 늘림·기울임·이동(정확한 아핀).
    출력 캔버스의 (ox,oy) 가 원본 (0,0) 에 해당한다."""
    sx, sy, rdeg, tx, ty, pv = glob
    gy, gx = np.mgrid[0:out_h:step, 0:out_w:step].astype(np.float64)
    # 캔버스 → 원본 좌표계
    X = gx - ox
    Y = gy - oy
    # 전체 아핀의 역: 이동 → 회전 → 늘림(피벗 기준)
    X = X - tx - pv[0]
    Y = Y - ty - pv[1]
    a = math.radians(-rdeg)
    Xr = X * math.cos(a) - Y * math.sin(a)
    Yr = X * math.sin(a) + Y * math.cos(a)
    X = Xr / sx + pv[0]
    Y = Yr / sy + pv[1]
    v = X + 1j * Y
    p = np.array([complex(*q) for q in dst_pts])  # 움직인 자리(변형 공간)
    q = np.array([complex(*q) for q in src_pts])  # 원래 자리
    d = np.abs(v[..., None] - p[None, None, :]) ** 2
    w = 1.0 / np.maximum(d, 1e-6) ** alpha
    W = w.sum(-1)
    ps = (w * p).sum(-1) / W
    qs = (w * q).sum(-1) / W
    ph = p[None, None, :] - ps[..., None]
    qh = q[None, None, :] - qs[..., None]
    c = (w * np.conj(ph) * qh).sum(-1)
    c = c / np.maximum(np.abs(c), 1e-9)
    f = (v - ps) * c + qs
    # 성긴 격자 → 전체 해상도
    fx = np.array(Image.fromarray(f.real.astype(np.float32)).resize((out_w, out_h), Image.BILINEAR))
    fy = np.array(Image.fromarray(f.imag.astype(np.float32)).resize((out_w, out_h), Image.BILINEAR))
    out = np.zeros((out_h, out_w, 4), np.float32)
    for ch in range(4):
        out[..., ch] = map_coordinates(img[..., ch], [fy, fx], order=1, mode='constant', cval=0.0)
    return out


def load(name):
    im = Image.open(ASSET + name).convert('RGBA')
    a = np.asarray(im).astype(np.float32) / 255.0
    a[..., :3] *= a[..., 3:4]  # premultiply — 가장자리 번짐 방지
    return a


def to_img(pm):
    a = pm.copy()
    al = np.maximum(a[..., 3:4], 1e-6)
    a[..., :3] = np.where(a[..., 3:4] > 0, a[..., :3] / al, 0)
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


def paste_identity(img_pm, out_w, out_h, ox, oy):
    out = np.zeros((out_h, out_w, 4), np.float32)
    h, w = img_pm.shape[:2]
    out[oy:oy + h, ox:ox + w] = img_pm
    return out


# ── 얼굴 바꾸기(원본 좌표에서 그린 뒤 같이 변형) ───────────────────────
INK = (91, 58, 48, 255)


def eye_box(im, x, y, reach=34):
    """대략 위치 주변의 진한 점(눈동자)을 찾아 (cx, cy, rx, ry) 로."""
    a = np.asarray(im)[:, :, :3].astype(int)
    y0, x0 = max(0, y - reach), max(0, x - reach)
    sub = a[y0:y + reach, x0:x + reach]
    ys, xs = np.nonzero(sub.sum(-1) < 250)
    x1, x2, y1, y2 = xs.min() + x0, xs.max() + x0, ys.min() + y0, ys.max() + y0
    return (x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) / 2, (y2 - y1) / 2


def close_eyes(im, eyes, skin, r):
    """점 눈 → 웃는 감은 눈(위로 볼록한 곡선). 눈동자 크기는 그림에서 잰다."""
    boxes = [eye_box(im, x, y) for (x, y) in eyes]
    im = im.copy()
    dr = ImageDraw.Draw(im)
    for (cx, cy, rx, ry) in boxes:
        dr.ellipse([cx - rx - 5, cy - ry - 5, cx + rx + 5, cy + ry + 5], fill=skin)
        w = rx * 1.25
        dr.arc([cx - w, cy - ry * 0.35, cx + w, cy + ry * 1.25], 200, 340, fill=INK, width=max(4, int(rx * 0.36)))
    return im


def sad_mouth(im, box, skin, eyes, r):
    """웃는 입(ω + 벌린 입) → 코 밑 짧은 줄 + 시무룩한 ︵ 입."""
    im = im.copy()
    dr = ImageDraw.Draw(im)
    x0, y0, x1, y1 = box
    dr.rounded_rectangle([x0, y0, x1, y1], radius=18, fill=skin)
    cx = (x0 + x1) / 2
    lw = max(5, int(r * 0.45))
    dr.line([cx, y0 - 6, cx, y0 + 12], fill=INK, width=lw)
    dr.arc([cx - 24, y0 + 20, cx + 24, y0 + 54], 205, 335, fill=INK, width=lw)
    return im


# ── 동작 정의 ──────────────────────────────────────────────────────────
def ear_chain(tip, mid, base):
    return {'tip': tip, 'mid': mid, 'base': base}


def ear_pose(ear, deg):
    return [rot(ear['tip'], ear['base'], deg), rot(ear['mid'], ear['base'], deg * 0.6), ear['base']]


def job_cheer():
    # hey_cheer@2x 588x686 — 두 팔 번쩍, 한쪽 다리 든 점프 자세
    src = 'hey_cheer@2x.webp'
    earL = ear_chain((185, 48), (205, 110), (228, 178))
    earR = ear_chain((418, 42), (398, 105), (372, 172))
    pawL, elbL = (112, 372), (178, 425)
    pawR, elbR = (472, 366), (408, 418)
    fixed = [(300, 122), (118, 262), (482, 252), (285, 330), (215, 292), (355, 292), (300, 470),
             (300, 565), (150, 585), (392, 652), (440, 545), (240, 400), (360, 400)]
    dur = 0.78

    def pose(t):
        # 전체: 웅크림 → 점프(늘어남) → 착지(눌림) → 제자리
        ty = track([(0, 0), (0.1, 6), (0.32, -78), (0.48, 0), (0.56, 0), (dur, 0)], t)
        sy = track([(0, 1), (0.1, 0.86), (0.2, 1.08), (0.36, 1.0), (0.48, 0.88), (0.6, 1.03), (0.7, 0.99), (dur, 1)], t)
        sx = 1 + (1 - sy) * 0.7
        # 팔: 웅크릴 때 내렸다가 뛰면서 번쩍
        arm = track([(0, 0), (0.1, 34), (0.3, -26), (0.48, 8), (0.6, -6), (dur, 0)], t)
        # 귀: 몸보다 늦게 따라온다(뒤처짐)
        ear = track([(0, 0), (0.12, -10), (0.3, 16), (0.46, -14), (0.58, 9), (0.68, -4), (dur, 0)], t)
        pts = []
        pts += ear_pose(earL, -ear)
        pts += ear_pose(earR, ear)
        pts += [(pawL[0] - arm * 0.25, pawL[1] + arm), elbL, (pawR[0] + arm * 0.25, pawR[1] + arm), elbR]
        pts += fixed
        return pts, (sx, sy, 0, 0, ty, (300, 686))

    rest = ([*ear_pose(earL, 0), *ear_pose(earR, 0), pawL, elbL, pawR, elbR, *fixed])
    return dict(src=src, dur=dur, pose=pose, rest=rest, pad=(46, 120, 34), blink=None, alt=None)


def job_comfort():
    # hey_comfort@2x 503x696 — 한 손 흔들기, 책 든 손
    src = 'hey_comfort@2x.webp'
    earL = ear_chain((105, 42), (122, 105), (152, 172))
    earR = ear_chain((332, 32), (318, 98), (298, 162))
    paw, elb = (42, 405), (100, 455)
    fixed = [(222, 118), (222, 150), (185, 160), (262, 152), (32, 272), (410, 262), (225, 330), (157, 312), (292, 312), (227, 372),
             (270, 500), (350, 510), (200, 560), (140, 662), (300, 666), (395, 585), (465, 296)]
    eyes = [(157, 312), (292, 312)]
    dur = 1.05
    SAD_END = 0.5

    def pose(t):
        # 시무룩: 귀 축 처짐 + 몸 살짝 가라앉음 + 고개 기울임 → 다시 힘내서 손 흔들기
        droop = track([(0, 30), (0.2, 34), (0.38, 30), (0.5, 0), (0.62, -9), (0.74, 4), (0.86, -1.5), (dur, 0)], t)
        sink = track([(0, 12), (0.2, 16), (0.38, 12), (0.5, -10), (0.62, 2), (dur, 0)], t)
        sy = track([(0, 0.95), (0.38, 0.95), (0.5, 1.04), (0.62, 0.98), (0.74, 1.01), (dur, 1)], t)
        sx = 1 + (1 - sy) * 0.6
        tilt = track([(0, -5), (0.16, -3), (0.32, -6), (0.5, 2), (0.66, -1), (dur, 0)], t)
        # 흔드는 손: 처음엔 내려와 있다가 올라와서 좌우로 두 번
        pawy = track([(0, 26), (0.38, 26), (0.52, -10), (0.6, 0), (dur, 0)], t)
        wave = track([(0, 0), (0.52, 0), (0.62, -16), (0.74, 14), (0.86, -9), (0.96, 4), (dur, 0)], t)
        p = rot((paw[0] + 10 * (pawy / 26), paw[1] + pawy), elb, wave)
        pts = [*ear_pose(earL, -droop), *ear_pose(earR, droop), p, elb, *fixed]
        return pts, (sx, sy, tilt, 0, sink, (225, 696))

    def alt(t):
        return 'sad' if t < SAD_END else None

    rest = [*ear_pose(earL, 0), *ear_pose(earR, 0), paw, elb, *fixed]
    return dict(src=src, dur=dur, pose=pose, rest=rest, pad=(80, 70, 30), blink=dict(eyes=eyes, skin=(252, 225, 214, 255), r=14),
                alt=alt, sad=dict(box=(184, 340, 270, 398), eyes=eyes, r=14, skin=(252, 225, 214, 255)))


RIBBON = [(40, 705), (120, 650), (240, 640), (360, 645), (480, 640), (590, 650), (665, 705),
          (90, 775), (230, 735), (360, 730), (490, 735), (620, 775), (360, 700), (20, 600), (680, 600)]


def job_perfect():
    # sticker_perfect@2x 697x826 — 두 팔 번쩍 + 별 + 분홍 리본
    src = 'sticker_perfect@2x.webp'
    earL = ear_chain((212, 55), (238, 120), (272, 192))
    earR = ear_chain((492, 50), (470, 115), (440, 186))
    pawL, elbL = (168, 452), (222, 525)
    pawR, elbR = (552, 450), (500, 522)
    star, starTop = (360, 575), (360, 482)
    fixed = [(360, 135), (140, 340), (560, 330), (360, 385), (285, 345), (440, 345), (360, 430),
             (100, 385), (600, 385), *RIBBON]
    dur = 1.0

    def pose(t):
        # 팔 두 번 번쩍 + 별 통통 + 고개 까딱 + 귀 흔들
        arm = track([(0, 0), (0.12, 20), (0.26, -30), (0.4, 14), (0.54, -24), (0.7, 6), (0.84, -3), (dur, 0)], t)
        bob = track([(0, 0), (0.12, 8), (0.26, -6), (0.4, 7), (0.54, -5), (0.7, 2), (dur, 0)], t)
        st = track([(0, 0), (0.14, 6), (0.3, -30), (0.46, 4), (0.6, -14), (0.74, 2), (dur, 0)], t)
        ear = track([(0, 0), (0.16, 12), (0.3, -12), (0.44, 10), (0.58, -9), (0.72, 5), (0.86, -2), (dur, 0)], t)
        head = [(x, y + bob) for (x, y) in [(360, 135), (140, 340), (560, 330), (360, 385), (285, 345), (440, 345)]]
        pts = [*[(x, y + bob) for (x, y) in ear_pose(earL, -ear)], *[(x, y + bob) for (x, y) in ear_pose(earR, ear)],
               (pawL[0] - arm * 0.3, pawL[1] + arm), elbL, (pawR[0] + arm * 0.3, pawR[1] + arm), elbR,
               (star[0], star[1] + st), (starTop[0], starTop[1] + st), *head, *fixed[6:]]
        return pts, (1, 1, 0, 0, 0, (348, 826))

    rest = [*ear_pose(earL, 0), *ear_pose(earR, 0), pawL, elbL, pawR, elbR, star, starTop, *fixed]
    return dict(src=src, dur=dur, pose=pose, rest=rest, pad=(40, 44, 22), blink=None, alt=None)


def job_good():
    # sticker_good@2x 704x824 — 엄지 척 + 새싹 화분 + 초록 리본
    src = 'sticker_good@2x.webp'
    earL = ear_chain((205, 48), (226, 112), (256, 186))
    earR = ear_chain((482, 46), (464, 110), (430, 180))
    thumb, thumbBase = (214, 448), (200, 520)
    pot, sprout = (420, 565), (425, 472)
    fixed = [(345, 140), (120, 330), (560, 320), (340, 392), (270, 355), (415, 355), (340, 430),
             (600, 372), (565, 455), (300, 560), *RIBBON]
    eyes = [(270, 355), (415, 355)]
    dur = 1.0

    def pose(t):
        th = track([(0, 0), (0.12, 14), (0.26, -24), (0.4, 6), (0.54, -16), (0.7, 3), (dur, 0)], t)
        pt = track([(0, 0), (0.2, 4), (0.34, -22), (0.5, 2), (0.64, -8), (0.8, 1), (dur, 0)], t)
        sw = track([(0, 0), (0.3, 0), (0.42, 14), (0.56, -12), (0.7, 7), (0.84, -3), (dur, 0)], t)
        bob = track([(0, 0), (0.12, 7), (0.26, -5), (0.4, 6), (0.54, -4), (0.7, 2), (dur, 0)], t)
        ear = track([(0, 0), (0.16, 11), (0.3, -11), (0.44, 9), (0.58, -8), (0.72, 4), (0.86, -2), (dur, 0)], t)
        head = [(x, y + bob) for (x, y) in fixed[:6]]
        pts = [*[(x, y + bob) for (x, y) in ear_pose(earL, -ear)], *[(x, y + bob) for (x, y) in ear_pose(earR, ear)],
               (thumb[0] - th * 0.2, thumb[1] + th), thumbBase,
               (pot[0], pot[1] + pt), (sprout[0] + sw, sprout[1] + pt), *head, *fixed[6:]]
        return pts, (1, 1, 0, 0, 0, (352, 824))

    rest = [*ear_pose(earL, 0), *ear_pose(earR, 0), thumb, thumbBase, pot, sprout, *fixed]
    return dict(src=src, dur=dur, pose=pose, rest=rest, pad=(40, 44, 22),
                blink=dict(eyes=eyes, skin=(254, 229, 219, 255), r=15), alt=None)


JOBS = {'cheer': job_cheer, 'comfort': job_comfort, 'perfect': job_perfect, 'good': job_good}


def main():
    name, out = sys.argv[1], sys.argv[2]
    preview = sys.argv[3] if len(sys.argv) > 3 else None
    scale = float(sys.argv[4]) if len(sys.argv) > 4 else 0.8
    J = JOBS[name]()
    base_im = Image.open(ASSET + J['src']).convert('RGBA')
    variants = {None: base_im}
    if J.get('sad'):
        s = J['sad']
        variants['sad'] = sad_mouth(base_im, s['box'], s['skin'], s['eyes'], s['r'])
    pm = {k: (lambda im: (lambda a: (a.__setitem__((Ellipsis, slice(0, 3)), a[..., :3] * a[..., 3:4]), a)[1])(np.asarray(im).astype(np.float32) / 255.0))(v)
          for k, v in variants.items()}
    H, W = base_im.height, base_im.width
    padx, padtop, padbot = J['pad']
    ow, oh = W + 2 * padx, H + padtop + padbot
    ox, oy = padx, padtop
    n = int(round(J['dur'] * FPS))
    frames = []
    for i in range(n):
        t = i / FPS
        pts, glob = J['pose'](t)
        key = J['alt'](t) if J.get('alt') else None
        frames.append(to_img(warp(pm[key], J['rest'], pts, glob, ow, oh, ox, oy)))
    # 멈춤 = 원본 그대로(픽셀 동일)
    frames.append(to_img(paste_identity(pm[None], ow, oh, ox, oy)))
    rest_i = len(frames) - 1
    blink_i = None
    if J.get('blink'):
        b = J['blink']
        closed = close_eyes(base_im, b['eyes'], b['skin'], b['r'])
        cpm = np.asarray(closed).astype(np.float32) / 255.0
        cpm[..., :3] *= cpm[..., 3:4]
        frames.append(to_img(paste_identity(cpm, ow, oh, ox, oy)))
        blink_i = len(frames) - 1
    fw, fh = int(round(ow * scale)), int(round(oh * scale))
    cols = 6
    rows = math.ceil(len(frames) / cols)
    sheet = Image.new('RGBA', (cols * fw, rows * fh), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        sheet.paste(f.resize((fw, fh), Image.LANCZOS), ((i % cols) * fw, (i // cols) * fh))
    sheet.save(out, 'WEBP', quality=88, method=6)
    if preview:
        pv = Image.new('RGBA', sheet.size, (136, 136, 136, 255))
        pv.alpha_composite(sheet)
        pv.convert('RGB').save(preview)
    print(json.dumps(dict(job=name, frames=len(frames), entry=n, rest=rest_i, blink=blink_i, cols=cols, rows=rows,
                          fw=fw, fh=fh, box=[ow, oh], orig=[W, H], pad=J['pad'])))


if __name__ == '__main__':
    main()
