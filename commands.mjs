const actions = new Map(Object.entries({
  全身旋转: 'spin', 头部旋转: 'head', 行走: 'walk', 钻石剑跳劈: 'slash',
  扭腰: 'waist', 吃苹果: 'eat', 快速潜行: 'sneak', 旋转压缩: 'squash',
  坐姿点头: 'sit', 死亡: 'death', 复活: 'revive', 爆炸: 'explode',
}));
const help = '用法：/皮肤 玩家名 [动作]\n例如 /皮肤 Notch 扭腰\n动作：' + [...actions.keys()].join('、');

export function parseCommand(content) {
  const [command, player, title = '全身旋转', ...extra] = String(content || '')
    .replace(/^\s*<@!?\d+>\s*/, '').trim().split(/\s+/);
  if (!['皮肤', '/皮肤'].includes(command)) return null;
  if (!player || player === '帮助') return { text: help };
  if (!/^[A-Za-z0-9_]{1,16}$/.test(player)) return { text: '玩家名限 1–16 位英文字母、数字或下划线。' };
  if (extra.length || !actions.has(title)) return {text: help};
  return { player, motion: actions.get(title) };
}
