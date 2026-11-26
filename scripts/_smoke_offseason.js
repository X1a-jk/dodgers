// 冒烟：休赛期转会中心页 v2（细致版）
// 断言全部数据驱动（从 offseason.json / offseason-news.json 计算期望），禁止硬编码人数/条数
const fs = require('fs');
const html = fs.readFileSync('D:/baseball/index.html', 'utf8');
const m = html.match(/<script[^>]*>([\s\S]*?)<\/script>/g);
let code = '';
for (const block of m) {
  const body = block.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
  if (body.includes('renderOffseasonPage')) code = body;
}
if (!code) { console.error('SMOKE_FAIL: 找不到含 renderOffseasonPage 的 script 块'); process.exit(1); }

let captured = '';
const contentStub = { set innerHTML(v) { captured = v; }, get innerHTML() { return captured; } };
const stubMap = {};
const elStub = (key) => (stubMap[key] = stubMap[key] || { textContent: '', innerHTML: '', disabled: false, onclick: null, value: '', style: {}, dataset: {}, classList: { toggle(){}, add(){}, remove(){} } });
global.$ = sel => (sel === '#content' ? contentStub : elStub(sel));
global.$$ = () => [];
global.document = {
  getElementById: id => elStub('#' + id),
  querySelector: sel => (sel === '#content' ? contentStub : elStub(sel)),
  querySelectorAll: () => [], addEventListener: () => {},
  createElement: () => ({ style: {}, classList: { add(){}, toggle(){} }, appendChild(){}, setAttribute(){}, parentNode: { insertBefore(){} } }),
  getElementsByTagName: () => [{ parentNode: { insertBefore(){} } }],
  body: { classList: { add(){} } }, activeElement: null,
};
global.window = global; global.open = () => {};
global.localStorage = { getItem: () => null, setItem: () => {} };
global.location = { hash: '' };

const osData = JSON.parse(fs.readFileSync('D:/baseball/data/offseason.json', 'utf8'));
const newsData = JSON.parse(fs.readFileSync('D:/baseball/data/offseason-news.json', 'utf8'));
global.fetch = url => {
  if (url.includes('offseason-news')) return Promise.resolve({ ok: true, json: () => Promise.resolve(newsData) });
  return Promise.resolve({ ok: true, json: () => Promise.resolve(osData) });
};
global.marked = { parse: s => s };

let fails = 0;
const check = (label, cond) => { console.log((cond ? '[OK] ' : '[FAIL] ') + label); if (!cond) fails++; };
const rows = htmlStr => (htmlStr.match(/class="os-row"/g) || []).length;

