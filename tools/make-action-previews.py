"""Render both preview GIFs using the WebP frames' actual timestamps."""

from pathlib import Path
import bisect

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ImageFont.truetype(r'C:\Windows\Fonts\msyh.ttc', 18)
CLIPS = ['walk', 'wave', 'happy', 'alert']
LABELS = ['行走', '挥手', '跃起', '风险提醒']

def load_timeline(path):
    clip = Image.open(path)
    frames, endings = [], []
    for index in range(clip.n_frames):
        clip.seek(index)
        frames.append(clip.convert('RGBA').copy())
        clip.load()
        # Pillow exposes animated WebP timestamps here, not in info['duration'].
        endings.append(clip._WebPImageFile__timestamp)
    if not endings or endings[-1] <= 0:
        raise ValueError(f'Invalid WebP timing: {path}')
    return frames, endings

def make(source, filename):
    timelines = [load_timeline(source / f'{name}.webp') for name in CLIPS]
    output = []
    slot_ms = 1600
    for tick in range(128):
        board = Image.new('RGB', (800, 242), '#eaf1f3')
        draw = ImageDraw.Draw(board)
        for column, (frames, endings) in enumerate(timelines):
            local_time = tick * 50 - column * slot_ms
            index = min(bisect.bisect_right(endings, local_time), len(frames) - 1) if 0 <= local_time < endings[-1] else 0
            frame = frames[index].resize((190, 203), Image.Resampling.LANCZOS)
            background = Image.new('RGBA', (190, 203), '#eaf1f3')
            background.alpha_composite(frame)
            board.paste(background.convert('RGB'), (column * 200 + 5, 6))
            draw.text((column * 200 + 76, 210), LABELS[column], font=FONT, fill='#24414b')
        output.append(board)
    path = ROOT / filename
    output[0].save(path, save_all=True, append_images=output[1:],
                   duration=50, loop=0, optimize=True, disposal=2)
    print(path, path.stat().st_size)

make(ROOT / 'assets' / 'pet', 'preview-actions.gif')
make(ROOT / 'assets' / 'skins' / 'pet', 'preview-robot-actions.gif')

gold = load_timeline(ROOT / 'assets' / 'pet' / 'walk.webp')
robot = load_timeline(ROOT / 'assets' / 'skins' / 'pet' / 'walk.webp')
walk_frames = []
for tick in range(17):
    board = Image.new('RGB', (480, 262), '#eaf1f3')
    draw = ImageDraw.Draw(board)
    for column, (frames, endings) in enumerate([gold, robot]):
        now = tick * 48
        index = min(bisect.bisect_right(endings, now), len(frames) - 1) if now < endings[-1] else 0
        frame = frames[index].resize((220, 235), Image.Resampling.LANCZOS)
        background = Image.new('RGBA', (220, 235), '#eaf1f3')
        background.alpha_composite(frame)
        board.paste(background.convert('RGB'), (column * 240 + 10, 0))
        draw.text((column * 240 + 72, 237), ['黄金头盔', '关键词窗宠'][column], font=FONT, fill='#24414b')
    walk_frames.append(board)
walk_path = ROOT / 'preview-both-walk.gif'
walk_frames[0].save(walk_path, save_all=True, append_images=walk_frames[1:],
                    duration=50, loop=0, optimize=True, disposal=2)
print(walk_path, walk_path.stat().st_size)
