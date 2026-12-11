"""Bake a small paper-doll rig into looping animated WebP clips.

Layers: shadow, ponytail (2 segments), thighs, shins, torso, head.
30 fps; smooth sine-based walk/idle/happy cycles with secondary motion.
"""

from pathlib import Path
import math

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'assets' / 'golden-helmet-mascot.png'
OUT = ROOT / 'assets' / 'pet'
OUT.mkdir(parents=True, exist_ok=True)
W, H = 560, round(1296 * 560 / 1214)

base = Image.open(SOURCE).convert('RGBA').resize((W, H), Image.LANCZOS)


def layer(box):
    result = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    result.alpha_composite(base.crop(box), (box[0], box[1]))
    return result


HEAD = layer((0, 0, W, 302))
BODY = layer((0, 270, W, 482))
THIGH_L = layer((0, 420, 306, 516))
THIGH_R = layer((276, 420, W, 516))
SHIN_L = layer((0, 494, 306, H))
SHIN_R = layer((276, 494, W, H))
HAIR_UP = layer((86, 196, 250, 330))
HAIR_LOW = layer((86, 300, 250, 386))

HEAD_PIVOT = (296, 300)
BODY_PIVOT = (296, 470)
HAIR_PIVOT = (205, 268)
HAIR_LOW_PIVOT = (205, 318)
HIP_L, HIP_R = (258, 444), (332, 444)
KNEE_L, KNEE_R = (245, 505), (345, 505)

shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
draw = ImageDraw.Draw(shadow)
draw.ellipse((120, 566, 440, 598), fill=(0, 0, 0, 62))
shadow = shadow.filter(ImageFilter.GaussianBlur(7))


def rotate(image, angle, pivot):
    if abs(angle) < 0.01:
        return image
    return image.rotate(angle, center=pivot, resample=Image.BICUBIC)


def shift(image, dx, dy):
    if abs(dx) < 0.01 and abs(dy) < 0.01:
        return image
    moved = Image.new('RGBA', image.size, (0, 0, 0, 0))
    # paste(..., image) applies alpha twice and makes moving edges flicker.
    moved.alpha_composite(image, (round(dx), round(dy)))
    return moved


def placed(image, angle=0.0, pivot=(0, 0), dx=0.0, dy=0.0):
    return shift(rotate(image, angle, pivot), dx, dy)


def scaled(image, sx, sy, pivot):
    if abs(sx - 1) < 0.001 and abs(sy - 1) < 0.001:
        return image
    px, py = pivot
    coeffs = (1 / sx, 0, px - px / sx, 0, 1 / sy, py - py / sy)
    return image.transform(image.size, Image.AFFINE, coeffs, resample=Image.BICUBIC)


def leg(thigh, shin, hip, knee, thigh_angle, shin_angle, lift):
    bent = placed(shin, angle=shin_angle, pivot=knee)
    bent = placed(bent, angle=thigh_angle, pivot=hip, dy=-lift)
    upper = placed(thigh, angle=thigh_angle, pivot=hip, dy=-lift)
    return upper, bent


def compose(parts):
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    canvas.alpha_composite(shadow)
    for part in parts:
        canvas.alpha_composite(part)
    return canvas


def hair(upper_angle, lower_angle):
    upper = placed(HAIR_UP, angle=upper_angle, pivot=HAIR_PIVOT)
    lower = placed(HAIR_LOW, angle=lower_angle, pivot=HAIR_LOW_PIVOT)
    lower = placed(lower, angle=upper_angle, pivot=HAIR_PIVOT)
    return lower, upper


def idle_frame(t):
    breath = math.sin(t)
    sway = math.sin(t / 2)
    body = placed(BODY, angle=1.0 * sway, pivot=BODY_PIVOT, dx=3.0 * sway, dy=-5.0 * breath)
    head = placed(HEAD, angle=1.5 * sway + 0.7 * math.sin(t + 0.7), pivot=HEAD_PIVOT,
                  dx=2.0 * sway, dy=-3.0 * math.sin(t - 0.25))
    low, up = hair(5.0 * math.sin(t / 2 - 0.45) + 1.0, 8.0 * math.sin(t / 2 + 0.7))
    return compose([low, up, SHIN_L, THIGH_L, SHIN_R, THIGH_R, body, head])


