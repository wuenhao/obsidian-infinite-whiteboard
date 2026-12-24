// Content of the handwritten feature guide. Edit THIS file for every release:
//   - set `new: true` on the items that are new in the release being shipped,
//   - clear the flag on items that shipped earlier,
//   - bump WELCOME_GUIDE_VERSION in src/onboarding/guide-board.ts so every user is notified once,
//   - run `npm run guide:build` to re-write the pen strokes.
// Only simplified Chinese characters covered by hanzi-writer-data, ASCII and the
// punctuation handled by scripts/build-handwritten-guide.mjs may be used.

export const GUIDE_CONTENT = {
  title: "无限白板",
  subtitle: "手写功能介绍",
  legend: "表示本版新增",
  sections: [
    {
      icon: "pen",
      title: "书写与画笔",
      items: [
        { icon: "ball", title: "圆珠笔", text: "写小字、画细线、列提纲。" },
        { icon: "pen", title: "钢笔", text: "支持压感，写字有轻重，画草图更自然。" },
        { icon: "marker", title: "荧光笔", text: "半透明划重点，不会盖住下面的字。" },
        { icon: "laser", title: "激光笔", text: "临时指示，笔迹过几秒自动消失。" },
        { icon: "eraser", title: "橡皮擦", text: "可以擦一小段，也可以整笔擦掉。" },
        { icon: "colors", title: "颜色与笔刷", text: "点色点换色，再点一次选中的笔调粗细、透明度。" },
        { icon: "spark", title: "停顿自动拉直", text: "画线、箭头、圆或方框，笔尖停半秒自动变规整。", new: true }
      ]
    },
    {
      icon: "hand",
      title: "画布与选择",
      items: [
        { icon: "hand", title: "无限画布", text: "双指或滚轮移动缩放，左下角缩放胶囊一点即达。", new: true },
        { icon: "fit", title: "适合内容", text: "一键拉远，看到整张白板。" },
        { icon: "undo", title: "撤销与重做", text: "每次编辑都能退回，也能恢复。" },
        { icon: "cursor", title: "选择", text: "点选、套索或框选，再拖动、缩放。" },
        { icon: "align", title: "对齐与等距", text: "多选后贴齐边缘，或者均匀排开。" },
        { icon: "grid", title: "网格式整理", text: "选中一堆图片，一键排成整齐的网格。", new: true }
      ]
    },
    {
      icon: "picture",
      title: "图片与纸张",
      items: [
        { icon: "picture", title: "插入图片", text: "点按钮、粘贴或直接拖进来。" },
        { icon: "crop", title: "裁剪与旋转", text: "选中图片后拖手柄，还能锁定防止误移。" },
        { icon: "paper", title: "纸张背景", text: "方格、点阵、横线、空白，加三种底色，随时切换。", new: true },
        { icon: "menu", title: "画板与纸张菜单", text: "右上角新菜单，纸张、导出、备份都在这里。", new: true }
      ]
    },
    {
      icon: "download",
      title: "导出、备份与同步",
      items: [
        { icon: "download", title: "导出 PNG 和 PDF", text: "可选范围、清晰度和背景，大图也不会糊。", new: true },
        { icon: "shield", title: "完整备份与恢复", text: "连图片一起备份，恢复成新画板，不覆盖原件。" },
        { icon: "sync", title: "多端同步保护", text: "同步冲突时保留两份，你的笔迹不会被悄悄盖掉。" },
        { icon: "repair", title: "损坏画板安全修复", text: "打不开的老画板可以另存修复副本，原文件不动。", new: true },
        { icon: "trash", title: "附件健康检查", text: "清理没用到的图片，先进回收站，随时找回。", new: true },
        { icon: "speed", title: "更快更稳", text: "大画板打开、缩放和保存都更流畅。", new: true }
      ]
    }
  ],
  practice: {
    title: "试试手写",
    text: "在下面的框里写几个字、画个圈，再点撤销试试。"
  },
  contact: {
    title: "联系我",
    lines: [
      "有想法、遇到卡顿或者 Bug，",
      "欢迎发邮件告诉我："
    ],
    email: "wuenhao@hotmail.com",
    tip: "附上设备型号和操作步骤，我会更快帮你定位。",
    signature: "— 贤思齐"
  }
};
