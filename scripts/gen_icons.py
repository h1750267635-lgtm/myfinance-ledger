# -*- coding: utf-8 -*-
"""生成「我的记账」图标全套尺寸（方案：暖橙渐变背景 + 一本带 ¥ 的账本 + 书签）
纯 PIL 程序化绘制，不依赖外部模型。
用法: python scripts/gen_icons.py
"""
import os, math
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 配色
BG_TOP = (255, 176, 64)       # #FFB040
BG_BOT = (243, 94, 40)        # #F35E28
COVER = (217, 66, 38)         # #D94226 封面（红橙）
COVER_LIGHT = (240, 106, 70)  # #F06A46
SPINE = (176, 48, 26)         # #B0301A 书脊
PAGES = (255, 246, 230)       # #FFF6E6 书页
PAGES_LINE = (228, 206, 170)  # 书页纹理线
GOLD = (255, 224, 150)        # #FFE096 ¥ 与描边
GOLD_DEEP = (245, 196, 96)    # 书脊饰带
RIBBON = (36, 166, 154)       # #24A69A 书签
RIBBON_LIGHT = (96, 214, 200)
SHADOW = (80, 26, 10)


def rounded_mask(size, radius):
    m = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def draw_icon(size=1024):
    # 2x 超采样后缩回，边缘更平滑
    S = size * 2
    img = Image.new('RGB', (S, S), BG_TOP)
    px = img.load()
    for y in range(S):
        t = y / (S - 1)
        c = tuple(int(BG_TOP[i] * (1 - t) + BG_BOT[i] * t) for i in range(3))
        for x in range(S):
            px[x, y] = c
    # 左上柔光
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([-S * 0.30, -S * 0.30, S * 0.72, S * 0.72], fill=(255, 255, 255, 34))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.09))
    img = Image.alpha_composite(img.convert('RGBA'), glow)

    def P(v):
        return int(v * S)

    def rline(d, pts, fill, width, cap=True):
        """粗线 + 圆头圆角"""
        w = int(width)
        d.line([(P(x), P(y)) for x, y in pts], fill=fill, width=w, joint='curve')
        if cap:
            r = w / 2.0
            for x, y in pts:
                d.ellipse([P(x) - r, P(y) - r, P(x) + r, P(y) + r], fill=fill)

    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    # ---------- 底下投下的柔和阴影 ----------
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle([P(0.150), P(0.205) + P(0.026), P(0.810), P(0.835) + P(0.026)],
                         radius=P(0.05), fill=(SHADOW[0], SHADOW[1], SHADOW[2], 120))
    sh = sh.filter(ImageFilter.GaussianBlur(P(0.018)))
    layer = Image.alpha_composite(layer, sh)
    d = ImageDraw.Draw(layer)

    # ---------- 书签（从书里垂出来） ----------
    rx0, rx1 = 0.602, 0.662
    rmid = (rx0 + rx1) / 2
    d.polygon([(P(rx0), P(0.52)), (P(rx1), P(0.52)), (P(rx1), P(0.862)),
               (P(rmid), P(0.900)), (P(rx0), P(0.862))], fill=RIBBON)
    d.rectangle([P(0.618), P(0.52), P(0.640), P(0.874)], fill=RIBBON_LIGHT)

    # ---------- 书页（右侧/底部露出一圈） ----------
    d.rounded_rectangle([P(0.196), P(0.208), P(0.808), P(0.828)], radius=P(0.040), fill=PAGES)
    # 书页纹理（底部 2 条、右侧 1 条）
    for yy in (0.800, 0.812):
        d.line([P(0.230), P(yy), P(0.790), P(yy)], fill=PAGES_LINE, width=P(0.007))
    d.line([P(0.790), P(0.240), P(0.790), P(0.800)], fill=PAGES_LINE, width=P(0.007))

    # ---------- 书脊（深色，左侧露出） ----------
    d.rounded_rectangle([P(0.150), P(0.185), P(0.270), P(0.800)], radius=P(0.045), fill=SPINE)
    # 书脊饰带（两条金色）
    for yy in (0.290, 0.520):
        d.rounded_rectangle([P(0.150), P(yy), P(0.222), P(yy + 0.034)], radius=P(0.010), fill=GOLD_DEEP)

    # ---------- 封面 ----------
    d.rounded_rectangle([P(0.212), P(0.185), P(0.778), P(0.800)], radius=P(0.045), fill=COVER)
    # 封面顶部高光
    hl = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(hl).rounded_rectangle([P(0.222), P(0.193), P(0.768), P(0.300)],
                                         radius=P(0.038), fill=(255, 255, 255, 26))
    layer = Image.alpha_composite(layer, hl)
    d = ImageDraw.Draw(layer)
    # 封面内描边（细金线）
    d.rounded_rectangle([P(0.243), P(0.214), P(0.747), P(0.772)], radius=P(0.032),
                        outline=(GOLD[0], GOLD[1], GOLD[2], 165), width=P(0.0075))

    # ---------- 封面上的 ¥ ----------
    cx = 0.495
    lw = 0.034
    rline(d, [(cx - 0.090, 0.325), (cx, 0.470)], GOLD, P(lw))
    rline(d, [(cx + 0.090, 0.325), (cx, 0.470)], GOLD, P(lw))
    rline(d, [(cx, 0.470), (cx, 0.655)], GOLD, P(lw))
    rline(d, [(cx - 0.084, 0.512), (cx + 0.084, 0.512)], GOLD, P(lw))
    rline(d, [(cx - 0.084, 0.575), (cx + 0.084, 0.575)], GOLD, P(lw))

    # ---------- 小星光（右上、左下） ----------
    def sparkle(px_, py_, r, color=(255, 250, 225, 235)):
        pts = []
        for i in range(8):
            ang = math.radians(i * 45 - 90)
            rr = r if i % 2 == 0 else r * 0.34
            pts.append((P(px_ + math.cos(ang) * rr), P(py_ + math.sin(ang) * rr)))
        d.polygon(pts, fill=color)

    sparkle(0.845, 0.225, 0.030)
    sparkle(0.900, 0.330, 0.017, (255, 250, 225, 190))
    sparkle(0.135, 0.150, 0.015, (255, 250, 225, 190))

    # 轻微倾斜，让图标更有活力
    layer = layer.rotate(-6, resample=Image.BICUBIC, center=(S / 2, S / 2))
    img = Image.alpha_composite(img, layer)
    return img.convert('RGB').resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(os.path.join(ROOT, 'assets', 'icon'), exist_ok=True)
    master = draw_icon(1024)
    master_path = os.path.join(ROOT, 'assets', 'icon', 'icon-1024.png')
    master.save(master_path, 'PNG')
    print('master:', master_path)

    # iOS AppIcon 尺寸（无 alpha、无圆角，系统自己裁）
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
        rnd = sq.convert('RGBA')
        mask = Image.new('L', (px, px), 0)
        ImageDraw.Draw(mask).ellipse([0, 0, px - 1, px - 1], fill=255)
        rnd.putalpha(mask)
        rnd.save(os.path.join(d, 'ic_launcher_round.png'), 'PNG')
    print('Android icons written:', len(android_sizes))


if __name__ == '__main__':
    main()