def walk_frame(t):
    lift_left = max(0.0, math.sin(t))
    lift_right = max(0.0, math.sin(t + math.pi))
    bob = 0.5 - 0.5 * math.cos(2 * t)
    sway = math.sin(t)

    thigh_l, shin_l = leg(THIGH_L, SHIN_L, HIP_L, KNEE_L,
                          -4.0 * sway - 2.0 * lift_left, 12.0 * lift_left, 26.0 * lift_left)
    thigh_r, shin_r = leg(THIGH_R, SHIN_R, HIP_R, KNEE_R,
                          4.0 * sway + 2.0 * lift_right, -12.0 * lift_right, 26.0 * lift_right)
    body = placed(BODY, angle=2.2 * sway, pivot=BODY_PIVOT, dx=4.0 * sway, dy=-9.0 * bob)
    head = placed(HEAD, angle=-2.0 * math.sin(t - 0.3), pivot=HEAD_PIVOT,
                  dx=2.0 * math.sin(t - 0.3), dy=-4.0 * math.sin(t - 0.5) ** 2)
    low, up = hair(8.0 * math.sin(t - 0.65), 12.0 * math.sin(t - 1.15))
    return compose([low, up, shin_l, thigh_l, shin_r, thigh_r, body, head])


def happy_frame(t):
    hop = max(0.0, math.sin(3 * t))
    body = placed(BODY, angle=1.2 * math.sin(t), pivot=BODY_PIVOT, dy=-18.0 * hop)
    head = placed(HEAD, angle=-1.2 * math.sin(t), pivot=HEAD_PIVOT, dy=-20.0 * hop)
    low, up = hair(9.0 * math.sin(t - 0.5), 14.0 * math.sin(t - 0.9))
    thigh_l = placed(THIGH_L, angle=-2.0 * hop, pivot=HIP_L, dy=-16.0 * hop)
    shin_l = placed(SHIN_L, angle=7.0 * hop, pivot=KNEE_L, dy=-16.0 * hop)
    thigh_r = placed(THIGH_R, angle=2.0 * hop, pivot=HIP_R, dy=-16.0 * hop)
    shin_r = placed(SHIN_R, angle=-7.0 * hop, pivot=KNEE_R, dy=-16.0 * hop)
    return compose([low, up, shin_l, thigh_l, shin_r, thigh_r, body, head])


def stretch_frame(t):
    lift = 0.5 - 0.5 * math.cos(t)
    body = scaled(BODY, 1.0, 1.0 + 0.045 * lift, BODY_PIVOT)
    body = placed(body, angle=0.5 * math.sin(t), pivot=BODY_PIVOT, dy=-6.0 * lift)
    head = placed(HEAD, angle=0.8 * math.sin(t), pivot=HEAD_PIVOT, dy=-12.0 * lift)
    low, up = hair(5.0 * math.sin(t + 0.4), 8.0 * math.sin(t + 0.9))
    return compose([low, up, SHIN_L, THIGH_L, SHIN_R, THIGH_R, body, head])


def look_frame(t):
    turn = math.sin(t)
    body = placed(BODY, angle=0.4 * turn, pivot=BODY_PIVOT, dx=2.0 * turn)
    head = placed(HEAD, angle=3.0 * turn, pivot=HEAD_PIVOT, dx=5.0 * turn, dy=-1.5 * abs(turn))
    low, up = hair(4.0 * math.sin(t - 0.6), 7.0 * math.sin(t - 1.0))
    return compose([low, up, SHIN_L, THIGH_L, SHIN_R, THIGH_R, body, head])


def doze_frame(t):
    breath = math.sin(t)
    body = placed(BODY, angle=0.8, pivot=BODY_PIVOT, dy=4.0 + 2.0 * breath)
    head = placed(HEAD, angle=3.5 + 0.6 * breath, pivot=HEAD_PIVOT, dy=10.0 + 2.0 * breath)
    low, up = hair(2.0 + 2.0 * breath / 2, 3.0 + 3.0 * breath / 2)
    return compose([low, up, SHIN_L, THIGH_L, SHIN_R, THIGH_R, body, head])


