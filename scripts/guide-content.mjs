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
        { icon: "colors", title: "颜色与常用笔刷", text: "笔刷面板可收藏最多六支常用笔，一键切换。" },
        { icon: "spark", title: "停顿自动拉直", text: "画线、箭头、圆或方框，笔尖停半秒自动变规整。" }
      ]
    },
    {
      icon: "hand",
      title: "画布与选择",
      items: [
        { icon: "hand", title: "无限画布", text: "双指或滚轮移动缩放，左下角缩放胶囊一点即达。" },
        { icon: "paper", title: "迷你地图与书签", text: "点缩放胶囊右侧地图图标，可保存区域书签一键跳转。" },
        { icon: "fit", title: "适合内容", text: "一键拉远，看到整张白板。" },
        { icon: "undo", title: "撤销与重做", text: "每次编辑都能退回，也能恢复。" },
        { icon: "cursor", title: "选择与批量改样式", text: "选中笔迹后可直接批量改颜色和粗细。" },
        { icon: "grid", title: "图文一键组合", text: "多选图片和笔迹可组合或解组，拖动不再散架。" },
        { icon: "align", title: "对齐、分布与网格整理", text: "多选图片贴齐边缘、均匀排开或排成网格。" }
      ]
    },
    {
      icon: "picture",
      title: "图文、笔记与纸张",
      items: [
        { icon: "pen", title: "文字与便利贴", text: "点顶栏加号插入文字或彩色便利贴，双击随时修改。", new: true },
        { icon: "menu", title: "笔记双链卡片", text: "把仓库里的笔记做成卡片放上白板，双击直接打开。", new: true },
        { icon: "grid", title: "图形与智能箭头", text: "插入方框、圆、菱形和箭头，拖动卡片连线自动跟随。", new: true },
        { icon: "picture", title: "插入图片", text: "点加号菜单、粘贴或直接拖进来。" },
        { icon: "crop", title: "裁剪与旋转", text: "选中图片后拖手柄，还能锁定防止误移。" },
        { icon: "paper", title: "纸张背景与菜单", text: "右上角菜单支持方格、点阵、横线、空白与三种底色。" },
        { icon: "menu", title: "笔记内嵌预览", text: "在笔记中输入双链嵌入画板文件即可预览缩略图。" }
      ]
    },
    {
      icon: "download",
      title: "导出、备份与同步",
      items: [
        { icon: "download", title: "导出 PNG 和 PDF", text: "可选范围、清晰度和纸张背景，离屏图片也会自动导出。" },
        { icon: "spark", title: "复制选区为图片", text: "选中工具条一键复制为高清图，直接粘贴到聊天或笔记。" },
        { icon: "shield", title: "完整备份与恢复", text: "连图片一起备份，恢复成新画板，不覆盖原件。" },
        { icon: "sync", title: "多端同步保护", text: "同步冲突时保留两份，你的笔迹不会被悄悄盖掉。" },
        { icon: "repair", title: "损坏画板安全修复", text: "打不开的老画板可以另存修复副本，原文件不动。" },
        { icon: "trash", title: "附件健康检查", text: "清理没用到的图片，先进回收站，随时找回。" }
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
