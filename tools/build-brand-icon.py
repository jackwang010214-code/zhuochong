"""Render the geometric gold speech/helmet mark from the approved installer UI."""
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent
image = Image.new('RGBA', (1024, 1024))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((34, 34, 990, 990), radius=218, fill='#143e77')
draw.rounded_rectangle((170, 180, 854, 745), radius=95, outline='#ffdc83', width=46)
draw.polygon([(247, 700), (247, 866), (457, 738)], fill='#ffdc83')
draw.polygon([(289, 699), (289, 785), (415, 699)], fill='#143e77')
draw.line([(323, 485), (512, 351), (701, 485), (701, 610), (323, 610), (323, 485)], fill='#f5faff', width=38, joint='curve')
draw.line([(377, 552), (647, 552)], fill='#f5faff', width=28)
ui = root / 'assets' / 'ui'
image.resize((256, 256), Image.Resampling.LANCZOS).save(ui / 'brand-icon.png')
image.resize((64, 64), Image.Resampling.LANCZOS).save(ui / 'tray-icon.png')
image.save(root / 'build' / 'icon.ico', format='ICO', sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
print(ui / 'brand-icon.png')
