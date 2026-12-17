# -*- coding: utf-8 -*-
"""生成「我的记账」图标全套尺寸（方案 B：深墨绿 + 金色，钱包/硬币/叶子）
纯 PIL 程序化绘制，不依赖外部模型。
用法: python scripts/gen_icons.py
"""
import os, math
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BG_TOP = (27, 67, 50)      # #1B4332 深墨绿
BG_BOT = (16, 44, 33)
GOLD = (212, 175, 55)      # #D4AF37
GOLD_LIGHT = (243, 212, 122)
GOLD_DARK = (166, 133, 33)
CREAM = (246, 241, 228)


def rounded_mask(size, radius):
    m = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def draw_icon(size=1024):
    S = size
    img = Image.new('RGB', (S, S), BG_TOP)
    px = img.load()
    # 垂直渐变背景
    for y in range(S):
        t = y / (S - 1)
        c = tuple(int(BG_TOP[i] * (1 - t) + BG_BOT[i] * t) for i in range(3))
        for x in range(S):
            px[x, y] = c
    # 左上柔光
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-S * 0.25, -S * 0.25, S * 0.75, S * 0.75], fill=(255, 255, 255, 26))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.09))
    img = Image.alpha_composite(img.convert('RGBA'), glow)

    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    def P(px_):
        return int(px_ * S)

    # ---------- 钱包主体（金色，圆角） ----------
    wx0, wy0, wx1, wy1 = 0.20, 0.32, 0.80, 0.72
    wallet = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wallet)
    # 阴影
    wd.rounded_rectangle([P(wx0), P(wy0) + P(0.018), P(wx1), P(wy1) + P(0.018)],
                         radius=P(0.075), fill=(0, 0, 0, 90))
    wallet = wallet.filter(ImageFilter.GaussianBlur(P(0.012)))
    layer = Image.alpha_composite(layer, wallet)
    d = ImageDraw.Draw(layer)

    # 钱包分层（上盖浅金、下部深金）
    d.rounded_rectangle([P(wx0), P(wy0), P(wx1), P(wy1)], radius=P(0.075), fill=GOLD)
    # 高光带
    d.rounded_rectangle([P(wx0 + 0.012), P(wy0 + 0.012), P(wx1 - 0.012), P(wy0 + 0.11)],
                        radius=P(0.05), fill=GOLD_LIGHT)
    # 底部阴影带
    d.rounded_rectangle([P(wx0 + 0.012), P(wy1 - 0.10), P(wx1 - 0.012), P(wy1 - 0.012)],
                        radius=P(0.05), fill=GOLD_DARK)
    # 钱包搭扣（右侧小圆角 + 圆点）
    d.rounded_rectangle([P(0.58), P(0.44), P(0.86), P(0.60)], radius=P(0.06), fill=GOLD_DARK)
    d.rounded_rectangle([P(0.58), P(0.44), P(0.86), P(0.575)], radius=P(0.06), fill=GOLD)
    d.ellipse([P(0.775), P(0.495), P(0.825), P(0.545)], fill=BG_BOT)

    # ---------- 硬币（右上，叠在钱包角上） ----------
    cx, cy, cr = 0.735, 0.265, 0.105
    # 硬币阴影
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([P(cx - cr), P(cy - cr), P(cx + cr), P(cy + cr)], fill=(0, 0, 0, 110))
    sh = sh.filter(ImageFilter.GaussianBlur(P(0.012)))
    layer = Image.alpha_composite(layer, sh)
    d = ImageDraw.Draw(layer)
    d.ellipse([P(cx - cr), P(cy - cr), P(cx + cr), P(cy + cr)], fill=GOLD)
    d.ellipse([P(cx - cr + 0.018), P(cy - cr + 0.018), P(cx + cr - 0.018), P(cy + cr - 0.018)], fill=GOLD_LIGHT)
    d.ellipse([P(cx - cr + 0.030), P(cy - cr + 0.030), P(cx + cr - 0.030), P(cy + cr - 0.030)], fill=GOLD)
    # 硬币上的 ¥ 符号（用线条画，避免字体依赖）
    sym = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sym)
    lw = max(2, int(S * 0.014))
    # ¥: 两条斜线 + 横线
    sd.line([P(cx - 0.045), P(cy - 0.050), P(cx), P(cy + 0.010)], fill=GOLD_LIGHT, width=lw)
    sd.line([P(cx + 0.045), P(cy - 0.050), P(cx), P(cy + 0.010)], fill=GOLD_LIGHT, width=lw)
    sd.line([P(cx), P(cy + 0.010), P(cx), P(cy + 0.058)], fill=GOLD_LIGHT, width=lw)
    sd.line([P(cx - 0.040), P(cy + 0.020), P(cx + 0.040), P(cy + 0.020)], fill=GOLD_LIGHT, width=lw)
    sd.line([P(cx - 0.040), P(cy + 0.040), P(cx + 0.040), P(cy + 0.040)], fill=GOLD_LIGHT, width=lw)
    layer = Image.alpha_composite(layer, sym)

    # ---------- 叶子（左下两片，金色） ----------
    def leaf(px_, py_, angle_deg, length, width, color=(212, 175, 55, 255)):
        """画一片叶子：由两个圆弧组成的尖叶。"""
        leafimg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        ld = ImageDraw.Draw(leafimg)
        # 在本地坐标画叶子（水平向右为长轴），再旋转
        L = int(length * S)
        W = int(width * S)
        pts = []
        for i in range(0, 181, 6):
            t = math.radians(i)
            pts.append((L * 0.5 - math.cos(t) * L * 0.5, math.sin(t) * W * 0.5))
        for i in range(0, 181, 6):
            t = math.radians(i)
            pts.append((L * 0.5 + math.cos(t) * L * 0.5, -math.sin(t) * W * 0.5))
        ox, oy = px_ * S, py_ * S
        rot = math.radians(angle_deg)
        rp = [(ox + x * math.cos(rot) - y * math.sin(rot), oy + x * math.sin(rot) + y * math.cos(rot)) for x, y in pts]
        ld.polygon(rp, fill=color)
        return leafimg

    # 两片叶子：从钱包左下探出
    for (px_, py_, ang, ln, wd, col) in [
        (0.155, 0.665, -32, 0.20, 0.095, (212, 175, 55, 255)),
        (0.165, 0.690, -68, 0.17, 0.080, (243, 212, 122, 255)),
        (0.150, 0.700, -8, 0.15, 0.070, (166, 133, 33, 255)),
    ]:
        lf = leaf(px_, py_, ang, ln, wd, col)
        layer = Image.alpha_composite(layer, lf)

    # 叶子叶脉
    d = ImageDraw.Draw(layer)
    for (x1, y1, x2, y2) in [
        (0.185, 0.660, 0.335, 0.625),
        (0.185, 0.682, 0.305, 0.700),
    ]:
        d.line([P(x1), P(y1), P(x2), P(y2)], fill=BG_BOT, width=max(2, int(S * 0.009)))

    img = Image.alpha_composite(img, layer)
    return img.convert('RGB')


