"""Extract twelve hand-selected character poses and bake expressive WebP clips.

Asset rebuild requires Pillow, NumPy, opencv-python-headless and rembg[cpu] with its cached u2net model.
The app itself only uses the PNG and WebP files generated here.
"""

from pathlib import Path
import math

from PIL import Image
from rembg import new_session, remove
from motion_tween import sequence

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'assets' / 'pose-source'
POSES = ROOT / 'assets' / 'poses'
CLIPS = ROOT / 'assets' / 'pet'
POSES.mkdir(exist_ok=True)
CLIPS.mkdir(exist_ok=True)
SIZE = (480, 512)

session = new_session('u2net')
names = [
    ['neutral', 'walk_a', 'walk_b', 'curious', 'wave', 'crouch'],
    ['jump', 'salute', 'surprised', 'overhead', 'sleepy', 'dance_pose'],
]

def normalize(cutout, name):
    alpha = cutout.getchannel('A')
    # Suppress the faint halo left by the background removal model.
    alpha = alpha.point(lambda value: 0 if value < 18 else value)
    cutout.putalpha(alpha)
    box = alpha.getbbox()
    if box is None:
        raise ValueError(f'Empty pose: {name}')
    figure = cutout.crop(box)
    figure = figure.resize((round(figure.width * .94), round(figure.height * .94)), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', SIZE)
    bottom = 446 if name == 'jump' else 493
    x = (SIZE[0] - figure.width) // 2
    y = bottom - figure.height
    canvas.alpha_composite(figure, (x, y))
    return canvas

for sheet_index, filename in enumerate(['set-a.png', 'set-b.png']):
    sheet = Image.open(SOURCE / filename).convert('RGBA')
    for index, name in enumerate(names[sheet_index]):
        col, row = index % 3, index // 3
        tile = sheet.crop((col * 512, row * 512, (col + 1) * 512, (row + 1) * 512))
        pose = normalize(remove(tile, session=session), name)
        pose.save(POSES / f'{name}.png', optimize=True)
        print(name, flush=True)

poses = {name: Image.open(POSES / f'{name}.png').convert('RGBA') for group in names for name in group}
alternate = Image.open(SOURCE / 'walk-other.png').convert('RGBA')
alternate = alternate.crop(alternate.getchannel('A').getbbox())
factor = min(480 / alternate.height, 440 / alternate.width)
alternate = alternate.resize((round(alternate.width * factor), round(alternate.height * factor)), Image.Resampling.LANCZOS)
poses['walk_other'] = Image.new('RGBA', SIZE)
poses['walk_other'].alpha_composite(alternate, ((SIZE[0] - alternate.width) // 2, 493 - alternate.height))
poses['walk_other'].save(POSES / 'walk_other.png', optimize=True)

def shifted(image, dx=0, dy=0, rotate=0, scale=1):
    if rotate:
        image = image.rotate(rotate, Image.Resampling.BICUBIC, center=(240, 385))
    if scale != 1:
        w, h = round(image.width * scale), round(image.height * scale)
        image = image.resize((w, h), Image.Resampling.BICUBIC)
    result = Image.new('RGBA', SIZE)
    result.alpha_composite(image, (round((SIZE[0] - image.width) / 2 + dx), round(SIZE[1] - image.height + dy)))
    return result

def save(name, frames, duration=50):
    path = CLIPS / f'{name}.webp'
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=duration,
                   loop=0, quality=86, method=4)
    print(f'{name}: {len(frames)} frames, {path.stat().st_size // 1024} KB', flush=True)

idle = [shifted(poses['neutral'], dy=-2 * math.sin(2 * math.pi * i / 48),
                rotate=.65 * math.sin(2 * math.pi * i / 48)) for i in range(48)]
save('idle', idle, 60)

walk = sequence([poses['neutral'], shifted(poses['walk_a'], dy=-7, rotate=1.1),
                 poses['neutral'], shifted(poses['walk_other'], dy=-7, rotate=-1.1), poses['neutral']], 3, 1)
save('walk', walk, 44)

save('look', sequence([poses['neutral'], poses['curious'], poses['neutral']], 3, 3), 65)
save('happy', sequence([poses['neutral'], poses['crouch'], poses['jump'], poses['neutral']], 3, 2), 55)
save('stretch', sequence([poses['neutral'], poses['overhead'], poses['neutral']], 3, 4), 70)
save('doze', sequence([poses['neutral'], poses['sleepy'], poses['neutral']], 3, 5), 90)
save('dance', sequence([poses['neutral'], poses['dance_pose'], shifted(poses['dance_pose'], dx=-10, rotate=-3), poses['neutral']], 3, 2), 60)
save('eat', sequence([poses['neutral'], poses['crouch'], poses['neutral']], 3, 3), 75)
save('wave', sequence([poses['neutral'], poses['wave'], poses['neutral']], 3, 4), 70)
save('alert', sequence([poses['neutral'], poses['surprised'], poses['salute'], poses['neutral']], 3, 2), 60)
save('salute', sequence([poses['neutral'], poses['salute'], poses['neutral']], 3, 4), 70)

thumbs = Image.new('RGB', (4 * 240, 3 * 274), '#eef4f5')
from PIL import ImageDraw
draw = ImageDraw.Draw(thumbs)
for i, name in enumerate(name for group in names for name in group):
    sprite = poses[name].resize((220, 235), Image.Resampling.LANCZOS)
    x, y = (i % 4) * 240 + 10, (i // 4) * 274 + 5
    thumbs.paste(sprite, (x, y), sprite)
    draw.text((x + 4, y + 239), name, fill='#24414b')
thumbs.save(ROOT / 'preview-expressive-poses.png')
