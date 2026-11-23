# -*- coding: utf-8 -*-
"""门户补丁：导航栏新增「游戏 · 像素球场」入口（本地游戏 index.html）
锚点唯一匹配 + assert 计数，改前自动备份。用法: python scripts\_patch_add_game_nav.py
"""
import io, shutil, sys, time

ROOT = r'D:\baseball'
INDEX = ROOT + r'\index.html'
BAK = INDEX + '.bak-pre-game-nav'

with io.open(INDEX, encoding='utf-8') as f:
    src = f.read()

# ---- 1. 备份 ----
shutil.copyfile(INDEX, BAK)
print('backup ->', BAK)

# ---- 2. HTML：在 休赛期组 之后、</nav> 之前插入「游戏」组 ----
anchor_html = ('                    <a class="nav-item" data-page="offseason">\n'
               '                        <span class="nav-icon">\u26be</span> \u8f6c\u4f1a\u4e2d\u5fc3\n'
               '                    </a>\n'
               '                </div>\n'
               '            </nav>')
assert src.count(anchor_html) == 1, 'nav HTML anchor count != 1: %d' % src.count(anchor_html)
new_group = ('                    <a class="nav-item" data-page="offseason">\n'
             '                        <span class="nav-icon">\u26be</span> \u8f6c\u4f1a\u4e2d\u5fc3\n'
             '                    </a>\n'
             '                </div>\n'
             '\n'
             '                <div class="nav-group">\n'
             '                    <div class="nav-group-title">\u6e38\u620f</div>\n'
             '                    <a class="nav-item" href="game/" target="_blank" rel="noopener">\n'
             '                        <span class="nav-icon">\U0001f3ae</span> \u50cf\u7d20\u7403\u573a\n'
             '                        <span style="font-size:.62rem;opacity:.6;margin-left:4px">M1 \u6253\u51fb\u7ec3\u4e60</span>\n'
             '                    </a>\n'
             '                </div>\n'
             '            </nav>')
src = src.replace(anchor_html, new_group, 1)

# ---- 3. JS：nav-item 点击绑定跳过无 data-page 的链接（否则游戏入口被 preventDefault 劫持）----
anchor_js = "$$('.nav-item').forEach(el => {\n            el.addEventListener('click', e => {\n                e.preventDefault();\n                setPage(el.dataset.page);\n            });\n        });"
assert src.count(anchor_js) == 1, 'nav JS anchor count != 1: %d' % src.count(anchor_js)
new_js = "$$('.nav-item').forEach(el => {\n            if (!el.dataset.page) return; // 外部链接（如像素球场）走默认跳转\n            el.addEventListener('click', e => {\n                e.preventDefault();\n                setPage(el.dataset.page);\n            });\n        });"
src = src.replace(anchor_js, new_js, 1)

# ---- 4. setPage 的 active 高亮对无 data-page 项天然安全（el.dataset.page === page 恒 false）----

with io.open(INDEX, 'w', encoding='utf-8') as f:
    f.write(src)
print('patched OK, bytes:', len(src.encode('utf-8')))
