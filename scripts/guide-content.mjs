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
  legend: "表示对比线上版新增",
  sections: [
    {
      icon: "pen",
      title: "书写与画笔",
      items: [
        { icon: "pen", title: "书法笔锋与防抖", text: "钢笔圆珠笔保角防抖、速度出锋，面板实时预览。", new: true },
        { icon: "ball", title: "圆珠笔与钢笔", text: "圆珠笔适合工整小字，钢笔支持压感轻重变化。" },
        { icon: "marker", title: "荧光笔与激光笔", text: "荧光笔半透明划重点，激光笔几秒自动消失。" },
        { icon: "eraser", title: "橡皮擦", text: "可局部擦除或整笔擦掉，支持一键撤销。" },
        { icon: "colors", title: "颜色与常用笔刷", text: "笔刷面板可收藏六支常用笔，支持自定义颜色。", new: true },
        { icon: "spark", title: "停顿自动拉直", text: "画线、箭头、圆或方框，停半秒自动规整。", new: true }
      ]
    },
    {
      icon: "hand",
      title: "画布、纸张与视图",
      items: [
        { icon: "paper", title: "独立纸张与深色壁纸", text: "顶栏独立入口，五色壁纸三档间距，点阵清晰可随深色反色。", new: true },
        { icon: "fit", title: "整档缩放与锚定地图", text: "缩放加减吸附整档，小地图钉住内容拖移不飘。", new: true },
        { icon: "menu", title: "多端自适应与手机阅读", text: "支持中英文跟随系统，手机端极简阅读一键轻批注。", new: true },
        { icon: "menu", title: "右键与菜单快捷新建", text: "文件列表右键文件夹，或画板设置一键新建。", new: true },
        { icon: "cursor", title: "文字字号与精简浮窗", text: "单选多选统一调字号，单弧旋转与分组弹层。", new: true },
        { icon: "align", title: "选择、组合与对齐", text: "支持批量改样式、组合解组、对齐分布与网格整理。", new: true }
      ]
    },
    {
      icon: "picture",
      title: "图文、流程图与笔记",
      items: [
        { icon: "grid", title: "独立图形条与流程图", text: "顶栏独立图形条可停靠，八种图形与四向延伸连线。", new: true },
        { icon: "menu", title: "文字、便利贴与双链卡片", text: "顶栏加号插入便利贴、文字框与笔记卡片，双击编辑。", new: true },
        { icon: "crop", title: "插入图片与裁剪锁定", text: "支持拖入粘贴图片，可裁剪、旋转或锁定防误移。" },
        { icon: "picture", title: "笔记内嵌实时预览", text: "在笔记中输入双链嵌入画板，随深浅主题实时预览。", new: true }
      ]
    },
    {
      icon: "download",
      title: "导出、备份与同步",
      items: [
        { icon: "download", title: "导出 PNG 和 PDF", text: "可自选仓库或本机文件夹，跟随屏幕壁纸高清导出。", new: true },
        { icon: "spark", title: "复制选区为高清图", text: "选中工具条一键复制，直接粘贴到聊天或笔记。", new: true },
        { icon: "shield", title: "备份、修复与同步保护", text: "冲突留双份，完整备份、修复与全插件诊断日志。", new: true }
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
    email: "wuxiansiqi@gmail.com",
    tip: "附上设备型号和操作步骤，我会更快帮你定位。",
    signature: "— 贤思齐"
  }
};

export const GUIDE_CONTENT_EN = {
  title: "Infinite Board",
  subtitle: "Handwritten Guide",
  legend: "New since 0.4.84",
  versionPrefix: "Version",
  sections: [
    {
      icon: "pen",
      title: "Writing & Brushes",
      items: [
        { icon: "pen", title: "Calligraphy & Stabilizer", text: "Corner-safe smoothing and speed taper with live preview.", new: true },
        { icon: "ball", title: "Ballpoint & Fountain Pen", text: "Ballpoint for neat notes, fountain pen with pressure." },
        { icon: "marker", title: "Highlighter & Laser", text: "Translucent marker and fading laser pointer." },
        { icon: "eraser", title: "Eraser", text: "Partial or full-stroke erase with instant undo." },
        { icon: "colors", title: "Colors & Favorites", text: "Save up to six favorite brushes and custom colors.", new: true },
        { icon: "spark", title: "Hold to Straighten", text: "Pause briefly to snap lines, arrows, boxes & circles.", new: true }
      ]
    },
    {
      icon: "hand",
      title: "Canvas, Paper & Views",
      items: [
        { icon: "paper", title: "Paper & Dark Wallpaper", text: "5 tones, 3 densities, crisp dots, auto dark ink invert.", new: true },
        { icon: "fit", title: "Zoom Steps & Minimap", text: "Preset zoom stops, fit button, anchored minimap.", new: true },
        { icon: "menu", title: "Bilingual & Phone Reader", text: "ZH/EN auto, scaled bars, minimal phone quick markup.", new: true },
        { icon: "menu", title: "Quick New Board", text: "Right-click any folder or use Board Settings.", new: true },
        { icon: "cursor", title: "Font Size & Clean Popovers", text: "Unified font sizing, arc rotate & crisp menus.", new: true },
        { icon: "align", title: "Select, Group & Align", text: "Batch restyle, group, align, distribute & grid.", new: true }
      ]
    },
    {
      icon: "picture",
      title: "Media, Diagrams & Notes",
      items: [
        { icon: "grid", title: "Dockable Shape Palette", text: "8 flowchart/arch shapes with quick-add arrows.", new: true },
        { icon: "menu", title: "Sticky Notes & Cards", text: "Insert stickies, text & linked notes; double-tap to edit.", new: true },
        { icon: "crop", title: "Images, Crop & Lock", text: "Drop or paste images, crop, rotate or lock." },
        { icon: "picture", title: "Live Note Embeds", text: "Embed boards in notes with theme-aware preview.", new: true }
      ]
    },
    {
      icon: "download",
      title: "Export, Backup & Sync",
      items: [
        { icon: "download", title: "Export PNG & PDF", text: "Pick vault or local folder; matches screen wallpaper.", new: true },
        { icon: "spark", title: "Copy as HD Image", text: "Copy selection straight to chat or notes.", new: true },
        { icon: "shield", title: "Backup & Sync Protection", text: "Conflict copies, full backup, repair & diagnostics.", new: true }
      ]
    }
  ],
  practice: {
    title: "Try Writing",
    text: "Write a word or draw a circle below, then try Undo."
  },
  contact: {
    title: "Contact Me",
    lines: [
      "Ideas, lag, or bugs?",
      "Drop me an email anytime:"
    ],
    email: "wuxiansiqi@gmail.com",
    tip: "Include your device model and steps so I can help faster.",
    signature: "— Xiansiqi"
  }
};
