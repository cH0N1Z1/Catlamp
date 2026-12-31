// 这里改常用设置。保留英文引号和逗号，保存后刷新网页。
// 时间用 24 小时制，支持半小时，例如 6.5 代表 06:30。
export const sunrise = 6;
export const sunset = 18;
export const tagChoices = ['自习室', '睡觉房', '挂机房', '聊天室'];

// message 是双击该模型时的小提示，留空就不显示。
// 模型文件放在 public/models 里。不写配置也会按文件名出现在布置菜单。
// size 控制最长的一边。小屋地板为 12 × 10 格。改尺寸后请重启服务。
export const models = {
  'tea-cart.glb': { name: '薄荷茶车', size: 1.5, message: '茶泡好了，喝口水再继续吧。' },
};
