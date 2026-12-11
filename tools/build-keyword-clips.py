"""Build animated clips for the cyan-screen robot skin.

Rebuilding assets requires Pillow, NumPy, opencv-python-headless and rembg[cpu].
The desktop app itself needs only the generated PNG and WebP files.
"""

from pathlib import Path
import math

import cv2
import numpy as np
from PIL import Image, ImageOps, ImageDraw
from rembg import remove, new_session
from motion_tween import sequence

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / 'assets' / 'skins'
SOURCE = BASE / 'pose-source'
POSES = BASE / 'poses'
CLIPS = BASE / 'pet'
POSES.mkdir(exist_ok=True)
CLIPS.mkdir(exist_ok=True)
SIZE = (480, 512)
NAMES = [
    ['neutral', 'walk_a', 'walk_b', 'wave', 'scan', 'alert_pose'],
    ['jump', 'stretch_pose', 'sleepy', 'dance_pose', 'salute_pose', 'helpful'],
]

def remove_background(tile):
    pixels = np.asarray(tile.convert('RGBA'))
    rgb, source_alpha = pixels[:, :, :3], pixels[:, :, 3]
    mask = np.full((512, 512), cv2.GC_PR_BGD, np.uint8)
    mask[15:490, 65:445] = cv2.GC_PR_FGD
    mask[source_alpha < 5] = cv2.GC_BGD
    mask[135:220, 175:325] = cv2.GC_FGD
    mask[280:380, 205:310] = cv2.GC_FGD
    background = np.zeros((1, 65), np.float64)
    foreground = np.zeros((1, 65), np.float64)
    cv2.grabCut(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), mask, None,
                background, foreground, 7, cv2.GC_INIT_WITH_MASK)
    alpha = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    alpha = cv2.GaussianBlur(alpha, (3, 3), .7)
    alpha = np.minimum(alpha, source_alpha)
    return Image.fromarray(np.dstack((rgb, alpha)), 'RGBA')

segmentation_session = None
for sheet_number, filename in enumerate(['set-a.png', 'set-b.png']):
    sheet = Image.open(SOURCE / filename).convert('RGBA')
    for index, name in enumerate(NAMES[sheet_number]):
        col, row = index % 3, index // 3
        tile = sheet.crop((col * 512, row * 512, (col + 1) * 512, (row + 1) * 512))
        if name == 'helpful':
            if segmentation_session is None:
                segmentation_session = new_session('u2net')
            cut = remove(tile, session=segmentation_session).convert('RGBA')
        else:
            cut = remove_background(tile)
        alpha = cut.getchannel('A').point(lambda value: 0 if value < 20 else value)
        cut.putalpha(alpha)
        box = alpha.getbbox()
        if box is None:
            raise ValueError(f'Empty pose: {name}')
        figure = cut.crop(box)
        # Keep the seated and jumping silhouettes smaller than standing poses.
        factor = min(.94, 435 / figure.height, 420 / figure.width)
        figure = figure.resize((round(figure.width * factor), round(figure.height * factor)), Image.Resampling.LANCZOS)
        canvas = Image.new('RGBA', SIZE)
        bottom = 445 if name == 'jump' else 492
        canvas.alpha_composite(figure, ((480 - figure.width) // 2, bottom - figure.height))
        canvas.save(POSES / f'{name}.png', optimize=True)
        print(name, flush=True)

poses = {name: Image.open(POSES / f'{name}.png').convert('RGBA') for group in NAMES for name in group}

def shifted(image, dx=0, dy=0, angle=0):
    if angle:
        image = image.rotate(angle, Image.Resampling.BICUBIC, center=(240, 360))
    frame = Image.new('RGBA', SIZE)
    frame.alpha_composite(image, (round(dx), round(dy)))
    return frame

def save(name, frames, duration=65):
    path = CLIPS / f'{name}.webp'
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=duration,
                   loop=0, quality=85, method=4)
    print(name, len(frames), path.stat().st_size // 1024, 'KB', flush=True)

idle = [shifted(poses['neutral'], dy=-2 * math.sin(2 * math.pi * i / 44),
                angle=.8 * math.sin(2 * math.pi * i / 44)) for i in range(44)]
save('idle', idle, 62)
save('walk', sequence([poses['neutral'], poses['walk_a'], poses['neutral'], poses['walk_b'], poses['neutral']], 3, 1), 48)
save('look', sequence([poses['neutral'], poses['scan'], poses['neutral']], 3, 3), 70)
save('wave', sequence([poses['neutral'], poses['wave'], poses['neutral']], 3, 4), 70)
save('happy', sequence([poses['neutral'], poses['jump'], poses['neutral']], 3, 4), 60)
save('stretch', sequence([poses['neutral'], poses['stretch_pose'], poses['neutral']], 3, 4), 75)
save('doze', sequence([poses['neutral'], poses['sleepy'], poses['neutral']], 3, 5), 90)
save('dance', sequence([poses['neutral'], poses['dance_pose'], ImageOps.mirror(poses['dance_pose']), poses['neutral']], 3, 2), 65)
save('eat', sequence([poses['neutral'], poses['helpful'], poses['neutral']], 3, 3), 80)
save('salute', sequence([poses['neutral'], poses['salute_pose'], poses['neutral']], 3, 4), 70)
save('alert', sequence([poses['neutral'], poses['alert_pose'], poses['salute_pose'], poses['neutral']], 3, 3), 65)

preview = Image.new('RGB', (960, 822), '#eaf1f3')
draw = ImageDraw.Draw(preview)
for index, name in enumerate(name for group in NAMES for name in group):
    thumb = poses[name].resize((220, 235), Image.Resampling.LANCZOS)
    x, y = (index % 4) * 240 + 10, (index // 4) * 274 + 5
    preview.paste(thumb, (x, y), thumb)
    draw.text((x + 4, y + 239), name, fill='#24414b')
preview.save(ROOT / 'preview-robot-poses.png')