def main():
    os.makedirs(os.path.join(ROOT, 'assets', 'icon'), exist_ok=True)
    master = draw_icon(1024)
    master_path = os.path.join(ROOT, 'assets', 'icon', 'icon-1024.png')
    master.save(master_path, 'PNG')
    print('master:', master_path)

    # iOS AppIcon 尺寸
    ios_dir = os.path.join(ROOT, 'ios', 'MyFinanceLedger', 'Images.xcassets', 'AppIcon.appiconset')
    os.makedirs(ios_dir, exist_ok=True)
    sizes = {
        'icon-20@2x.png': 40, 'icon-20@3x.png': 60,
        'icon-29@2x.png': 58, 'icon-29@3x.png': 87,
        'icon-40@2x.png': 80, 'icon-40@3x.png': 120,
        'icon-60@2x.png': 120, 'icon-60@3x.png': 180,
        'icon-1024.png': 1024,
    }
    for name, px in sizes.items():
        out = master.resize((px, px), Image.LANCZOS)
        out.save(os.path.join(ios_dir, name), 'PNG')
    print('iOS icons written:', len(sizes))

    # Android mipmap 图标（ic_launcher + round）
    android_res = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
    android_sizes = {
        'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96,
        'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192,
    }
    for folder, px in android_sizes.items():
        d = os.path.join(android_res, folder)
        os.makedirs(d, exist_ok=True)
        sq = master.resize((px, px), Image.LANCZOS)
        sq.save(os.path.join(d, 'ic_launcher.png'), 'PNG')
        # round: 圆形裁切
        from PIL import ImageDraw as ID
        rnd = sq.convert('RGBA')
        mask = Image.new('L', (px, px), 0)
        ID.Draw(mask).ellipse([0, 0, px - 1, px - 1], fill=255)
        rnd.putalpha(mask)
        rnd.save(os.path.join(d, 'ic_launcher_round.png'), 'PNG')
    print('Android icons written:', len(android_sizes))


if __name__ == '__main__':
    main()
