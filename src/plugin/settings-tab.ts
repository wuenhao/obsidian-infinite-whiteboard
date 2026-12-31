import { App, Notice, Plugin, PluginSettingTab, Setting } from "obsidian";
import { setActiveLanguage, t } from "../i18n";
import { LanguageSetting, PaperDensity, PaperPattern, PaperTone, PluginSettings } from "../model/types";
import { FEEDBACK_EMAIL } from "../onboarding/guide-board";
import { applyPaperToneSelection, PAPER_DENSITY_ORDER, paperDensityLabel, PAPER_PATTERN_ORDER, paperPatternLabel, PAPER_TONES, paperToneLabel } from "../rendering/paper-background";

export interface SettingsTabHost extends Plugin {
  settings: PluginSettings;
  saveSettings(): Promise<void>;
  openWelcomeGuide(): void;
  createFreshWelcomeGuide(): Promise<void>;
  refreshOpenViews(): void;
  refreshOpenViewsLanguage?(): void;
  setLanguage?(language: LanguageSetting): Promise<void>;
  copyDiagnosticReport?(options?: { openIssue?: boolean }): Promise<void>;
}

export class InfiniteBoardSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: SettingsTabHost) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName(t("settings.title")).setHeading();

    new Setting(containerEl).setName(t("settings.langSection")).setHeading();
    new Setting(containerEl)
      .setName(t("settings.langName"))
      .setDesc(t("settings.langDesc"))
      .addDropdown(dropdown => dropdown
        .addOption("auto", t("settings.langAuto"))
        .addOption("zh", t("settings.langZh"))
        .addOption("en", t("settings.langEn"))
        .setValue(this.plugin.settings.language ?? "auto")
        .onChange(async value => {
          const next: LanguageSetting = value === "zh" || value === "en" ? value : "auto";
          if (this.plugin.setLanguage) {
            await this.plugin.setLanguage(next);
          } else {
            this.plugin.settings.language = next;
            setActiveLanguage(next);
            this.plugin.refreshOpenViewsLanguage?.();
            await this.plugin.saveSettings();
          }
          this.display();
        }));

    new Setting(containerEl).setName(t("settings.guideSection")).setHeading();
    new Setting(containerEl)
      .setName(t("settings.guideName"))
      .setDesc(t("settings.guideDesc"))
      .addButton(button => button
        .setButtonText(t("settings.guideBtn"))
        .setCta()
        .onClick(() => this.plugin.openWelcomeGuide()));

    new Setting(containerEl)
      .setName(t("settings.guideFreshName"))
      .setDesc(t("settings.guideFreshDesc"))
      .addButton(button => button
        .setButtonText(t("settings.guideFreshBtn"))
        .onClick(() => { void this.plugin.createFreshWelcomeGuide(); }));

    new Setting(containerEl).setName(t("settings.paperSection")).setHeading();
    new Setting(containerEl)
      .setName(t("settings.patternName"))
      .setDesc(t("settings.patternDesc"))
      .addDropdown(dropdown => {
        for (const key of PAPER_PATTERN_ORDER) dropdown.addOption(key, paperPatternLabel(key));
        dropdown.setValue(this.plugin.settings.paper.pattern).onChange(async value => {
          this.plugin.settings.paper.pattern = value as PaperPattern;
          await this.plugin.saveSettings();
          this.plugin.refreshOpenViews();
        });
      });

    new Setting(containerEl)
      .setName(t("settings.densityName"))
      .setDesc(t("settings.densityDesc"))
      .addDropdown(dropdown => {
        for (const key of PAPER_DENSITY_ORDER) dropdown.addOption(key, paperDensityLabel(key));
        dropdown.setValue(this.plugin.settings.paper.density ?? "standard").onChange(async value => {
          this.plugin.settings.paper.density = value as PaperDensity;
          await this.plugin.saveSettings();
          this.plugin.refreshOpenViews();
        });
      });

    new Setting(containerEl)
      .setName(t("settings.followDarkName"))
      .setDesc(t("settings.followDarkDesc"))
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
      .setName(t("settings.toneName"))
      .setDesc(t("settings.toneDesc"))
      .addDropdown(dropdown => {
        for (const key of Object.keys(PAPER_TONES) as PaperTone[]) dropdown.addOption(key, paperToneLabel(key));
        dropdown.setValue(this.plugin.settings.paper.tone).onChange(async value => {
          applyPaperToneSelection(this.plugin.settings.paper, value as PaperTone);
          await this.plugin.saveSettings();
          this.plugin.refreshOpenViews();
        });
      });

    new Setting(containerEl).setName(t("settings.assistSection")).setHeading();
    new Setting(containerEl)
      .setName(t("settings.holdName"))
      .setDesc(t("settings.holdDesc"))
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.holdToShape)
        .onChange(async value => {
          this.plugin.settings.holdToShape = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl).setName(t("settings.feedbackSection")).setHeading();
    new Setting(containerEl)
      .setName(t("settings.diagName"))
      .setDesc(t("settings.diagDesc"))
      .addButton(button => button
        .setButtonText(t("settings.diagCopyBtn"))
        .setCta()
        .onClick(() => { void this.plugin.copyDiagnosticReport?.(); }))
      .addButton(button => button
        .setButtonText(t("settings.diagIssueBtn"))
        .onClick(() => { void this.plugin.copyDiagnosticReport?.({ openIssue: true }); }));

    new Setting(containerEl)
      .setName(t("settings.feedbackName", { email: FEEDBACK_EMAIL }))
      .setDesc(t("settings.feedbackDesc"))
      .addButton(button => button
        .setButtonText(t("settings.copyEmailBtn"))
        .onClick(() => {
          void navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(
            () => new Notice(t("settings.emailCopied", { email: FEEDBACK_EMAIL }), 2800),
            () => new Notice(t("settings.emailManual", { email: FEEDBACK_EMAIL }), 4000)
          );
        }))
      .addButton(button => button
        .setButtonText(t("settings.sendEmailBtn"))
        .onClick(() => {
          const subject = encodeURIComponent(t("settings.emailSubject"));
          window.open(`mailto:${FEEDBACK_EMAIL}?subject=${subject}`);
        }));
  }
}