def dance_frame(t):
    sway = math.sin(t)
    bounce = abs(math.sin(2 * t))
    body = placed(BODY, angle=3.0 * sway, pivot=BODY_PIVOT, dx=8.0 * sway, dy=-6.0 * bounce)
    head = placed(HEAD, angle=-2.0 * sway, pivot=HEAD_PIVOT, dx=4.0 * sway, dy=-4.0 * bounce)
    low, up = hair(9.0 * math.sin(t - 0.7), 13.0 * math.sin(t - 1.2))
    thigh_l = placed(THIGH_L, angle=-2.0 * bounce, pivot=HIP_L)
    thigh_r = placed(THIGH_R, angle=2.0 * bounce, pivot=HIP_R)
    shin_l = placed(SHIN_L, angle=4.0 * bounce, pivot=KNEE_L)
    shin_r = placed(SHIN_R, angle=-4.0 * bounce, pivot=KNEE_R)
    return compose([low, up, shin_l, thigh_l, shin_r, thigh_r, body, head])


def eat_frame(t):
    bob = math.sin(t)
    body = placed(BODY, angle=2.0 + 0.5 * bob, pivot=BODY_PIVOT, dy=3.0 + 2.0 * bob)
    head = placed(HEAD, angle=4.0 + 1.0 * bob, pivot=HEAD_PIVOT, dy=8.0 + 3.0 * bob)
    low, up = hair(3.0 * math.sin(t - 0.4), 5.0 * math.sin(t - 0.8))
    return compose([low, up, SHIN_L, THIGH_L, SHIN_R, THIGH_R, body, head])


def bake(name, count, factory, seconds):
    frames = []
    for index in range(count):
        frame = factory(2 * math.pi * index / count)
        frames.append(frame.resize((480, 512), Image.LANCZOS))
    path = OUT / f'{name}.webp'
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=max(34, math.ceil(3000 / len(frames))),
                   loop=0, quality=84, method=4)
    size = path.stat().st_size / 1024
    print(f'{name}.webp {count} frames {size:.0f} KB')
    return frames, path


idle_frames, idle_path = bake('idle', 90, idle_frame, 3.0)
walk_frames, walk_path = bake('walk', 90, lambda t: walk_frame(t * 3), 3.0)
happy_frames, happy_path = bake('happy', 90, happy_frame, 3.0)
stretch_frames, stretch_path = bake('stretch', 90, stretch_frame, 3.0)
look_frames, look_path = bake('look', 90, look_frame, 3.0)
doze_frames, doze_path = bake('doze', 90, doze_frame, 3.0)
dance_frames, dance_path = bake('dance', 90, dance_frame, 3.0)
eat_frames, eat_path = bake('eat', 90, eat_frame, 3.0)

# Contact sheet for review.
thumb_w, thumb_h = 200, 213
cols = 6
rows = 2
sheet = Image.new('RGBA', (cols * (thumb_w + 10) + 10, rows * (thumb_h + 22) + 10), (16, 44, 56, 255))
draw = ImageDraw.Draw(sheet)
for index, frame in enumerate(walk_frames[:12]):
    row, col = divmod(index, cols)
    thumb = frame.resize((thumb_w, thumb_h), Image.LANCZOS)
    x = 10 + col * (thumb_w + 10)
    y = 10 + row * (thumb_h + 22)
    sheet.alpha_composite(thumb, (x, y))
    draw.text((x + 2, y + thumb_h + 4), f'walk {index}', fill=(220, 235, 232, 255))
sheet.convert('RGB').save(ROOT / 'preview-pet-frames.png', quality=88)
total = sum(path.stat().st_size for path in [idle_path, walk_path, happy_path, stretch_path, look_path, doze_path, dance_path, eat_path])
print('clips: 8 x 3s; total KB:', total // 1024)
