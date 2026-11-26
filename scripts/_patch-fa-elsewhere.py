# -*- coding: utf-8 -*-
"""休赛期转会中心：自由球员追踪加第三栏「已签约他队」。
锚点唯一断言 + 先备份，与历次门户补丁同 SOP。"""
import io, os, shutil

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(BASE, 'index.html')
BAK = P + '.bak-pre-fa-elsewhere'

html = io.open(P, encoding='utf-8').read()
shutil.copy(P, BAK)

# 1) 总览卡副标题：回流 + 签约他队 都展示
old_sub = "'其中回流 ' + fa.reSigned.length + ' 人'"
new_sub = "'回流 ' + fa.reSigned.length + ' · 签约他队 ' + (fa.signedElsewhere || []).length + ' 人'"
assert html.count(old_sub) == 1, '总览卡锚点不唯一: %d' % html.count(old_sub)
html = html.replace(old_sub, new_sub)
print('  [OK] 总览卡副标题')

# 2) FA 网格插入第三栏（放在「待签约」与「已回流」之间）
anchor = '''                        <div class="dashboard-card">
                            <h3 style="margin-bottom:10px;color:#22c55e;">🏠 已回流（${fa.reSigned.length} 人）</h3>'''
assert html.count(anchor) == 1, '已回流卡片锚点不唯一: %d' % html.count(anchor)

card = '''                        <div class="dashboard-card">
                            <h3 style="margin-bottom:10px;color:#60a5fa;">🚀 已签约他队（${(fa.signedElsewhere || []).length} 人）</h3>
                            ${(fa.signedElsewhere || []).length ? fa.signedElsewhere.map(p => `
                                <div class="os-row">
                                    <div class="os-main">
                                        <div class="os-name">${p.name}${p.posCn ? ` <span style="font-size:0.75rem;color:var(--text-muted);font-weight:400;">${p.posCn}</span>` : ''}</div>
                                        <div class="os-desc">${p.note || ''}</div>
                                    </div>
                                </div>`).join('') : '<p class="dc-stats">暂无。宣布自由球员后与其他球队签约的球员会移入此列。</p>'}
                        </div>
'''
html = html.replace(anchor, card + anchor)
print('  [OK] 已签约他队卡片')

io.open(P, 'w', encoding='utf-8', newline='').write(html)
print('写入 %s (%d bytes)' % (P, len(html.encode('utf-8'))))