(async () => {
  try {
    eval(code);
    await renderOffseasonPage();

    const moves = osData.dodgers.moves || [];
    const fa = osData.fa || { pending: [], reSigned: [], signedElsewhere: [] };
    const r40 = osData.dodgers.roster40 || { count: 0, added: [], removed: [] };
    const lg = (osData.league || {}).signings || [];
    const newsItems = (newsData.items || []).filter(x => x.player !== '示例条目');

    check('六板块标题齐全（中文名）', ['冬市总览', '转会流水台', '全联盟重磅动向', '自由球员追踪', '流言雷达', '40 人名单守望'].every(t => captured.includes(t)));
    check(`总览卡显示 ${r40.count} / 40`, captured.includes(r40.count + ' / 40'));
    check('无加载失败提示', !captured.includes('休赛期数据加载失败'));

    // 时间轴
    check('休赛期时间轴存在（冬季会议）', captured.includes('冬季会议'));
    check('时间轴含 6 个节点', (captured.match(/os-tl-item/g) || []).length === 6);

    // 流水台：日期分组 + 中文摘要
    const feed = (stubMap['#os-feed'] || {}).innerHTML || '';
    check(`流水台渲染全部 ${moves.length} 条`, rows(feed) === moves.length);
    const uniqDates = new Set(moves.map(x => x.date)).size;
    check(`日期分组存在（${uniqDates} 个日期组）`, (feed.match(/os-date-group/g) || []).length === uniqDates);
    const faMove = moves.find(x => x.type === 'declared_fa');
    check('中文摘要（选择成为自由球员）', !faMove || feed.includes('选择成为自由球员'));
    const milbMove = moves.find(x => x.type === 'signed_milb');
    check('中文摘要（小联盟合约签下）', !milbMove || (feed.includes('小联盟合约签下') && feed.includes(milbMove.name)));
    check('位置标签（投/手）', feed.includes('投') && feed.includes('手'));
    check('筛选 chips 含名单操作', captured.includes('名单操作'));

    // 搜索：取流水台里真实存在的一个名字，断言过滤条数与前端逻辑一致
    const q = (moves[0].name || '').split(' ').pop().toLowerCase();
    const expectQ = moves.filter(x => (x.name || '').toLowerCase().includes(q)).length;
    osSetQuery(q);
    const feed2 = (stubMap['#os-feed'] || {}).innerHTML || '';
    check(`搜索 ${q} 剩 ${expectQ} 条`, rows(feed2) === expectQ);
    osSetQuery('');
    check(`清空搜索恢复 ${moves.length} 条`, rows((stubMap['#os-feed'] || {}).innerHTML || '') === moves.length);

    // 筛选：按数据里实际类型分布断言
    const milbCnt = moves.filter(x => x.type === 'signed_milb').length;
    osSetFilter('signed_milb', null);
    const feed3 = (stubMap['#os-feed'] || {}).innerHTML || '';
    check(`筛选小联盟签约剩 ${milbCnt} 条`, rows(feed3) === milbCnt);
    osSetFilter('all', null);
    check('恢复全部筛选', rows((stubMap['#os-feed'] || {}).innerHTML || '') === moves.length);

    // 全联盟重磅：数据驱动抽第一条验证渲染
    if (lg.length) {
      check('全联盟首条渲染', captured.includes(lg[0].name.split(' / ')[0]));
      const merged = lg.find(x => (x.name || '').includes(' / '));
      check('全联盟交易合并（多人）', !merged || captured.includes(merged.name));
    }

    // FA 追踪三栏
    check(`待签约 ${fa.pending.length} 人`, captured.includes(`待签约（${fa.pending.length} 人）`));
    check(`已签约他队 ${(fa.signedElsewhere || []).length} 人`, captured.includes(`已签约他队（${(fa.signedElsewhere || []).length} 人）`));
    for (const p of (fa.signedElsewhere || [])) {
      check(`签约他队渲染 ${p.name}`, captured.includes(p.name));
    }
    check(`已回流 ${fa.reSigned.length} 人`, captured.includes(`已回流（${fa.reSigned.length} 人）`));
    const pendBat = fa.pending.find(p => (p.stats || '').includes('打击率'));
    if (pendBat) check(`${pendBat.name} 用打击数据（非 ERA）`, captured.includes(pendBat.stats));
    const pendPit = fa.pending.find(p => (p.stats || '').includes('ERA'));
    if (pendPit) check(`${pendPit.name} 投手数据`, captured.includes(pendPit.stats));

    // 流言
    if (newsItems.length) {
      check('流言条目渲染', captured.includes(newsItems[0].text.slice(0, 12)));
    }
    check('流言示例条目被过滤', !captured.includes('示例条目'));

    // 40 人守望
    check('40 人进度条存在', captured.includes('os-progress-bar'));
    check(`剩余名额提示（${40 - r40.count}）`, captured.includes(`剩余 ${40 - r40.count} 个名额`));
    check('40 人新增红绿标渲染数与数据一致', (captured.match(/os-man del/g) || []).length === (r40.removed || []).length && (captured.match(/os-man add/g) || []).length === (r40.added || []).length);

    console.log(fails === 0 ? 'SMOKE_OK' : 'SMOKE_FAIL');
    process.exit(fails === 0 ? 0 : 1);
  } catch (e) { console.error('SMOKE_FAIL:', e.stack || e); process.exit(1); }
})();
