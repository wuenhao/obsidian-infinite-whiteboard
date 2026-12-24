import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const illustration = await readFile("assets/welcome/practice-doodle.jpg");
const photo = `<img src="data:image/jpeg;base64,${illustration.toString("base64")}" alt="一支铅笔与方格画板">`;

const drawings = {
  cursor: "M5 3l3 17 4-6 7-1Z M12 14l4 6",
  hand: "M11 19c-2-2-7-7-5-9 1-1 3 1 4 2V5c0-2 3-2 3 0v5-6c0-2 3-2 3 0v6-3c0-2 3-2 3 0v5c0 5-2 8-5 8Z",
  ball: "M4 20l1-5L16 4q2-2 4 1L9 17Z M14 6l4 4 M5 21h13",
  pen: "M3 21l5-13 8-3 4 4-3 8Z M3 21l8-8 M12 12l0 .2 M16 5l2-2 4 4-2 2",
  marker: "M4 17l2-6 9-8 5 5-9 9-6 1Z M13 6l5 5 M3 21l16-1",
  laser: "M12 3l2 6 6 2-6 2-2 7-2-7-6-2 6-2Z M20 3v4 M18 5h4",
  eraser: "M3 13l9-9q2-2 4 0l5 5q1 2-1 4l-7 7H9Z M9 8l9 9 M13 20h8",
  colors: "M9 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0 M21 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0 M15 18a4 4 0 1 0-8 0 4 4 0 0 0 8 0",
  undo: "M9 5L3 11l6 5 M3 11h11c6 0 8 8 1 9",
  redo: "M15 5l6 6-6 5 M21 11H10c-6 0-8 8-1 9",
  picture: "M3 3h18v18H3Z M4 17l5-5 4 4 4-5 4 5 M8 7v1",
  fit: "M9 3H3v6 M15 3h6v6 M3 15v6h6 M21 15v6h-6",
  fold: "M4 8l8 8 8-8",
  zoom: "M15 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M14 14l6 6 M6 9h6 M9 6v6",
  check: "M4 12l5 5L20 6",
  crop: "M7 3v14h14 M3 7h14v14",
  rotate: "M20 10A8 8 0 1 0 19 17 M20 4v6h-6",
  copy: "M9 9h12v12H9Z M15 5V3H3v12h2",
  lock: "M5 10h14v11H5Z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3",
  trash: "M3 6h18 M8 6V3h8v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7",
  align: "M4 3v18 M8 5h11v4H8Z M8 14h7v4H8Z",
  distribute: "M3 5v14 M21 5v14 M7 7h3v10H7Z M14 7h3v10h-3Z",
  mail: "M3 5h18v14H3Z M3 7l9 6 9-6",
  spark: "M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2Z",
  arrow: "M4 11q8 3 15 0 M13 5l7 6-7 7"
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${drawings[name]}" /></svg>`;
const tool = (name, title, text) => `<div class="tool"><i>${icon(name)}</i><div><strong>${title}</strong><p>${text}</p></div></div>`;
const panel = (id, height, html, tone = "") => ({ id, height, html, tone });
const pages = [
  panel("cover", 530, `
    <div class="eyebrow">贤思齐 · Obsidian 插件</div>
    <h1>无限白板<span>入门</span></h1>
    <p class="deck">把截图、笔记和灵感放在同一张白板上。</p>
    ${photo}
    <div class="flow"><span>放张图</span>${icon("arrow")}<span>写几笔</span>${icon("arrow")}<span>圈起来整理</span></div>
    <footer>↓ 往下看导览。滚轮或手形工具可移动画布。</footer>`),
  panel("tools", 650, `
    <h2>工具栏怎么用？</h2>
    <div class="tools">
      ${tool("cursor", "选择", "点选、套索或框选，再拖动。")}
      ${tool("hand", "移动画布", "拖动视野，保留内容的位置。")}
      ${tool("ball", "圆珠笔", "写小字、细线和提纲。")}
      ${tool("pen", "钢笔", "用压感写字、画草图。")}
      ${tool("marker", "荧光笔", "用半透明颜色划重点。")}
      ${tool("laser", "激光笔", "临时指示，笔迹自动消失。")}
      ${tool("eraser", "橡皮擦", "擦一段，或擦掉整笔。")}
      ${tool("colors", "颜色", "点色点换色，彩色按钮有更多颜色。")}
    </div>
    <aside>再点已选中的笔可打开设置，调粗细、透明度或压感。再点选择或橡皮，可切换操作方式。</aside>
    <footer>窄屏可以横滑笔具区 · ${icon("fold")} 收起或展开工具栏</footer>`, "blue"),
  panel("controls", 490, `
    <h2>顶部按钮与新功能</h2>
    <div class="tools compact">
      ${tool("undo", "撤销", "退回上一次编辑。")}
      ${tool("redo", "重做", "恢复刚撤销的编辑。")}
      ${tool("picture", "插入图片", "从设备选择图片。")}
      ${tool("fit", "适合内容", "拉远看整张白板。")}
      ${tool("spark", "停顿拉直", "画线/框/圆收笔停 0.5 秒自动规整。")}
      ${tool("copy", "高清导出", "PNG / PDF 支持 1×–3× 与仅选区。")}
    </div>
    <footer>${icon("check")} 左下角“已保存”连点五下导出诊断 · 命令面板可切换方格/点阵/横线/空白纸张</footer>`, "sage"),
  panel("selection", 550, `
    <h2>选中图片以后</h2>
    <div class="tools">
      ${tool("copy", "建立副本", "复制一份到旁边。")}
      ${tool("crop", "裁剪", "拖裁剪手柄，保留想看的区域。")}
      ${tool("rotate", "旋转", "拖旋转手柄转动图片。")}
      ${tool("lock", "锁定", "避免误移，再点可解锁。")}
      ${tool("picture", "打开图片", "查看原图。")}
      ${tool("trash", "删除", "从画板移除选中内容。")}
      ${tool("align", "对齐", "多选后贴齐边缘或中心。")}
      ${tool("distribute", "等距分布", "多选后均匀排开。")}
    </div>
    <footer>${icon("fit")} 拖选框的角可缩放。</footer>`, "sage"),
  panel("workflow", 520, `
    <h2>从一张截图开始</h2>
    <div class="steps">
      ${tool("picture", "插入或粘贴", "点顶部图片按钮。触屏可长按空白处尝试粘贴。")}
      ${tool("pen", "在图上批注", "用钢笔写一句，收笔停顿自动拉直箭头或圆圈。")}
      ${tool("distribute", "整理与导出", "多选图片支持网格式整理、对齐、分布与导出 PDF。")}
    </div>
    <aside>命令面板提供新建画布、纸张模板、导出 PNG/PDF、附件健康和完整备份恢复。同步时请带上 .assets 附件。</aside>`, "yellow"),
  panel("feedback", 400, `
    <h2>联系作者 & 反馈建议</h2>
    <div class="steps">
      ${tool("mail", "wuenhao@hotmail.com", "有想法、遇到卡顿或 Bug，随时发邮件告诉贤思齐。")}
      ${tool("spark", "反馈小贴士", "画板左下角“已保存”连点 5 下可复制诊断日志，一起发我定位更快。")}
    </div>
    <footer>设置 → Infinite Whiteboard 可随时重开本指南、切换纸张或一键复制邮箱。</footer>`, "sage"),
  panel("practice", 240, `
    <h2>轮到你了</h2>
    <p class="deck">在下方写一句，圈出重点，再试一下撤销。</p>`, "blue")
];

const css = `
*{box-sizing:border-box}html,body{margin:0;padding:0}
body{font-family:"Kaiti SC",STKaiti,KaiTi,serif;color:#242c34;font-size:22px;line-height:1.35}
article{position:relative;width:600px;padding:27px 34px;background:#fbf7e9;overflow:hidden;border:1px solid #ddd4c0;
background-image:radial-gradient(#c4b79980 .7px,transparent .7px);background-size:17px 17px}
article.blue{background-color:#f1f6f9}article.sage{background-color:#f2f6ed}article.yellow{background-color:#fff7e4}
h1,h2,p{margin:0}h1{font-size:70px;letter-spacing:3px;line-height:1.1;color:#202b37}h1 span{font-size:31px;margin-left:16px;color:#305c73;white-space:nowrap}
h2{font-size:42px;width:fit-content;position:relative;margin-bottom:20px;letter-spacing:1px;isolation:isolate}
h2:after{position:absolute;content:"";bottom:2px;left:-4px;right:-5px;height:12px;background:#efc96d99;transform:rotate(-1.7deg);border-radius:44% 38% 34% 37%;z-index:-1}
.eyebrow{font-size:17px;margin-bottom:9px;color:#485b68;letter-spacing:2px}.deck{font-size:24px;margin-top:9px}
img{display:block;width:345px;height:194px;object-fit:contain;object-position:center;margin:7px auto 1px;mix-blend-mode:multiply;border-radius:28% 21% 24% 28%}
.flow{display:flex;justify-content:center;align-items:center;gap:13px;font-size:23px;color:#254e64;white-space:nowrap}.flow span{padding:3px 10px;border-bottom:2px solid #c29641;transform:rotate(-2deg)}
svg{width:25px;height:25px;flex:none;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round;vertical-align:middle}
.tools{display:grid;grid-template-columns:1fr 1fr;gap:14px 17px}.tool{display:flex;align-items:flex-start;gap:10px;min-width:0}.tool i{flex:none;width:35px;height:35px;display:grid;place-items:center;background:#dae9ec;color:#245267;border-radius:42% 49% 37% 50%;transform:rotate(-5deg)}.tool:nth-child(even) i{background:#f3e1aa;color:#705520;transform:rotate(4deg)}
.tool strong{font-size:25px;font-weight:bold;color:#223c4b}.tool p{font-size:19px}.compact{gap:20px 17px}.steps{display:grid;gap:13px}.steps .tool p{font-size:21px}
aside{margin-top:16px;padding:9px 12px;background:#fffaf088;border-left:3px solid #c58e40;font-size:20px}
footer{font-size:18px;color:#354e5d;margin-top:13px;border-top:1px dashed #a59c84;padding-top:10px}
`;

const browser = await chromium.launch(process.env.UI_BROWSER === "chromium" ? {} : { channel: "chrome" });
try {
  const context = await browser.newContext({ viewport: { width: 600, height: 600 }, deviceScaleFactor: 1.5 });
  const page = await context.newPage();
  const art = [];
  for (const item of pages) {
    await page.setContent(`<html lang="zh-CN"><meta charset="utf-8"><style>${css}</style><article class="${item.tone}" style="height:${item.height}px">${item.html}</article></html>`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, image => image.decode()));
    });
    const overflow = await page.locator("article").evaluate(el => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth);
    if (overflow) throw new Error(`Content overflows the ${item.id} card`);
    const bytes = await page.locator("article").screenshot({ type: "jpeg", quality: 74 });
    art.push({ id: item.id, width: 600, height: item.height, hash: createHash("sha256").update(bytes).digest("hex").slice(0, 16), base64: bytes.toString("base64") });
  }
  art.push({ id: "doodle", width: 240, height: 180, hash: createHash("sha256").update(illustration).digest("hex").slice(0, 16), base64: illustration.toString("base64") });
  await mkdir("src/onboarding", { recursive: true });
  await writeFile("src/onboarding/guide-art.generated.ts", `// Generated by scripts/render-welcome-art.mjs.\nexport const GUIDE_ART = ${JSON.stringify(art, null, 2)};\n`);
  if (process.env.WELCOME_PREVIEW) await writeFile(process.env.WELCOME_PREVIEW, Buffer.from(art[0].base64, "base64"));
} finally {
  await browser.close();
}
