import { App, Notice, Plugin, PluginSettingTab, Setting } from "obsidian";
import { PaperDensity, PaperPattern, PaperTone, PluginSettings } from "../model/types";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";
import { applyPaperToneSelection, PAPER_DENSITIES, PAPER_PATTERNS, PAPER_TONES } from "../rendering/paper-background";

export interface SettingsTabHost extends Plugin {
  settings: PluginSettings;
  saveSettings(): Promise<void>;
  openWelcomeGuide(): void;
  createFreshWelcomeGuide(): Promise<void>;
  refreshOpenViews(): void;
}

export class InfiniteBoardSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: SettingsTabHost) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "无限白板 · Infinite Whiteboard" });

    containerEl.createEl("h3", { text: "使用指南" });
    new Setting(containerEl)
      .setName("手写功能介绍画板")
      .setDesc("随时打开手写风格的功能导览画板，直接在底部练习区试用钢笔、荧光笔和橡皮。")
      .addButton(button => button
        .setButtonText("打开介绍画板")
        .setCta()
        .onClick(() => this.plugin.openWelcomeGuide()));

    new Setting(containerEl)
      .setName("生成新版入门画板")
      .setDesc("若你已有旧版入门画板，可另行生成一份带最新功能说明与反馈卡的副本（不会覆盖旧版）。")
      .addButton(button => button
        .setButtonText("生成新版副本")
        .onClick(() => { void this.plugin.createFreshWelcomeGuide(); }));

    containerEl.createEl("h3", { text: "画布外观（纸张模板）" });
    new Setting(containerEl)
      .setName("纸张纹路")
      .setDesc("切换方格、点阵、横线或空白纸张（仅影响本机显示偏好，不修改画板文件格式）。")
      .addDropdown(dropdown => {
        for (const [key, label] of Object.entries(PAPER_PATTERNS)) dropdown.addOption(key, label);
        dropdown.setValue(this.plugin.settings.paper.pattern).onChange(async value => {
          this.plugin.settings.paper.pattern = value as PaperPattern;
          await this.plugin.saveSettings();
          this.plugin.refreshOpenViews();
        });
      });

    new Setting(containerEl)
      .setName("纸张间距")
      .setDesc("调整方格、点阵与横线的疏密，匹配你的日常字号习惯。")
      .addDropdown(dropdown => {
        for (const [key, meta] of Object.entries(PAPER_DENSITIES)) dropdown.addOption(key, meta.label);
        dropdown.setValue(this.plugin.settings.paper.density ?? "standard").onChange(async value => {
          this.plugin.settings.paper.density = value as PaperDensity;
          await this.plugin.saveSettings();
          this.plugin.refreshOpenViews();
        });
      });

    new Setting(containerEl)
      .setName("跟随 Obsidian 深色外观")
      .setDesc("开启后，Obsidian 切换至深色主题时自动切换深色护眼壁纸，并自动反色显示黑色笔迹（不修改原笔记）。")
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.paper.followObsidianTheme !== false)
        .onChange(async value => {
          this.plugin.settings.paper.followObsidianTheme = value;
          if (value && PAPER_TONES[this.plugin.settings.paper.tone]?.isDark) {
            this.plugin.settings.paper.darkTone = this.plugin.settings.paper.tone as "dark" | "midnight";
            this.plugin.settings.paper.tone = "classic";
          }
          await this.plugin.saveSettings();
          this.plugin.refreshOpenViews();
        }));

    new Setting(containerEl)
      .setName("壁纸颜色")
      .setDesc("可选 3 种浅色纸张与 2 种深色壁纸；深色壁纸下黑色笔迹与文字仅在显示层反色，不改动原画板文件。")
      .addDropdown(dropdown => {
        for (const [key, meta] of Object.entries(PAPER_TONES)) dropdown.addOption(key, meta.label);
        dropdown.setValue(this.plugin.settings.paper.tone).onChange(async value => {
          applyPaperToneSelection(this.plugin.settings.paper, value as PaperTone);
          await this.plugin.saveSettings();
          this.plugin.refreshOpenViews();
        });
      });

    containerEl.createEl("h3", { text: "智能辅助" });
    new Setting(containerEl)
      .setName("手写停顿自动拉直（Hold-to-Shape）")
      .setDesc("画直线、箭头、矩形或圆时，收笔前原地停顿约 0.5 秒自动规整图形；生成普通笔迹，完全兼容旧版本。")
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.holdToShape)
        .onChange(async value => {
          this.plugin.settings.holdToShape = value;
          await this.plugin.saveSettings();
        }));

    containerEl.createEl("h3", { text: "反馈与联系作者" });
    new Setting(containerEl)
      .setName(`联系邮箱：${FEEDBACK_EMAIL}`)
      .setDesc("使用中有任何建议、Bug 或功能想法，欢迎直接发邮件给贤思齐。反馈问题时可在画板右上角“已保存”连续点击 5 下导出诊断日志。")
      .addButton(button => button
        .setButtonText("复制邮箱")
        .onClick(() => {
          void navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(
            () => new Notice(`已复制邮箱：${FEEDBACK_EMAIL}`, 2800),
            () => new Notice(`请手动复制邮箱：${FEEDBACK_EMAIL}`, 4000)
          );
        }))
      .addButton(button => button
        .setButtonText("发送邮件")
        .onClick(() => {
          const subject = encodeURIComponent("Infinite Whiteboard 意见反馈");
          window.open(`mailto:${FEEDBACK_EMAIL}?subject=${subject}`);
        }));
  }
}
