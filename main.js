'use strict';

const {
  Modal,
  Notice,
  Platform,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  getLanguage,
  normalizePath,
  setIcon,
} = require('obsidian');

const DATE_MS = 24 * 60 * 60 * 1000;
const SUPPORTED_LOCALES = ['en', 'zh', 'de', 'ru', 'ja'];
const SUPPORTED_CATEGORIES = ['tech', 'fashion', 'home', 'hobby', 'food', 'other'];
const SUPPORTED_CURRENCIES = ['$', '¥', '€', '£', '₽', '₩'];
const WAIT_PRESETS = [1, 3, 7, 14, 30];
const ZERO_DECIMAL_CURRENCIES = new Set(['¥', '₩', '円', '원', 'JPY', 'KRW', '₫']);
const SUFFIX_ONLY_CURRENCIES = new Set(['円', '元', '원', 'kr', 'zł', 'руб', 'руб.']);
const NON_CURRENCY_SUFFIXES = new Set([
  'd', 'h', 'm', 's', 'w', 'y', 'wk', 'mo', 'yr', 'px', 'em', 'pt',
  'kg', 'g', 'mg', 'lb', 'lbs', 'oz', 'ml', 'l', 'cm', 'mm', 'km', 'in', 'ft',
  'gb', 'tb', 'mb', 'kb', 'hz', 'khz', 'mhz', 'ghz', 'v', 'a', 'mah', 'wh', 'x', '%',
]);
const KNOWN_CURRENCIES = [
  'US$', 'CA$', 'AU$', 'NZ$', 'HK$', 'NT$', 'S$', 'R$', 'A$', 'C$',
  'руб.', 'руб', 'CHF', 'USD', 'EUR', 'GBP', 'JPY', 'RUB', 'KRW', 'CNY', 'CAD', 'AUD',
  'zł', 'kr', '$', '¥', '￥', '€', '£', '₽', '₩', '₹', '₺', '₴', '₫', '฿', '₱', '₪',
  '円', '元', '원',
];
const WEEKDAYS = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  zh: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
  de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
  ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  ja: ['日', '月', '火', '水', '木', '金', '土'],
};

const TASK_LINE_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(\S.*)$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const META_KEYS_RE = /(?:^|(?:[·•|]|,(?=\s*(?:added|unlock|wait|note|status|decided)\s*:)))\s*(added|unlock|wait|note|status|decided)\s*:\s*/gi;
const KNOWN_CURRENCY_ALT = KNOWN_CURRENCIES.map(escapeRegExp).join('|');
const TRAILING_KNOWN_PRICE_RE = new RegExp(
  `\\s+((?:${KNOWN_CURRENCY_ALT})\\s*\\d[\\d,. ]*|\\d[\\d,. ]*\\s*(?:${KNOWN_CURRENCY_ALT}))\\s*$`,
  'i'
);
const INLINE_KNOWN_PRICE_RE = new RegExp(
  `(?:^|[\\s(—–\\-])((?:${KNOWN_CURRENCY_ALT})\\s*\\d(?:[\\d,. ]*\\d)?|\\d(?:[\\d,. ]*\\d)?\\s*(?:${KNOWN_CURRENCY_ALT}))(?=$|[\\s).,;:!?—–\\-])`,
  'i'
);

const DEFAULT_SETTINGS = {
  language: 'auto',
  notePath: 'Impulse Pause.md',
  currencySymbol: '$',
  showStatusBar: true,
  defaultWaitDays: 7,
  extendDays: 3,
  defaultCategory: 'other',
};

const MESSAGES = {
  en: {
    pluginTitle: 'Impulse Pause',
    ribbonTitle: 'Open Impulse Pause',
    cmdOpenList: 'Open cooling-off list',
    cmdPauseItem: 'Pause a new purchase',
    cmdPauseSelection: 'Pause selected item',
    cmdCopySummary: 'Copy savings summary',
    modalTitle: 'Impulse Pause',
    statusBarReady: n => `${n} ready to decide`,
    statusBarCooling: n => `${n} cooling`,
    btnPauseToggle: 'Pause item',
    btnOpenNoteTitle: 'Open cooling-off note',
    btnSettingsTitle: 'Plugin settings',
    btnUndo: 'Undo',
    btnUndoTitle: 'Undo last change (Z)',
    heroSavedLabel: 'Saved by skipping',
    heroSavedSub: n => `${n} skipped`,
    heroReadyLabel: 'Ready to decide',
    heroReadySub: total => total,
    heroCoolingLabel: 'Cooling down',
    heroCoolingSub: total => total,
    formHeadingAdd: 'Pause a purchase',
    formHeadingEdit: 'Edit paused item',
    labelName: 'Item name',
    placeholderName: 'e.g. Mechanical travel keyboard',
    labelPrice: 'Price',
    placeholderPrice: '0',
    labelCategory: 'Category',
    labelWait: 'Cooling-off period',
    presetDays: d => `${d}d`,
    labelUnlock: 'Unlock date',
    labelNote: 'Reason (optional)',
    placeholderNote: 'Why do I want this?',
    labelUrl: 'Link (optional)',
    placeholderUrl: 'https://...',
    btnSubmitAdd: 'Start cooling-off',
    btnSubmitSave: 'Save changes',
    btnCancel: 'Cancel',
    tabActive: n => `Active (${n})`,
    tabReady: n => `Ready (${n})`,
    tabSkipped: n => `Skipped (${n})`,
    tabBought: n => `Bought (${n})`,
    filterAll: 'All',
    catTech: 'Tech',
    catFashion: 'Fashion',
    catHome: 'Home',
    catHobby: 'Hobby',
    catFood: 'Food',
    catOther: 'Other',
    badgeReady: 'Ready to decide',
    badgeReadyPast: d => `Ready · +${d}d`,
    badgeDaysLeft: d => `${d}d left`,
    metaAdded: date => `Added ${date}`,
    metaSkipped: (date, days) => `Skipped ${date} · waited ${days}d`,
    metaBought: (date, days) => `Bought ${date} · waited ${days}d`,
    savedPriceTag: price => `Saved ${price}`,
    progressDays: (elapsed, total) => `${elapsed} / ${total} ${total === 1 ? 'day' : 'days'}`,
    linkLabel: 'Link',
    btnSkipWithPrice: price => `Skipped — save ${price}`,
    btnSkipPlain: 'Skipped',
    btnWaitExtend: d => `Wait +${d}d`,
    btnBought: 'Bought',
    btnReopen: 'Back to cooling',
    btnDelete: 'Delete',
    btnEditTitle: 'Edit item',
    btnDeleteTitle: 'Delete item',
    emptyActiveTitle: 'Nothing cooling off right now',
    emptyActiveDesc: 'Add unplanned purchases here to let the urge pass before deciding whether to buy.',
    emptyReadyTitle: 'Nothing ready to decide yet',
    emptyReadyDesc: 'Your paused items are still inside their cooling-off window.',
    emptySkippedTitle: 'No skipped purchases yet',
    emptySkippedDesc: 'Items you decide to skip will appear here and add to your total savings.',
    emptyBoughtTitle: 'No bought items yet',
    emptyBoughtDesc: 'Intentional purchases you decide to keep will appear here.',
    btnShowActive: 'Show all active',
    btnAddFirst: 'Pause a purchase',
    noticeRequiredName: 'Please enter an item name.',
    noticeInvalidPrice: 'Please enter a valid non-negative price.',
    noticeInvalidUrl: 'Please enter a valid http:// or https:// link.',
    noticeAdded: 'Added to your cooling-off list.',
    noticeSaved: 'Updated item.',
    noticeSkippedWithPrice: price => `Skipped — saved ${price}!`,
    noticeSkippedPlain: 'Marked as skipped.',
    noticeExtended: d => `Extended cooling-off wait by +${d}d.`,
    noticeBought: 'Marked as bought.',
    noticeReopened: 'Moved back to cooling.',
    noticeDeleted: 'Deleted item.',
    noticeUndoOk: 'Undid last change.',
    noticeUndoFail: 'Could not undo because the note was modified externally.',
    noticeConflict: 'The note changed externally — please refresh and try again.',
    noticeCopiedSummary: 'Savings summary copied to clipboard.',
    noticeNothingToCopy: 'No items to summarize yet.',
    noticeClipboardFail: 'Could not access clipboard.',
    summaryTitle: date => `## Impulse Pause Summary (${date})`,
    summarySavedLine: (total, n) => `- Saved by skipping: ${total} (${n} skipped)`,
    summaryBoughtLine: (total, n) => `- Bought after waiting: ${total} (${n} bought)`,
    summaryReadyLine: (total, n) => `- Ready to decide: ${n} (${total})`,
    summaryCoolingLine: (total, n) => `- Cooling down: ${n} (${total})`,
    summaryReadyHeading: '### Ready to decide',
    summaryCoolingHeading: '### Cooling down',
    settingsStorageHeading: 'Language and storage',
    settingsLanguageName: 'Display language',
    settingsLanguageDesc: 'Choose the interface language, or follow the app language.',
    settingsLanguageAuto: 'Auto (follow app language)',
    settingsLanguageEn: 'English',
    settingsLanguageZh: '简体中文 (Simplified Chinese)',
    settingsLanguageDe: 'Deutsch (German)',
    settingsLanguageRu: 'Русский (Russian)',
    settingsLanguageJa: '日本語 (Japanese)',
    settingsNotePathName: 'Impulse Pause note path',
    settingsNotePathDesc: 'Plain Markdown note where cooling, skipped, and bought items are stored.',
    settingsCurrencyName: 'Default currency symbol',
    settingsCurrencyDesc: 'Currency symbol applied when adding new purchases.',
    settingsStatusBarName: 'Show status bar indicator',
    settingsStatusBarDesc: 'Display ready or cooling purchase counts in the desktop status bar.',
    settingsDefaultsHeading: 'Cooling-off defaults',
    settingsWaitDaysName: 'Default cooling-off period (days)',
    settingsWaitDaysDesc: 'Days to wait before unlocking a decision on new items (1–90).',
    settingsExtendDaysName: 'Extend button interval (days)',
    settingsExtendDaysDesc: 'Days added when clicking the wait extension button (1–30).',
    settingsCategoryName: 'Default category',
    settingsCategoryDesc: 'Category pre-selected when adding a new purchase.',
    settingsSupportHeading: 'Support development',
    settingsSupportName: 'Enjoying this plugin?',
    settingsSupportDesc: 'This plugin is free and open source. You can support ongoing maintenance via the funding link.',
    settingsSupportBtn: 'Support developer',
  },
  zh: {
    pluginTitle: 'Impulse Pause',
    ribbonTitle: '打开 Impulse Pause',
    cmdOpenList: '打开冷静期清单',
    cmdPauseItem: '记录待冷静的消费',
    cmdPauseSelection: '将选中内容加入冷静期清单',
    cmdCopySummary: '复制省钱汇总',
    modalTitle: 'Impulse Pause',
    statusBarReady: n => `${n} 项待决定`,
    statusBarCooling: n => `${n} 项冷静中`,
    btnPauseToggle: '先冷静一下',
    btnOpenNoteTitle: '打开冷静期笔记',
    btnSettingsTitle: '插件设置',
    btnUndo: '撤回',
    btnUndoTitle: '撤回上一步操作 (Z)',
    heroSavedLabel: '放弃购买已省',
    heroSavedSub: n => `已放弃 ${n} 项`,
    heroReadyLabel: '已到期可决定',
    heroReadySub: total => total,
    heroCoolingLabel: '冷静期中',
    heroCoolingSub: total => total,
    formHeadingAdd: '添加冷静期商品',
    formHeadingEdit: '编辑冷静期商品',
    labelName: '商品名称',
    placeholderName: '例如：便携机械键盘',
    labelPrice: '价格',
    placeholderPrice: '0',
    labelCategory: '分类',
    labelWait: '冷静期天数',
    presetDays: d => `${d}天`,
    labelUnlock: '解锁日期',
    labelNote: '想买的原因（可选）',
    placeholderNote: '为什么想买这件东西？',
    labelUrl: '商品链接（可选）',
    placeholderUrl: 'https://...',
    btnSubmitAdd: '开始冷静期',
    btnSubmitSave: '保存修改',
    btnCancel: '取消',
    tabActive: n => `进行中 (${n})`,
    tabReady: n => `待决定 (${n})`,
    tabSkipped: n => `已放弃 (${n})`,
    tabBought: n => `已购买 (${n})`,
    filterAll: '全部',
    catTech: '数码',
    catFashion: '服饰',
    catHome: '家居',
    catHobby: '爱好',
    catFood: '饮食',
    catOther: '其他',
    badgeReady: '可以决定了',
    badgeReadyPast: d => `已到期 +${d}天`,
    badgeDaysLeft: d => `还剩 ${d} 天`,
    metaAdded: date => `添加于 ${date}`,
    metaSkipped: (date, days) => `${date} 放弃 · 等了 ${days} 天`,
    metaBought: (date, days) => `${date} 购买 · 等了 ${days} 天`,
    savedPriceTag: price => `省下 ${price}`,
    progressDays: (elapsed, total) => `${elapsed} / ${total} 天`,
    linkLabel: '链接',
    btnSkipWithPrice: price => `不买了 — 省 ${price}`,
    btnSkipPlain: '不买了',
    btnWaitExtend: d => `再等 +${d}天`,
    btnBought: '已购买',
    btnReopen: '放回冷静期',
    btnDelete: '删除',
    btnEditTitle: '编辑项目',
    btnDeleteTitle: '删除项目',
    emptyActiveTitle: '当前没有冷静中的商品',
    emptyActiveDesc: '把临时起意想买的东西先记在这里，等冷静期结束再决定是否下单。',
    emptyReadyTitle: '暂时没有到期可决定的商品',
    emptyReadyDesc: '列表里的商品都还在冷静期内。',
    emptySkippedTitle: '还没有放弃购买的记录',
    emptySkippedDesc: '你决定不买的商品会归档在这里，并自动累计省下的金额。',
    emptyBoughtTitle: '还没有已购买的记录',
    emptyBoughtDesc: '经过冷静思考后依然决定购买的商品会显示在这里。',
    btnShowActive: '查看全部进行中',
    btnAddFirst: '添加冷静期商品',
    noticeRequiredName: '请输入商品名称。',
    noticeInvalidPrice: '请输入有效的非负价格。',
    noticeInvalidUrl: '请输入有效的 http:// 或 https:// 链接。',
    noticeAdded: '已加入冷静期清单。',
    noticeSaved: '已更新项目。',
    noticeSkippedWithPrice: price => `已放弃购买 — 省下 ${price}！`,
    noticeSkippedPlain: '已标记为放弃购买。',
    noticeExtended: d => `冷静期已延长 ${d} 天。`,
    noticeBought: '已标记为购买。',
    noticeReopened: '已放回冷静期。',
    noticeDeleted: '已删除项目。',
    noticeUndoOk: '已撤回上一步操作。',
    noticeUndoFail: '笔记已被外部修改，无法撤回。',
    noticeConflict: '笔记已被外部修改，请刷新后重试。',
    noticeCopiedSummary: '已复制省钱汇总到剪贴板。',
    noticeNothingToCopy: '暂无可汇总的记录。',
    noticeClipboardFail: '无法访问剪贴板。',
    summaryTitle: date => `## 冷静期消费汇总（${date}）`,
    summarySavedLine: (total, n) => `- 放弃购买已省：${total}（${n} 项）`,
    summaryBoughtLine: (total, n) => `- 冷静后购买：${total}（${n} 项）`,
    summaryReadyLine: (total, n) => `- 待决定：${n} 项（${total}）`,
    summaryCoolingLine: (total, n) => `- 冷静中：${n} 项（${total}）`,
    summaryReadyHeading: '### 待决定',
    summaryCoolingHeading: '### 冷静中',
    settingsStorageHeading: '语言与存储',
    settingsLanguageName: '显示语言',
    settingsLanguageDesc: '选择界面显示语言，或跟随应用语言。',
    settingsLanguageAuto: '自动（跟随应用语言）',
    settingsLanguageEn: 'English',
    settingsLanguageZh: '简体中文',
    settingsLanguageDe: 'Deutsch',
    settingsLanguageRu: 'Русский',
    settingsLanguageJa: '日本語',
    settingsNotePathName: 'Impulse Pause 笔记路径',
    settingsNotePathDesc: '用于保存冷静中、已放弃和已购买项目的纯 Markdown 笔记。',
    settingsCurrencyName: '默认货币符号',
    settingsCurrencyDesc: '添加新商品时默认使用的货币符号。',
    settingsStatusBarName: '在状态栏显示提示',
    settingsStatusBarDesc: '在桌面端底部状态栏显示待决定或冷静中的数量。',
    settingsDefaultsHeading: '冷静期默认设置',
    settingsWaitDaysName: '默认冷静期（天）',
    settingsWaitDaysDesc: '添加新商品时默认等待的天数（1–90）。',
    settingsExtendDaysName: '延长等待天数',
    settingsExtendDaysDesc: '点击延长等待按钮时增加的天数（1–30）。',
    settingsCategoryName: '默认分类',
    settingsCategoryDesc: '添加新商品时默认选中的分类。',
    settingsSupportHeading: '支持开发',
    settingsSupportName: '喜欢这个插件吗？',
    settingsSupportDesc: '本插件免费且开源，欢迎通过赞助链接支持持续维护。',
    settingsSupportBtn: '支持开发者',
  },
  de: {
    pluginTitle: 'Impulse Pause',
    ribbonTitle: 'Impulse Pause öffnen',
    cmdOpenList: 'Bedenkzeit-Liste öffnen',
    cmdPauseItem: 'Neuen Kauf pausieren',
    cmdPauseSelection: 'Ausgewählten Eintrag pausieren',
    cmdCopySummary: 'Spar-Übersicht kopieren',
    modalTitle: 'Impulse Pause',
    statusBarReady: n => `${n} entscheidungsbereit`,
    statusBarCooling: n => `${n} in Bedenkzeit`,
    btnPauseToggle: 'Pausieren',
    btnOpenNoteTitle: 'Bedenkzeit-Notiz öffnen',
    btnSettingsTitle: 'Plugin-Einstellungen',
    btnUndo: 'Rückgängig',
    btnUndoTitle: 'Letzte Änderung rückgängig machen (Z)',
    heroSavedLabel: 'Durch Verzicht gespart',
    heroSavedSub: n => `${n} verzichtet`,
    heroReadyLabel: 'Entscheidungsbereit',
    heroReadySub: total => total,
    heroCoolingLabel: 'In Bedenkzeit',
    heroCoolingSub: total => total,
    formHeadingAdd: 'Kauf pausieren',
    formHeadingEdit: 'Eintrag bearbeiten',
    labelName: 'Artikelname',
    placeholderName: 'z. B. Kompakte mechanische Tastatur',
    labelPrice: 'Preis',
    placeholderPrice: '0',
    labelCategory: 'Kategorie',
    labelWait: 'Bedenkzeit',
    presetDays: d => `${d} T.`,
    labelUnlock: 'Stichtag',
    labelNote: 'Grund (optional)',
    placeholderNote: 'Warum möchte ich das kaufen?',
    labelUrl: 'Link (optional)',
    placeholderUrl: 'https://...',
    btnSubmitAdd: 'Bedenkzeit starten',
    btnSubmitSave: 'Änderungen speichern',
    btnCancel: 'Abbrechen',
    tabActive: n => `Aktiv (${n})`,
    tabReady: n => `Bereit (${n})`,
    tabSkipped: n => `Verzichtet (${n})`,
    tabBought: n => `Gekauft (${n})`,
    filterAll: 'Alle',
    catTech: 'Technik',
    catFashion: 'Mode',
    catHome: 'Wohnen',
    catHobby: 'Hobby',
    catFood: 'Essen',
    catOther: 'Sonstiges',
    badgeReady: 'Bereit zur Entscheidung',
    badgeReadyPast: d => `Bereit · +${d} T.`,
    badgeDaysLeft: d => `Noch ${d} T.`,
    metaAdded: date => `Hinzugefügt ${date}`,
    metaSkipped: (date, days) => `Verzichtet ${date} · ${days} T. gewartet`,
    metaBought: (date, days) => `Gekauft ${date} · ${days} T. gewartet`,
    savedPriceTag: price => `${price} gespart`,
    progressDays: (elapsed, total) => `${elapsed} / ${total} ${total === 1 ? 'Tag' : 'Tage'}`,
    linkLabel: 'Link',
    btnSkipWithPrice: price => `Verzichten — ${price} sparen`,
    btnSkipPlain: 'Verzichten',
    btnWaitExtend: d => `+${d} T. warten`,
    btnBought: 'Gekauft',
    btnReopen: 'Zurück in Bedenkzeit',
    btnDelete: 'Löschen',
    btnEditTitle: 'Eintrag bearbeiten',
    btnDeleteTitle: 'Eintrag löschen',
    emptyActiveTitle: 'Aktuell keine Käufe in Bedenkzeit',
    emptyActiveDesc: 'Trage spontane Kaufwünsche hier ein und entscheide in Ruhe, sobald die Wartezeit abgelaufen ist.',
    emptyReadyTitle: 'Noch nichts entscheidungsbereit',
    emptyReadyDesc: 'Alle aktiven Einträge befinden sich noch in der Bedenkzeit.',
    emptySkippedTitle: 'Noch keine übersprungenen Käufe',
    emptySkippedDesc: 'Artikel, auf die du verzichtest, erscheinen hier und zählen zu deiner Ersparnis.',
    emptyBoughtTitle: 'Noch keine gekauften Artikel',
    emptyBoughtDesc: 'Bewusste Käufe nach Ablauf der Wartezeit werden hier gesammelt.',
    btnShowActive: 'Alle aktiven anzeigen',
    btnAddFirst: 'Kauf pausieren',
    noticeRequiredName: 'Bitte gib einen Artikelnamen ein.',
    noticeInvalidPrice: 'Bitte gib einen gültigen, nicht-negativen Preis ein.',
    noticeInvalidUrl: 'Bitte gib einen gültigen http://- oder https://-Link ein.',
    noticeAdded: 'Zur Bedenkzeit-Liste hinzugefügt.',
    noticeSaved: 'Eintrag aktualisiert.',
    noticeSkippedWithPrice: price => `Verzichtet — ${price} gespart!`,
    noticeSkippedPlain: 'Als verzichtet markiert.',
    noticeExtended: d => `Bedenkzeit um +${d} Tage verlängert.`,
    noticeBought: 'Als gekauft markiert.',
    noticeReopened: 'Zurück in die Bedenkzeit verschoben.',
    noticeDeleted: 'Eintrag gelöscht.',
    noticeUndoOk: 'Letzte Änderung rückgängig gemacht.',
    noticeUndoFail: 'Rückgängig nicht möglich, da die Notiz extern geändert wurde.',
    noticeConflict: 'Die Notiz wurde extern geändert — bitte aktualisiere und versuche es erneut.',
    noticeCopiedSummary: 'Spar-Übersicht in die Zwischenablage kopiert.',
    noticeNothingToCopy: 'Noch keine Einträge für eine Übersicht vorhanden.',
    noticeClipboardFail: 'Kein Zugriff auf die Zwischenablage.',
    summaryTitle: date => `## Bedenkzeit-Übersicht (${date})`,
    summarySavedLine: (total, n) => `- Durch Verzicht gespart: ${total} (${n} verzichtet)`,
    summaryBoughtLine: (total, n) => `- Bewusst gekauft: ${total} (${n} gekauft)`,
    summaryReadyLine: (total, n) => `- Entscheidungsbereit: ${n} (${total})`,
    summaryCoolingLine: (total, n) => `- In Bedenkzeit: ${n} (${total})`,
    summaryReadyHeading: '### Entscheidungsbereit',
    summaryCoolingHeading: '### In Bedenkzeit',
    settingsStorageHeading: 'Sprache und Speicherung',
    settingsLanguageName: 'Anzeigesprache',
    settingsLanguageDesc: 'Wähle die Sprache der Oberfläche oder folge der App-Sprache.',
    settingsLanguageAuto: 'Automatisch (App-Sprache)',
    settingsLanguageEn: 'English',
    settingsLanguageZh: '简体中文',
    settingsLanguageDe: 'Deutsch',
    settingsLanguageRu: 'Русский',
    settingsLanguageJa: '日本語',
    settingsNotePathName: 'Impulse Pause-Notizpfad',
    settingsNotePathDesc: 'Reine Markdown-Notiz für pausierte, übersprungene und gekaufte Einträge.',
    settingsCurrencyName: 'Standard-Währungssymbol',
    settingsCurrencyDesc: 'Währungssymbol für neu angelegte Einträge.',
    settingsStatusBarName: 'Anzeige in der Statusleiste',
    settingsStatusBarDesc: 'Anzahl bereiter oder pausierter Käufe in der Desktop-Statusleiste anzeigen.',
    settingsDefaultsHeading: 'Standardwerte für Bedenkzeit',
    settingsWaitDaysName: 'Standard-Bedenkzeit (Tage)',
    settingsWaitDaysDesc: 'Voreingestellte Wartezeit bis zur Entscheidung (1–90).',
    settingsExtendDaysName: 'Verlängerungsintervall (Tage)',
    settingsExtendDaysDesc: 'Tage, die beim Verlängern hinzugefügt werden (1–30).',
    settingsCategoryName: 'Standardkategorie',
    settingsCategoryDesc: 'Vorausgewählte Kategorie beim Hinzufügen eines neuen Kaufs.',
    settingsSupportHeading: 'Entwicklung unterstützen',
    settingsSupportName: 'Gefällt dir dieses Plugin?',
    settingsSupportDesc: 'Dieses Plugin ist kostenlos und Open Source. Du kannst die Pflege über den Link unterstützen.',
    settingsSupportBtn: 'Entwickler unterstützen',
  },
  ru: {
    pluginTitle: 'Impulse Pause',
    ribbonTitle: 'Открыть Impulse Pause',
    cmdOpenList: 'Открыть список отложенных покупок',
    cmdPauseItem: 'Отложить новую покупку',
    cmdPauseSelection: 'Отложить выделенный пункт',
    cmdCopySummary: 'Скопировать сводку экономии',
    modalTitle: 'Impulse Pause',
    statusBarReady: n => `${n} готово к решению`,
    statusBarCooling: n => `${n} на паузе`,
    btnPauseToggle: 'Отложить',
    btnOpenNoteTitle: 'Открыть заметку списка',
    btnSettingsTitle: 'Настройки плагина',
    btnUndo: 'Отменить',
    btnUndoTitle: 'Отменить последнее действие (Z)',
    heroSavedLabel: 'Сэкономлено на отказах',
    heroSavedSub: n => `отказов: ${n}`,
    heroReadyLabel: 'Готово к решению',
    heroReadySub: total => total,
    heroCoolingLabel: 'На паузе',
    heroCoolingSub: total => total,
    formHeadingAdd: 'Отложить покупку',
    formHeadingEdit: 'Редактировать покупку',
    labelName: 'Название',
    placeholderName: 'Например: компактная механическая клавиатура',
    labelPrice: 'Цена',
    placeholderPrice: '0',
    labelCategory: 'Категория',
    labelWait: 'Срок паузы',
    presetDays: d => `${d} дн.`,
    labelUnlock: 'Дата решения',
    labelNote: 'Причина (необязательно)',
    placeholderNote: 'Зачем мне эта покупка?',
    labelUrl: 'Ссылка (необязательно)',
    placeholderUrl: 'https://...',
    btnSubmitAdd: 'Поставить на паузу',
    btnSubmitSave: 'Сохранить',
    btnCancel: 'Отмена',
    tabActive: n => `Активные (${n})`,
    tabReady: n => `Готово (${n})`,
    tabSkipped: n => `Отказы (${n})`,
    tabBought: n => `Куплено (${n})`,
    filterAll: 'Все',
    catTech: 'Техника',
    catFashion: 'Одежда',
    catHome: 'Дом',
    catHobby: 'Хобби',
    catFood: 'Еда',
    catOther: 'Другое',
    badgeReady: 'Можно решать',
    badgeReadyPast: d => `Готово · +${d} дн.`,
    badgeDaysLeft: d => `Ещё ${d} дн.`,
    metaAdded: date => `Добавлено ${date}`,
    metaSkipped: (date, days) => `Отказ ${date} · ожидание ${days} дн.`,
    metaBought: (date, days) => `Куплено ${date} · ожидание ${days} дн.`,
    savedPriceTag: price => `Сэкономлено ${price}`,
    progressDays: (elapsed, total) => `${elapsed} / ${total} дн.`,
    linkLabel: 'Ссылка',
    btnSkipWithPrice: price => `Отказ — сохранить ${price}`,
    btnSkipPlain: 'Отказаться',
    btnWaitExtend: d => `Ещё +${d} дн.`,
    btnBought: 'Куплено',
    btnReopen: 'Вернуть на паузу',
    btnDelete: 'Удалить',
    btnEditTitle: 'Редактировать',
    btnDeleteTitle: 'Удалить',
    emptyActiveTitle: 'Сейчас нет покупок на паузе',
    emptyActiveDesc: 'Добавляйте сюда спонтанные желания, чтобы спокойно решить позже, нужна ли вещь на самом деле.',
    emptyReadyTitle: 'Пока нет пунктов для решения',
    emptyReadyDesc: 'Все активные покупки ещё находятся в периоде ожидания.',
    emptySkippedTitle: 'Пока нет отменённых покупок',
    emptySkippedDesc: 'Вещи, от которых вы отказались, появятся здесь и увеличат сумму экономии.',
    emptyBoughtTitle: 'Пока нет купленных вещей',
    emptyBoughtDesc: 'Осознанные покупки после паузы будут храниться здесь.',
    btnShowActive: 'Показать все активные',
    btnAddFirst: 'Отложить покупку',
    noticeRequiredName: 'Введите название покупки.',
    noticeInvalidPrice: 'Введите корректную неотрицательную цену.',
    noticeInvalidUrl: 'Введите корректную ссылку http:// или https://.',
    noticeAdded: 'Покупка добавлена на паузу.',
    noticeSaved: 'Запись обновлена.',
    noticeSkippedWithPrice: price => `Отказ от покупки — сэкономлено ${price}!`,
    noticeSkippedPlain: 'Отмечено как отказ.',
    noticeExtended: d => `Срок ожидания продлён на +${d} дн.`,
    noticeBought: 'Отмечено как купленное.',
    noticeReopened: 'Возвращено в список паузы.',
    noticeDeleted: 'Запись удалена.',
    noticeUndoOk: 'Последнее действие отменено.',
    noticeUndoFail: 'Не удалось отменить: заметка была изменена извне.',
    noticeConflict: 'Заметка была изменена извне — обновите список и повторите.',
    noticeCopiedSummary: 'Сводка экономии скопирована в буфер обмена.',
    noticeNothingToCopy: 'Пока нет записей для сводки.',
    noticeClipboardFail: 'Не удалось получить доступ к буферу обмена.',
    summaryTitle: date => `## Сводка экономии (${date})`,
    summarySavedLine: (total, n) => `- Сэкономлено на отказах: ${total} (${n})`,
    summaryBoughtLine: (total, n) => `- Куплено после паузы: ${total} (${n})`,
    summaryReadyLine: (total, n) => `- Готово к решению: ${n} (${total})`,
    summaryCoolingLine: (total, n) => `- На паузе: ${n} (${total})`,
    summaryReadyHeading: '### Готово к решению',
    summaryCoolingHeading: '### На паузе',
    settingsStorageHeading: 'Язык и хранение',
    settingsLanguageName: 'Язык интерфейса',
    settingsLanguageDesc: 'Выберите язык интерфейса или используйте язык приложения.',
    settingsLanguageAuto: 'Авто (язык приложения)',
    settingsLanguageEn: 'English',
    settingsLanguageZh: '简体中文',
    settingsLanguageDe: 'Deutsch',
    settingsLanguageRu: 'Русский',
    settingsLanguageJa: '日本語',
    settingsNotePathName: 'Путь к заметке Impulse Pause',
    settingsNotePathDesc: 'Обычная Markdown-заметка для хранения активных, отменённых и купленных пунктов.',
    settingsCurrencyName: 'Валюта по умолчанию',
    settingsCurrencyDesc: 'Символ валюты при добавлении новой покупки.',
    settingsStatusBarName: 'Индикатор в строке состояния',
    settingsStatusBarDesc: 'Показывать счётчик готовых или отложенных покупок на компьютере.',
    settingsDefaultsHeading: 'Параметры паузы',
    settingsWaitDaysName: 'Срок паузы по умолчанию (дн.)',
    settingsWaitDaysDesc: 'Сколько дней ждать перед принятием решения (1–90).',
    settingsExtendDaysName: 'Продление по кнопке (дн.)',
    settingsExtendDaysDesc: 'Сколько дней добавлять при продлении ожидания (1–30).',
    settingsCategoryName: 'Категория по умолчанию',
    settingsCategoryDesc: 'Категория, выбранная при создании новой записи.',
    settingsSupportHeading: 'Поддержка разработки',
    settingsSupportName: 'Нравится плагин?',
    settingsSupportDesc: 'Плагин бесплатный и с открытым исходным кодом. Поддержать развитие можно по ссылке ниже.',
    settingsSupportBtn: 'Поддержать автора',
  },
  ja: {
    pluginTitle: 'Impulse Pause',
    ribbonTitle: 'Impulse Pause を開く',
    cmdOpenList: '冷却リストを開く',
    cmdPauseItem: '新しい買い物を一時保留にする',
    cmdPauseSelection: '選択中の項目を一時保留にする',
    cmdCopySummary: '節約サマリーをコピー',
    modalTitle: 'Impulse Pause',
    statusBarReady: n => `${n}件 判断OK`,
    statusBarCooling: n => `${n}件 冷却中`,
    btnPauseToggle: '保留に追加',
    btnOpenNoteTitle: '管理ノートを開く',
    btnSettingsTitle: 'プラグイン設定',
    btnUndo: '元に戻す',
    btnUndoTitle: '直前の操作を元に戻す (Z)',
    heroSavedLabel: '見送って節約した額',
    heroSavedSub: n => `${n}件 見送り`,
    heroReadyLabel: '判断OK',
    heroReadySub: total => total,
    heroCoolingLabel: '冷却中',
    heroCoolingSub: total => total,
    formHeadingAdd: '買い物を保留に追加',
    formHeadingEdit: '保留項目を編集',
    labelName: '商品名',
    placeholderName: '例：持ち運び用メカニカルキーボード',
    labelPrice: '金額',
    placeholderPrice: '0',
    labelCategory: 'カテゴリ',
    labelWait: '冷却期間',
    presetDays: d => `${d}日`,
    labelUnlock: '判断日',
    labelNote: '欲しい理由（任意）',
    placeholderNote: 'なぜ欲しいと思ったかメモ',
    labelUrl: '商品リンク（任意）',
    placeholderUrl: 'https://...',
    btnSubmitAdd: '冷却をスタート',
    btnSubmitSave: '変更を保存',
    btnCancel: 'キャンセル',
    tabActive: n => `進行中 (${n})`,
    tabReady: n => `判断OK (${n})`,
    tabSkipped: n => `見送り (${n})`,
    tabBought: n => `購入済 (${n})`,
    filterAll: 'すべて',
    catTech: 'ガジェット',
    catFashion: 'ファッション',
    catHome: '日用品・家電',
    catHobby: '趣味',
    catFood: '食品',
    catOther: 'その他',
    badgeReady: '判断OK',
    badgeReadyPast: d => `判断OK (+${d}日)`,
    badgeDaysLeft: d => `あと${d}日`,
    metaAdded: date => `${date} 追加`,
    metaSkipped: (date, days) => `${date} 見送り · ${days}日待機`,
    metaBought: (date, days) => `${date} 購入 · ${days}日待機`,
    savedPriceTag: price => `${price} 節約`,
    progressDays: (elapsed, total) => `${elapsed} / ${total} 日`,
    linkLabel: 'リンク',
    btnSkipWithPrice: price => `見送って ${price} 節約`,
    btnSkipPlain: '見送る',
    btnWaitExtend: d => `+${d}日待つ`,
    btnBought: '購入済にする',
    btnReopen: '冷却中に戻す',
    btnDelete: '削除',
    btnEditTitle: '項目を編集',
    btnDeleteTitle: '項目を削除',
    emptyActiveTitle: '冷却中の買い物はありません',
    emptyActiveDesc: '衝動買いしそうなものを一時保留にして、冷却期間が終わってから落ち着いて判断しましょう。',
    emptyReadyTitle: '判断OKの項目はまだありません',
    emptyReadyDesc: '登録済みの項目はすべて冷却期間中です。',
    emptySkippedTitle: '見送った項目はまだありません',
    emptySkippedDesc: '買わずに見送った項目がここに記録され、節約額に自動で加算されます。',
    emptyBoughtTitle: '購入済の項目はまだありません',
    emptyBoughtDesc: '冷却期間を経て納得して購入した項目がここに表示されます。',
    btnShowActive: '進行中をすべて表示',
    btnAddFirst: '保留に追加する',
    noticeRequiredName: '商品名を入力してください。',
    noticeInvalidPrice: '0以上の正しい金額を入力してください。',
    noticeInvalidUrl: 'http:// または https:// で始まる有効なURLを入力してください。',
    noticeAdded: '冷却リストに追加しました。',
    noticeSaved: '項目を更新しました。',
    noticeSkippedWithPrice: price => `見送りました — ${price} 節約！`,
    noticeSkippedPlain: '見送りとして記録しました。',
    noticeExtended: d => `冷却期間を +${d}日 延長しました。`,
    noticeBought: '購入済として記録しました。',
    noticeReopened: '冷却中に戻しました。',
    noticeDeleted: '項目を削除しました。',
    noticeUndoOk: '直前の操作を元に戻しました。',
    noticeUndoFail: 'ノートが外部で変更されたため元に戻せませんでした。',
    noticeConflict: 'ノートが外部で変更されました。最新の状態でお試しください。',
    noticeCopiedSummary: '節約サマリーをクリップボードにコピーしました。',
    noticeNothingToCopy: 'コピーできる項目がまだありません。',
    noticeClipboardFail: 'クリップボードにアクセスできませんでした。',
    summaryTitle: date => `## 節約サマリー（${date}）`,
    summarySavedLine: (total, n) => `- 見送って節約：${total}（${n}件）`,
    summaryBoughtLine: (total, n) => `- 検討後に購入：${total}（${n}件）`,
    summaryReadyLine: (total, n) => `- 判断OK：${n}件（${total}）`,
    summaryCoolingLine: (total, n) => `- 冷却中：${n}件（${total}）`,
    summaryReadyHeading: '### 判断OK',
    summaryCoolingHeading: '### 冷却中',
    settingsStorageHeading: '言語と保存先',
    settingsLanguageName: '表示言語',
    settingsLanguageDesc: '画面の表示言語を選択します。自動にするとアプリ設定に従います。',
    settingsLanguageAuto: '自動（アプリ言語に従う）',
    settingsLanguageEn: 'English',
    settingsLanguageZh: '简体中文',
    settingsLanguageDe: 'Deutsch',
    settingsLanguageRu: 'Русский',
    settingsLanguageJa: '日本語',
    settingsNotePathName: 'Impulse Pause ノートパス',
    settingsNotePathDesc: '冷却中・見送り・購入済の項目を保存する標準Markdownノート。',
    settingsCurrencyName: 'デフォルト通貨記号',
    settingsCurrencyDesc: '新しく項目を追加するときに使う通貨記号。',
    settingsStatusBarName: 'ステータスバーに表示',
    settingsStatusBarDesc: 'デスクトップ版のステータスバーに判断OK・冷却中の件数を表示します。',
    settingsDefaultsHeading: '冷却期間のデフォルト設定',
    settingsWaitDaysName: 'デフォルト冷却期間（日）',
    settingsWaitDaysDesc: '新規追加時に初期設定される待機日数（1〜90）。',
    settingsExtendDaysName: '延長ボタンの日数（日）',
    settingsExtendDaysDesc: '延長ボタンを押したときに追加する日数（1〜30）。',
    settingsCategoryName: 'デフォルトカテゴリ',
    settingsCategoryDesc: '新規追加時に初期選択されるカテゴリ。',
    settingsSupportHeading: '開発を支援',
    settingsSupportName: 'このプラグインが役立ちましたか？',
    settingsSupportDesc: 'このプラグインは無料・オープンソースです。支援リンクから開発を応援できます。',
    settingsSupportBtn: '開発者を支援する',
  },
};

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clampInt(value, min, max, fallback) {
  const n = parseInt(String(value).trim(), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function resolveLocale(settingLang) {
  if (settingLang && settingLang !== 'auto' && SUPPORTED_LOCALES.includes(settingLang)) {
    return settingLang;
  }
  const raw = typeof getLanguage === 'function' ? String(getLanguage() || '') : '';
  const base = raw.toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_LOCALES.includes(base) ? base : 'en';
}

function getCategoryLabel(t, category) {
  switch (category) {
    case 'tech': return t.catTech;
    case 'fashion': return t.catFashion;
    case 'home': return t.catHome;
    case 'hobby': return t.catHobby;
    case 'food': return t.catFood;
    default: return t.catOther;
  }
}

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function parseDateUtc(dateStr) {
  const m = String(dateStr || '').trim().match(DATE_RE);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

function isValidDate(dateStr) {
  return parseDateUtc(dateStr) !== null;
}

function addDays(dateStr, days) {
  const dt = parseDateUtc(dateStr);
  if (!dt) return getTodayStr();
  const next = new Date(dt.getTime() + Math.trunc(days) * DATE_MS);
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

function diffDays(fromStr, toStr) {
  const a = parseDateUtc(fromStr);
  const b = parseDateUtc(toStr);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / DATE_MS);
}

function formatHeadingDate(dateStr, locale) {
  const dt = parseDateUtc(dateStr);
  if (!dt) return dateStr;
  const days = WEEKDAYS[locale] || WEEKDAYS.en;
  return `${dateStr} (${days[dt.getUTCDay()]})`;
}

function normalizeNotePath(raw, fallback) {
  const cleaned = String(raw || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.toLowerCase() === '.md') {
    return normalizePath(fallback);
  }
  const withExt = /\.md$/i.test(cleaned) ? cleaned : `${cleaned}.md`;
  return normalizePath(withExt);
}

function sanitizeSingleLine(raw) {
  return String(raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeNoteText(raw) {
  const single = sanitizeSingleLine(raw).replace(/[·•|]/g, ',');
  let depth = 0;
  let out = '';
  for (let i = 0; i < single.length; i++) {
    const ch = single[i];
    if (ch === '(') {
      depth += 1;
      out += ch;
    } else if (ch === ')') {
      if (depth > 0) {
        depth -= 1;
        out += ch;
      }
    } else {
      out += ch;
    }
  }
  while (depth > 0) {
    const idx = out.lastIndexOf('(');
    if (idx === -1) break;
    out = out.slice(0, idx) + out.slice(idx + 1);
    depth -= 1;
  }
  return out.trim();
}

function sanitizeUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/[\s\u0000-\u001f\u007f<>"'`)[\]]/.test(trimmed)) return '';
  if (!/^https?:\/\//i.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (!parsed.hostname) return '';
    return trimmed;
  } catch {
    return '';
  }
}

function normalizeCurrencySymbol(raw, fallback = '$') {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  return s === '￥' ? '¥' : s;
}

function isZeroDecimalCurrency(currency) {
  const sym = normalizeCurrencySymbol(currency, '$');
  return ZERO_DECIMAL_CURRENCIES.has(sym) || ZERO_DECIMAL_CURRENCIES.has(sym.toUpperCase());
}

function needsCurrencySpace(currency) {
  return /[A-Za-zА-Яа-яЁё.]$/.test(currency) && !/[$¥€£₽₩₹₺₴₫฿₱₪]$/.test(currency);
}

function addThousandsCommas(intStr) {
  return String(intStr).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatPrice(amount, currency = '$', position = 'prefix') {
  const num = Number(amount);
  if (!Number.isFinite(num) || num < 0) return '';
  const sym = normalizeCurrencySymbol(currency, '$');
  const zeroDec = isZeroDecimalCurrency(sym);
  const rounded = zeroDec ? Math.round(num) : Math.round(num * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 1e-9;
  let numStr;
  if (zeroDec || isWhole) {
    numStr = addThousandsCommas(String(Math.round(rounded)));
  } else {
    const fixed = rounded.toFixed(2);
    const parts = fixed.split('.');
    numStr = `${addThousandsCommas(parts[0])}.${parts[1]}`;
  }
  const useSuffix = position === 'suffix' || SUFFIX_ONLY_CURRENCIES.has(sym);
  const sep = needsCurrencySpace(sym) ? ' ' : '';
  return useSuffix ? `${numStr}${sep}${sym}` : `${sym}${sep}${numStr}`;
}

function parsePriceNumber(rawNum) {
  const s = String(rawNum || '').replace(/\u00a0/g, ' ').trim();
  if (!s || !/^\d/.test(s) || !/\d$/.test(s)) return null;

  let normalized = '';
  if (s.includes(' ')) {
    if (!/^\d{1,3}(?: \d{3})+(?:[.,]\d{1,2})?$/.test(s)) return null;
    normalized = s.replace(/ /g, '').replace(',', '.');
  } else if (s.includes('.') && s.includes(',')) {
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastDot > lastComma) {
      if (!/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(s)) return null;
      normalized = s.replace(/,/g, '');
    } else {
      if (!/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s)) return null;
      normalized = s.replace(/\./g, '').replace(',', '.');
    }
  } else if (s.includes(',')) {
    if (/^\d{1,3}(?:,\d{3})+$/.test(s)) {
      normalized = s.replace(/,/g, '');
    } else if (/^\d+,\d{1,2}$/.test(s)) {
      normalized = s.replace(',', '.');
    } else {
      return null;
    }
  } else if (s.includes('.')) {
    if (/^\d+(?:\.\d{1,2})?$/.test(s)) {
      normalized = s;
    } else if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
      normalized = s.replace(/\./g, '');
    } else {
      return null;
    }
  } else if (/^\d+$/.test(s)) {
    normalized = s;
  } else {
    return null;
  }

  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

function findKnownCurrencyMatch(rawSym) {
  const trimmed = String(rawSym || '').trim();
  const lower = trimmed.toLowerCase();
  for (const sym of KNOWN_CURRENCIES) {
    if (sym === trimmed) return sym;
    if (/^[A-Za-zА-Яа-яЁё.]+$/.test(sym) && sym.toLowerCase() === lower) {
      return sym;
    }
  }
  return null;
}

function parsePriceToken(rawToken, allowCustom = false) {
  const token = String(rawToken || '').trim();
  if (!token) return null;

  for (const sym of KNOWN_CURRENCIES) {
    const flags = /^[A-Za-zА-Яа-яЁё.]+$/.test(sym) ? 'i' : '';
    const esc = escapeRegExp(sym);
    const prefixRe = new RegExp(`^${esc}\\s*(\\d[\\d,. ]*)$`, flags);
    const pm = token.match(prefixRe);
    if (pm) {
      const price = parsePriceNumber(pm[1]);
      if (price != null) {
        const canonical = normalizeCurrencySymbol(sym);
        return {
          price,
          currency: canonical,
          currencyPosition: SUFFIX_ONLY_CURRENCIES.has(canonical) ? 'suffix' : 'prefix',
        };
      }
    }
    const suffixRe = new RegExp(`^(\\d[\\d,. ]*)\\s*${esc}$`, flags);
    const sm = token.match(suffixRe);
    if (sm) {
      const price = parsePriceNumber(sm[1]);
      if (price != null) {
        const canonical = normalizeCurrencySymbol(sym);
        const pos = SUPPORTED_CURRENCIES.includes(canonical) ? 'prefix' : 'suffix';
        return { price, currency: canonical, currencyPosition: pos };
      }
    }
  }

  if (allowCustom) {
    const customPrefix = token.match(/^([^\d\s.,()[\]{}]{1,5})\s+(\d[\d,. ]*)$/)
      || token.match(/^([^\d\sA-Za-z.,()[\]{}]{1,3})(\d[\d,. ]*)$/);
    if (customPrefix) {
      const sym = findKnownCurrencyMatch(customPrefix[1]) || normalizeCurrencySymbol(customPrefix[1]);
      const price = parsePriceNumber(customPrefix[2]);
      if (price != null) {
        return { price, currency: sym, currencyPosition: 'prefix' };
      }
    }
    const customSuffix = token.match(/^(\d[\d,. ]*)\s*([^\d\s.,()[\]{}]{1,5})$/);
    if (customSuffix) {
      const rawSym = customSuffix[2].trim();
      if (!NON_CURRENCY_SUFFIXES.has(rawSym.toLowerCase())) {
        const sym = findKnownCurrencyMatch(rawSym) || normalizeCurrencySymbol(rawSym);
        const price = parsePriceNumber(customSuffix[1]);
        if (price != null) {
          return { price, currency: sym, currencyPosition: 'suffix' };
        }
      }
    }
  }

  return null;
}

function sumByCurrency(items) {
  const map = new Map();
  for (const item of items || []) {
    if (item == null || item.price == null || !Number.isFinite(item.price)) continue;
    const currency = normalizeCurrencySymbol(item.currency, '$');
    const position = item.currencyPosition === 'suffix' || SUFFIX_ONLY_CURRENCIES.has(currency)
      ? 'suffix'
      : 'prefix';
    const key = `${currency}|${position}`;
    const prev = map.get(key) || { currency, position, total: 0 };
    prev.total = Math.round((prev.total + item.price) * 100) / 100;
    map.set(key, prev);
  }
  return Array.from(map.values());
}

function formatCurrencyTotals(items, fallbackCurrency = '$') {
  const groups = sumByCurrency(items);
  if (!groups.length) {
    return formatPrice(0, fallbackCurrency);
  }
  return groups.map(g => formatPrice(g.total, g.currency, g.position)).join(' · ');
}

function normalizeSectionHeading(rawHeading) {
  const text = String(rawHeading || '').trim().toLowerCase();
  if (text === 'skipped') return 'skipped';
  if (text === 'bought' || text === 'purchased') return 'bought';
  if (text === 'cooling' || text === 'active' || text === 'waiting') return 'cooling';
  return '';
}

function parseMetaBlock(inner) {
  const matches = [];
  META_KEYS_RE.lastIndex = 0;
  let m;
  while ((m = META_KEYS_RE.exec(inner)) !== null) {
    matches.push({
      key: m[1].toLowerCase(),
      matchStart: m.index,
      valueStart: m.index + m[0].length,
    });
  }
  if (!matches.length) return null;
  if (inner.slice(0, matches[0].matchStart).trim()) return null;

  const result = {};
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].valueStart;
    const end = i + 1 < matches.length ? matches[i + 1].matchStart : inner.length;
    result[matches[i].key] = inner.slice(start, end).replace(/[\s,·•|]+$/, '').trim();
  }
  return result;
}

function parsePurchaseLine(rawLine, lineIndex = 0, section = '', today = getTodayStr(), defaultCurrency = '$', defaultWaitDays = 7) {
  const cleanRaw = String(rawLine || '').replace(/\r$/, '');
  const taskMatch = cleanRaw.match(TASK_LINE_RE);
  if (!taskMatch) return null;

  const isChecked = taskMatch[2].toLowerCase() === 'x';
  let body = taskMatch[4].trim();
  let url = '';

  // Strip trailing Markdown link (keeping URL strictly if http:// or https://)
  const mdLinkMatch = body.match(/\s*\[([^\]\n]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)\s*$/);
  if (mdLinkMatch) {
    url = sanitizeUrl(mdLinkMatch[2]);
    body = body.slice(0, mdLinkMatch.index).trim();
  } else {
    const bareUrlMatch = body.match(/\s+(https?:\/\/[^\s<>)\]]+)\s*$/i);
    if (bareUrlMatch) {
      url = sanitizeUrl(bareUrlMatch[1]);
      if (url) {
        body = body.slice(0, bareUrlMatch.index).trim();
      }
    }
  }

  // Strip trailing balanced metadata block if it contains recognized keys
  let meta = {};
  const metaMatch = body.match(/\s*\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)\s*$/);
  if (metaMatch) {
    const parsedMeta = parseMetaBlock(metaMatch[1]);
    if (parsedMeta) {
      meta = parsedMeta;
      body = body.slice(0, metaMatch.index).trim();
    }
  }

  // Strip trailing category badge: `[tech]`, [tech], or #tech
  let category = 'other';
  const catMatch = body.match(/\s*(?:`\[([a-zA-Z]+)\]`|\[([a-zA-Z]+)\]|#([a-zA-Z]+))\s*$/);
  if (catMatch) {
    const candidate = (catMatch[1] || catMatch[2] || catMatch[3] || '').toLowerCase();
    if (SUPPORTED_CATEGORIES.includes(candidate)) {
      category = candidate;
      body = body.slice(0, catMatch.index).trim();
    }
  }

  // Strip trailing price token
  let price = null;
  let currency = normalizeCurrencySymbol(defaultCurrency, '$');
  let currencyPosition = 'prefix';
  const dashPriceMatch = body.match(/^(.*?)\s*(?:[—–]\s*|(?<=\s)-\s+)([^\s—–].*?)\s*$/);
  if (dashPriceMatch && dashPriceMatch[1].trim()) {
    const parsedDashPrice = parsePriceToken(dashPriceMatch[2], true);
    if (parsedDashPrice) {
      price = parsedDashPrice.price;
      currency = parsedDashPrice.currency;
      currencyPosition = parsedDashPrice.currencyPosition;
      body = dashPriceMatch[1].trim();
    }
  }
  if (price === null) {
    const inlineTailMatch = body.match(TRAILING_KNOWN_PRICE_RE);
    if (inlineTailMatch && body.slice(0, inlineTailMatch.index).trim()) {
      const parsedTail = parsePriceToken(inlineTailMatch[1], false);
      if (parsedTail) {
        price = parsedTail.price;
        currency = parsedTail.currency;
        currencyPosition = parsedTail.currencyPosition;
        body = body.slice(0, inlineTailMatch.index).trim();
      }
    }
  }

  const title = sanitizeSingleLine(body);
  if (!title) return null;

  const added = isValidDate(meta.added) ? meta.added : today;
  const waitMatch = meta.wait ? meta.wait.match(/^(\d+)\s*d?$/i) : null;
  let waitDays = waitMatch ? clampInt(waitMatch[1], 1, 3650, defaultWaitDays) : 0;
  let unlock = isValidDate(meta.unlock) ? meta.unlock : '';
  if (!unlock) {
    unlock = addDays(added, waitDays > 0 ? waitDays : defaultWaitDays);
  }
  if (waitDays <= 0) {
    waitDays = Math.max(1, diffDays(added, unlock) || defaultWaitDays || 1);
  }

  const rawStatus = (meta.status || '').toLowerCase();
  let decision = 'cooling';
  let done = false;
  if (rawStatus === 'skipped') {
    decision = 'skipped';
    done = true;
  } else if (rawStatus === 'bought' || rawStatus === 'purchased') {
    decision = 'bought';
    done = true;
  } else if (section === 'skipped') {
    decision = 'skipped';
    done = true;
  } else if (section === 'bought') {
    decision = 'bought';
    done = true;
  } else if (isChecked) {
    decision = 'skipped';
    done = true;
  }

  const decided = done && isValidDate(meta.decided) ? meta.decided : '';
  const note = meta.note ? sanitizeSingleLine(meta.note) : '';

  return {
    rawLine: cleanRaw,
    lineIndex,
    title,
    price,
    currency,
    currencyPosition,
    category,
    added,
    unlock,
    waitDays,
    note,
    url,
    done,
    decision,
    decided,
  };
}

function scanMarkdownLines(content) {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const states = [];
  let inFrontmatter = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && /^---\s*$/.test(line)) {
      inFrontmatter = true;
      states.push({ line, skipped: true });
      continue;
    }
    if (inFrontmatter) {
      states.push({ line, skipped: true });
      if (/^(?:---|\.\.\.)\s*$/.test(line)) {
        inFrontmatter = false;
      }
      continue;
    }
    const trimmed = line.trimStart();
    if (!fenceChar) {
      const openFence = trimmed.match(/^(`{3,}|~{3,})/);
      if (openFence) {
        fenceChar = openFence[1][0];
        fenceLen = openFence[1].length;
        states.push({ line, skipped: true });
        continue;
      }
    } else {
      const closeRe = new RegExp(`^${escapeRegExp(fenceChar)}{${fenceLen},}\\s*$`);
      states.push({ line, skipped: true });
      if (closeRe.test(trimmed)) {
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }
    states.push({ line, skipped: false });
  }
  return states;
}

function parsePurchaseMarkdown(content, today = getTodayStr(), defaultCurrency = '$', defaultWaitDays = 7) {
  const scanned = scanMarkdownLines(content);
  const items = [];
  let section = '';

  for (let i = 0; i < scanned.length; i++) {
    const { line, skipped } = scanned[i];
    if (skipped) continue;
    const headingMatch = line.match(/^#{1,6}\s+(.+?)\s*$/);
    if (headingMatch) {
      section = normalizeSectionHeading(headingMatch[1]);
      continue;
    }
    const parsed = parsePurchaseLine(line, i, section, today, defaultCurrency, defaultWaitDays);
    if (parsed) {
      items.push(parsed);
    }
  }
  return items;
}

function serializePurchaseItem(item) {
  const decision = item.decision === 'skipped' || item.decision === 'bought'
    ? item.decision
    : (item.done ? 'skipped' : 'cooling');
  const done = decision === 'skipped' || decision === 'bought';
  const check = done ? 'x' : ' ';
  const title = sanitizeSingleLine(item.title);
  const parts = [`- [${check}] ${title}`];

  if (item.price != null && Number.isFinite(Number(item.price)) && Number(item.price) >= 0) {
    const formatted = formatPrice(Number(item.price), item.currency, item.currencyPosition);
    if (formatted) parts.push(`— ${formatted}`);
  }

  const category = SUPPORTED_CATEGORIES.includes(item.category) ? item.category : 'other';
  parts.push(`\`[${category}]\``);

  const metaParts = [];
  if (isValidDate(item.added)) metaParts.push(`added: ${item.added}`);
  if (isValidDate(item.unlock)) metaParts.push(`unlock: ${item.unlock}`);
  const waitNum = parseInt(String(item.waitDays || ''), 10);
  if (Number.isFinite(waitNum) && waitNum > 0) metaParts.push(`wait: ${waitNum}d`);
  const cleanNote = sanitizeNoteText(item.note);
  if (cleanNote) metaParts.push(`note: ${cleanNote}`);
  if (done) {
    metaParts.push(`status: ${decision}`);
    if (isValidDate(item.decided)) metaParts.push(`decided: ${item.decided}`);
  }
  if (metaParts.length) {
    parts.push(`(${metaParts.join(' · ')})`);
  }

  const safeUrl = sanitizeUrl(item.url);
  if (safeUrl) {
    parts.push(`[link](${safeUrl})`);
  }

  return parts.join(' ');
}

function computeItemMeta(item, today = getTodayStr()) {
  const added = isValidDate(item.added) ? item.added : today;
  const fallbackWait = item.waitDays > 0 ? item.waitDays : 1;
  const unlock = isValidDate(item.unlock) ? item.unlock : addDays(added, fallbackWait);
  const totalDays = Math.max(1, item.waitDays || diffDays(added, unlock) || 1);
  const elapsedDays = Math.max(0, diffDays(added, today));
  const daysLeft = diffDays(today, unlock);
  const daysReady = daysLeft <= 0 ? Math.abs(daysLeft) : 0;

  let status;
  let progress;
  let daysWaited;
  if (item.done) {
    status = item.decision === 'bought' ? 'bought' : 'skipped';
    progress = 100;
    daysWaited = isValidDate(item.decided) ? Math.max(0, diffDays(added, item.decided)) : elapsedDays;
  } else if (daysLeft <= 0) {
    status = 'ready';
    progress = 100;
    daysWaited = elapsedDays;
  } else {
    status = 'cooling';
    progress = Math.min(96, Math.max(6, Math.round((elapsedDays / totalDays) * 100)));
    daysWaited = elapsedDays;
  }

  return {
    ...item,
    added,
    unlock,
    totalDays,
    elapsedDays,
    displayElapsedDays: Math.min(elapsedDays, totalDays),
    daysLeft,
    daysReady,
    daysWaited,
    status,
    progress,
  };
}

function sortActiveItems(items) {
  return [...items].sort((a, b) => {
    const aReady = a.status === 'ready' ? 0 : 1;
    const bReady = b.status === 'ready' ? 0 : 1;
    if (aReady !== bReady) return aReady - bReady;
    if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    if (a.added !== b.added) return a.added.localeCompare(b.added);
    return a.lineIndex - b.lineIndex;
  });
}

function sortDecidedItems(items) {
  return [...items].sort((a, b) => {
    const aDate = a.decided || a.unlock || a.added || '';
    const bDate = b.decided || b.unlock || b.added || '';
    if (aDate !== bDate) return bDate.localeCompare(aDate);
    return a.lineIndex - b.lineIndex;
  });
}

function createInitialMarkdown(firstLine) {
  const lines = ['# Impulse Pause', '', '## Cooling'];
  if (firstLine) lines.push(firstLine);
  lines.push('', '## Skipped', '', '## Bought', '');
  return lines.join('\n');
}

function detectEol(content) {
  return String(content || '').includes('\r\n') ? '\r\n' : '\n';
}

function findMatchingLineIndex(scanned, rawLine, preferredIndex) {
  const target = String(rawLine || '').replace(/\r$/, '');
  if (
    preferredIndex >= 0
    && preferredIndex < scanned.length
    && !scanned[preferredIndex].skipped
    && scanned[preferredIndex].line === target
  ) {
    return preferredIndex;
  }
  const matches = [];
  for (let i = 0; i < scanned.length; i++) {
    if (!scanned[i].skipped && scanned[i].line === target) {
      matches.push(i);
    }
  }
  return matches.length === 1 ? matches[0] : -1;
}

function insertLineUnderHeading(content, headingName, newLine) {
  const eol = detectEol(content);
  const scanned = scanMarkdownLines(content);
  const lines = scanned.map(s => s.line);
  const targetHeading = headingName.trim().toLowerCase();

  let headingIndex = -1;
  for (let i = 0; i < scanned.length; i++) {
    if (scanned[i].skipped) continue;
    const m = scanned[i].line.match(/^##\s+(.+?)\s*$/);
    if (m && m[1].trim().toLowerCase() === targetHeading) {
      headingIndex = i;
      break;
    }
  }

  if (headingIndex === -1) {
    while (lines.length && lines[lines.length - 1] === '') {
      lines.pop();
    }
    if (lines.length) lines.push('');
    lines.push(`## ${headingName}`, newLine, '');
    return lines.join(eol);
  }

  let sectionEnd = lines.length;
  for (let i = headingIndex + 1; i < scanned.length; i++) {
    if (!scanned[i].skipped && /^#{1,2}\s+/.test(scanned[i].line)) {
      sectionEnd = i;
      break;
    }
  }

  let insertAt = sectionEnd;
  while (insertAt > headingIndex + 1 && lines[insertAt - 1].trim() === '') {
    insertAt -= 1;
  }
  lines.splice(insertAt, 0, newLine);
  return lines.join(eol);
}

function replaceLineInMarkdown(content, rawLine, preferredIndex, nextLine) {
  const eol = detectEol(content);
  const scanned = scanMarkdownLines(content);
  const idx = findMatchingLineIndex(scanned, rawLine, preferredIndex);
  if (idx === -1) return null;
  const lines = scanned.map(s => s.line);
  lines[idx] = nextLine;
  return lines.join(eol);
}

function removeLineFromMarkdown(content, rawLine, preferredIndex) {
  const eol = detectEol(content);
  const scanned = scanMarkdownLines(content);
  const idx = findMatchingLineIndex(scanned, rawLine, preferredIndex);
  if (idx === -1) return null;
  const lines = scanned.map(s => s.line);
  lines.splice(idx, 1);
  return lines.join(eol);
}

function moveLineToHeading(content, rawLine, preferredIndex, headingName, nextLine) {
  const removed = removeLineFromMarkdown(content, rawLine, preferredIndex);
  if (removed == null) return null;
  return insertLineUnderHeading(removed, headingName, nextLine);
}

function extractPurchaseFromText(rawText, defaultCurrency = '$') {
  let cleaned = sanitizeSingleLine(rawText)
    .replace(/^>+\s*/, '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^\[[ xX/\-]\]\s+/, '')
    .trim();

  let url = '';

  // Extract first Markdown link (keeping readable label when informative)
  cleaned = cleaned.replace(/\[([^\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, (full, label, target) => {
    const valid = sanitizeUrl(target);
    if (!url && valid) {
      url = valid;
    }
    const cleanLabel = label.trim();
    if (!cleanLabel || cleanLabel.toLowerCase() === 'link' || /^https?:\/\//i.test(cleanLabel)) {
      return ' ';
    }
    return ` ${cleanLabel} `;
  });

  // Extract first bare http(s) URL if not already found
  if (!url) {
    cleaned = cleaned.replace(/https?:\/\/[^\s<>)\]"']+/i, match => {
      const trimmed = match.replace(/[.,;:!?]+$/, '');
      const valid = sanitizeUrl(trimmed);
      if (valid) {
        url = valid;
        return match.slice(trimmed.length);
      }
      return match;
    });
  }

  let price = null;
  let currency = normalizeCurrencySymbol(defaultCurrency, '$');
  let currencyPosition = 'prefix';

  const priceMatch = cleaned.match(INLINE_KNOWN_PRICE_RE);
  if (priceMatch) {
    const parsed = parsePriceToken(priceMatch[1], false);
    if (parsed) {
      price = parsed.price;
      currency = parsed.currency;
      currencyPosition = parsed.currencyPosition;
      const tokenStart = priceMatch.index + priceMatch[0].indexOf(priceMatch[1]);
      const tokenEnd = tokenStart + priceMatch[1].length;
      cleaned = `${cleaned.slice(0, tokenStart)} ${cleaned.slice(tokenEnd)}`;
    }
  }

  const title = cleaned
    .replace(/\(\s*\)/g, ' ')
    .replace(/\[\s*\]/g, ' ')
    .replace(/\s*[—–\-:|]\s*$/g, '')
    .replace(/^\s*[—–\-:|]\s*/g, '')
    .replace(/\s+[—–]\s+/g, ' — ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title,
    price,
    currency,
    currencyPosition,
    url,
  };
}

function buildSavingsSummary(items, locale, today, fallbackCurrency = '$') {
  if (!items || !items.length) return '';
  const t = MESSAGES[locale] || MESSAGES.en;
  const active = sortActiveItems(items.filter(it => !it.done));
  const ready = active.filter(it => it.status === 'ready');
  const cooling = active.filter(it => it.status === 'cooling');
  const skipped = items.filter(it => it.done && it.decision === 'skipped');
  const bought = items.filter(it => it.done && it.decision === 'bought');

  const lines = [
    t.summaryTitle(today),
    t.summarySavedLine(formatCurrencyTotals(skipped, fallbackCurrency), skipped.length),
    t.summaryBoughtLine(formatCurrencyTotals(bought, fallbackCurrency), bought.length),
    t.summaryReadyLine(formatCurrencyTotals(ready, fallbackCurrency), ready.length),
    t.summaryCoolingLine(formatCurrencyTotals(cooling, fallbackCurrency), cooling.length),
  ];

  if (ready.length) {
    lines.push('', t.summaryReadyHeading);
    for (const item of ready) {
      const priceStr = item.price != null ? ` — ${formatPrice(item.price, item.currency, item.currencyPosition)}` : '';
      lines.push(`- ${item.title}${priceStr} (${t.progressDays(item.displayElapsedDays, item.totalDays)})`);
    }
  }

  if (cooling.length) {
    lines.push('', t.summaryCoolingHeading);
    for (const item of cooling) {
      const priceStr = item.price != null ? ` — ${formatPrice(item.price, item.currency, item.currencyPosition)}` : '';
      lines.push(`- ${item.title}${priceStr} (${t.badgeDaysLeft(item.daysLeft)})`);
    }
  }

  return lines.join('\n');
}

function renderIcon(el, name) {
  el.empty();
  if (typeof setIcon === 'function') {
    setIcon(el, name);
  }
}

class ImpulsePauseModal extends Modal {
  constructor(app, plugin, options = {}) {
    super(app);
    this.plugin = plugin;
    this.activeTab = options.initialTab || 'active'; // 'active' | 'ready' | 'skipped' | 'bought'
    this.categoryFilter = '';
    this.formOpen = Boolean(options.openForm);
    this.focusNameOnRender = Boolean(options.openForm);
    this.editingItem = null;
    this.today = getTodayStr();
    this.draft = this.createEmptyDraft(options);
    this.undoStack = [];
    this.items = [];
    this.lastRenderedNoteContent = '';
  }

  createEmptyDraft(prefill = {}) {
    const waitDays = clampInt(
      prefill.prefillWaitDays,
      1,
      90,
      this.plugin.settings.defaultWaitDays
    );
    const baseDate = this.today || getTodayStr();
    const hasPrice = prefill.prefillPrice != null && Number.isFinite(Number(prefill.prefillPrice));
    return {
      title: prefill.prefillTitle || '',
      price: hasPrice ? String(prefill.prefillPrice) : '',
      currency: normalizeCurrencySymbol(prefill.prefillCurrency, this.plugin.settings.currencySymbol),
      currencyPosition: prefill.prefillCurrencyPosition || 'prefix',
      category: SUPPORTED_CATEGORIES.includes(prefill.prefillCategory)
        ? prefill.prefillCategory
        : this.plugin.settings.defaultCategory,
      waitDays,
      unlock: isValidDate(prefill.prefillUnlock) ? prefill.prefillUnlock : addDays(baseDate, waitDays),
      note: prefill.prefillNote || '',
      url: prefill.prefillUrl || '',
    };
  }

  async onOpen() {
    this.modalEl.addClass('impulse-pause-modal');
    const { t } = this.plugin.getLocaleBundle();
    this.setTitle(t.modalTitle);

    this.keyHandler = evt => {
      const tag = evt.target && evt.target.tagName ? evt.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (evt.metaKey || evt.ctrlKey || evt.altKey) return;
      if (evt.key && evt.key.toLowerCase() === 'z' && this.undoStack.length > 0) {
        evt.preventDefault();
        this.performUndo();
      }
    };
    window.addEventListener('keydown', this.keyHandler);

    await this.reloadAndRender();
  }

  onClose() {
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    this.contentEl.empty();
  }

  async reloadAndRender() {
    this.today = getTodayStr();
    const { content, items } = await this.plugin.loadItems(this.today);
    this.lastRenderedNoteContent = content;
    this.items = items;

    if (!this.items.length && !this.editingItem && this.activeTab === 'active') {
      this.formOpen = true;
    }

    this.render();
  }

  getGroupedData() {
    const activeAll = sortActiveItems(this.items.filter(it => !it.done));
    const readyAll = activeAll.filter(it => it.status === 'ready');
    const coolingAll = activeAll.filter(it => it.status === 'cooling');
    const skippedAll = sortDecidedItems(this.items.filter(it => it.done && it.decision === 'skipped'));
    const boughtAll = sortDecidedItems(this.items.filter(it => it.done && it.decision === 'bought'));

    let tabItems = activeAll;
    if (this.activeTab === 'ready') tabItems = readyAll;
    else if (this.activeTab === 'skipped') tabItems = skippedAll;
    else if (this.activeTab === 'bought') tabItems = boughtAll;

    const categoryCounts = new Map();
    for (const cat of SUPPORTED_CATEGORIES) {
      const count = tabItems.filter(it => it.category === cat).length;
      if (count > 0) categoryCounts.set(cat, count);
    }

    if (this.categoryFilter && !categoryCounts.has(this.categoryFilter)) {
      this.categoryFilter = '';
    }

    const visible = this.categoryFilter
      ? tabItems.filter(it => it.category === this.categoryFilter)
      : tabItems;

    return {
      activeAll,
      readyAll,
      coolingAll,
      skippedAll,
      boughtAll,
      tabItems,
      categoryCounts,
      visible,
    };
  }

  render() {
    const { locale, t } = this.plugin.getLocaleBundle();
    const data = this.getGroupedData();
    const { contentEl } = this;
    contentEl.empty();

    const root = contentEl.createDiv({ cls: 'impulse-pause' });
    this.renderTopBar(root, locale, t);
    this.renderHeroStrip(root, t, data);

    if (this.formOpen) {
      this.renderForm(root, t);
    }

    this.renderTabsRow(root, t, data);

    if (data.categoryCounts.size >= 2) {
      this.renderCategoryChips(root, t, data);
    }

    const listEl = root.createDiv({ cls: 'impulse-pause-list' });
    if (!data.visible.length) {
      this.renderEmptyState(listEl, t, data);
    } else {
      for (const item of data.visible) {
        if (item.done) {
          this.renderDecidedCard(listEl, t, item);
        } else {
          this.renderActiveCard(listEl, t, item);
        }
      }
    }

    if (this.focusNameOnRender) {
      this.focusNameOnRender = false;
      const input = root.querySelector('.impulse-pause-name-input');
      if (input && typeof input.focus === 'function') {
        input.focus();
      }
    }
  }

  renderTopBar(root, locale, t) {
    const bar = root.createDiv({ cls: 'impulse-pause-topbar' });
    const left = bar.createDiv({ cls: 'impulse-pause-top-left' });
    left.createSpan({
      cls: 'impulse-pause-date',
      text: formatHeadingDate(this.today, locale),
    });

    const right = bar.createDiv({ cls: 'impulse-pause-top-right' });
    const toggleBtn = right.createEl('button', {
      type: 'button',
      cls: `impulse-pause-add-toggle${this.formOpen ? ' is-active' : ''}`,
      attr: { 'aria-expanded': String(this.formOpen) },
    });
    renderIcon(toggleBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), this.formOpen ? 'minus' : 'plus');
    toggleBtn.createSpan({ text: t.btnPauseToggle });
    toggleBtn.addEventListener('click', () => {
      if (this.formOpen) {
        this.formOpen = false;
        this.editingItem = null;
        this.draft = this.createEmptyDraft();
      } else {
        this.editingItem = null;
        this.draft = this.createEmptyDraft();
        this.formOpen = true;
        this.focusNameOnRender = true;
      }
      this.render();
    });

    const openNoteBtn = right.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-icon-btn',
      attr: { 'aria-label': t.btnOpenNoteTitle, title: t.btnOpenNoteTitle },
    });
    renderIcon(openNoteBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'file-text');
    openNoteBtn.addEventListener('click', async () => {
      await this.plugin.openNote();
      this.close();
    });

    const settingsBtn = right.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-icon-btn',
      attr: { 'aria-label': t.btnSettingsTitle, title: t.btnSettingsTitle },
    });
    renderIcon(settingsBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'settings');
    settingsBtn.addEventListener('click', () => {
      if (this.app.setting && typeof this.app.setting.open === 'function') {
        this.close();
        this.app.setting.open();
        if (typeof this.app.setting.openTabById === 'function') {
          this.app.setting.openTabById(this.plugin.manifest.id);
        }
      }
    });
  }

  renderHeroStrip(root, t, data) {
    const fallback = this.plugin.settings.currencySymbol;
    const strip = root.createDiv({ cls: 'impulse-pause-hero' });

    const savedCard = strip.createDiv({ cls: 'impulse-pause-kpi is-saved' });
    savedCard.createDiv({ cls: 'impulse-pause-kpi-label', text: t.heroSavedLabel });
    savedCard.createDiv({
      cls: 'impulse-pause-kpi-value',
      text: formatCurrencyTotals(data.skippedAll, fallback),
    });
    savedCard.createDiv({
      cls: 'impulse-pause-kpi-sub',
      text: t.heroSavedSub(data.skippedAll.length),
    });

    const readyCard = strip.createDiv({
      cls: `impulse-pause-kpi is-ready${data.readyAll.length > 0 ? ' has-items' : ''}`,
    });
    readyCard.createDiv({ cls: 'impulse-pause-kpi-label', text: t.heroReadyLabel });
    readyCard.createDiv({
      cls: 'impulse-pause-kpi-value',
      text: String(data.readyAll.length),
    });
    readyCard.createDiv({
      cls: 'impulse-pause-kpi-sub',
      text: t.heroReadySub(formatCurrencyTotals(data.readyAll, fallback)),
    });

    const coolingCard = strip.createDiv({ cls: 'impulse-pause-kpi is-cooling' });
    coolingCard.createDiv({ cls: 'impulse-pause-kpi-label', text: t.heroCoolingLabel });
    coolingCard.createDiv({
      cls: 'impulse-pause-kpi-value',
      text: String(data.coolingAll.length),
    });
    coolingCard.createDiv({
      cls: 'impulse-pause-kpi-sub',
      text: t.heroCoolingSub(formatCurrencyTotals(data.coolingAll, fallback)),
    });
  }

  renderForm(root, t) {
    const form = root.createEl('form', { cls: 'impulse-pause-form' });
    const head = form.createDiv({ cls: 'impulse-pause-form-head' });
    head.createSpan({
      cls: 'impulse-pause-form-title',
      text: this.editingItem ? t.formHeadingEdit : t.formHeadingAdd,
    });

    // Row 1: Item name + Price + Category
    const row1 = form.createDiv({ cls: 'impulse-pause-form-row-main' });

    const nameField = row1.createDiv({ cls: 'impulse-pause-field' });
    nameField.createEl('label', { text: t.labelName, attr: { for: 'ip-name-input' } });
    const nameInput = nameField.createEl('input', {
      type: 'text',
      cls: 'impulse-pause-name-input',
      value: this.draft.title,
      attr: { id: 'ip-name-input', placeholder: t.placeholderName },
    });
    nameInput.addEventListener('input', () => {
      this.draft.title = nameInput.value;
    });

    const priceField = row1.createDiv({ cls: 'impulse-pause-field' });
    priceField.createEl('label', { text: t.labelPrice, attr: { for: 'ip-price-input' } });
    const priceWrap = priceField.createDiv({ cls: 'impulse-pause-price-wrap' });
    priceWrap.createSpan({ cls: 'impulse-pause-currency-prefix', text: this.draft.currency });
    const priceInput = priceWrap.createEl('input', {
      type: 'number',
      cls: 'impulse-pause-price-input',
      value: this.draft.price,
      attr: {
        id: 'ip-price-input',
        placeholder: t.placeholderPrice,
        min: '0',
        step: isZeroDecimalCurrency(this.draft.currency) ? '1' : '0.01',
        inputmode: 'decimal',
      },
    });
    priceInput.addEventListener('input', () => {
      this.draft.price = priceInput.value;
    });

    const catField = row1.createDiv({ cls: 'impulse-pause-field' });
    catField.createEl('label', { text: t.labelCategory, attr: { for: 'ip-category-select' } });
    const catSelect = catField.createEl('select', {
      cls: 'impulse-pause-category-select',
      attr: { id: 'ip-category-select' },
    });
    for (const cat of SUPPORTED_CATEGORIES) {
      const opt = catSelect.createEl('option', { value: cat, text: getCategoryLabel(t, cat) });
      if (cat === this.draft.category) opt.selected = true;
    }
    catSelect.addEventListener('change', () => {
      this.draft.category = SUPPORTED_CATEGORIES.includes(catSelect.value) ? catSelect.value : 'other';
    });

    // Row 2: Wait presets + unlock date picker
    const row2 = form.createDiv({ cls: 'impulse-pause-form-row-wait' });
    const waitGroup = row2.createDiv({ cls: 'impulse-pause-wait-group' });
    waitGroup.createEl('label', { text: t.labelWait });
    const presetControls = waitGroup.createDiv({ cls: 'impulse-pause-date-controls' });
    const baseDate = this.editingItem ? this.editingItem.added : this.today;
    const presetButtons = [];

    let unlockInput = null;
    for (const days of WAIT_PRESETS) {
      const btn = presetControls.createEl('button', {
        type: 'button',
        cls: `impulse-pause-preset-btn${this.draft.waitDays === days ? ' is-active' : ''}`,
        text: t.presetDays(days),
        attr: { 'data-days': String(days) },
      });
      btn.addEventListener('click', () => {
        this.draft.waitDays = days;
        this.draft.unlock = addDays(baseDate, days);
        if (unlockInput) unlockInput.value = this.draft.unlock;
        for (const entry of presetButtons) {
          entry.btn.toggleClass('is-active', entry.days === days);
        }
      });
      presetButtons.push({ days, btn });
    }
    unlockInput = presetControls.createEl('input', {
      type: 'date',
      cls: 'impulse-pause-unlock-input',
      value: this.draft.unlock,
      attr: { 'aria-label': t.labelUnlock },
    });
    unlockInput.addEventListener('change', () => {
      if (isValidDate(unlockInput.value)) {
        this.draft.unlock = unlockInput.value;
        const computed = Math.max(1, diffDays(baseDate, unlockInput.value));
        this.draft.waitDays = computed;
        for (const entry of presetButtons) {
          entry.btn.toggleClass('is-active', entry.days === computed);
        }
      }
    });

    // Row 3: Reason + URL
    const row3 = form.createDiv({ cls: 'impulse-pause-form-row-extra' });

    const noteField = row3.createDiv({ cls: 'impulse-pause-field' });
    noteField.createEl('label', { text: t.labelNote, attr: { for: 'ip-note-input' } });
    const noteInput = noteField.createEl('input', {
      type: 'text',
      cls: 'impulse-pause-note-input',
      value: this.draft.note,
      attr: { id: 'ip-note-input', placeholder: t.placeholderNote },
    });
    noteInput.addEventListener('input', () => {
      this.draft.note = noteInput.value;
    });

    const urlField = row3.createDiv({ cls: 'impulse-pause-field' });
    urlField.createEl('label', { text: t.labelUrl, attr: { for: 'ip-url-input' } });
    const urlInput = urlField.createEl('input', {
      type: 'url',
      cls: 'impulse-pause-url-input',
      value: this.draft.url,
      attr: { id: 'ip-url-input', placeholder: t.placeholderUrl },
    });
    urlInput.addEventListener('input', () => {
      this.draft.url = urlInput.value;
    });

    // Actions
    const actions = form.createDiv({ cls: 'impulse-pause-form-actions' });
    const cancelBtn = actions.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-btn-ghost',
      text: t.btnCancel,
    });
    cancelBtn.addEventListener('click', () => {
      this.formOpen = false;
      this.editingItem = null;
      this.draft = this.createEmptyDraft();
      this.render();
    });

    actions.createEl('button', {
      type: 'submit',
      cls: 'mod-cta impulse-pause-btn-submit',
      text: this.editingItem ? t.btnSubmitSave : t.btnSubmitAdd,
    });

    form.addEventListener('submit', async evt => {
      evt.preventDefault();
      await this.handleFormSubmit();
    });
  }

  async handleFormSubmit() {
    const { t } = this.plugin.getLocaleBundle();
    const title = sanitizeSingleLine(this.draft.title);
    if (!title) {
      new Notice(t.noticeRequiredName);
      return;
    }

    let price = null;
    const rawPrice = String(this.draft.price || '').trim();
    if (rawPrice !== '') {
      const parsed = parsePriceNumber(rawPrice);
      if (parsed === null) {
        new Notice(t.noticeInvalidPrice);
        return;
      }
      price = parsed;
    }

    const rawUrl = String(this.draft.url || '').trim();
    let url = '';
    if (rawUrl !== '') {
      url = sanitizeUrl(rawUrl);
      if (!url) {
        new Notice(t.noticeInvalidUrl);
        return;
      }
    }

    const added = this.editingItem ? this.editingItem.added : this.today;
    const unlock = isValidDate(this.draft.unlock)
      ? this.draft.unlock
      : addDays(added, this.draft.waitDays || this.plugin.settings.defaultWaitDays);
    const waitDays = Math.max(1, diffDays(added, unlock) || this.draft.waitDays || 1);
    const category = SUPPORTED_CATEGORIES.includes(this.draft.category) ? this.draft.category : 'other';
    const note = sanitizeNoteText(this.draft.note);

    let ok;
    if (this.editingItem) {
      const updated = {
        ...this.editingItem,
        title,
        price,
        currency: this.draft.currency,
        currencyPosition: this.draft.currencyPosition,
        category,
        unlock,
        waitDays,
        note,
        url,
      };
      ok = await this.commitMutation(
        () => this.plugin.updateItem(this.editingItem, updated),
        t.noticeSaved
      );
    } else {
      const created = {
        title,
        price,
        currency: this.draft.currency,
        currencyPosition: this.draft.currencyPosition,
        category,
        added,
        unlock,
        waitDays,
        note,
        url,
        done: false,
        decision: 'cooling',
        decided: '',
      };
      ok = await this.commitMutation(
        () => this.plugin.addItem(created),
        t.noticeAdded
      );
      if (ok && (this.activeTab === 'skipped' || this.activeTab === 'bought')) {
        this.activeTab = 'active';
      }
    }

    if (ok) {
      this.formOpen = false;
      this.editingItem = null;
      this.draft = this.createEmptyDraft();
    }
    await this.reloadAndRender();
  }

  renderTabsRow(root, t, data) {
    const row = root.createDiv({ cls: 'impulse-pause-tabs-row' });
    const segment = row.createDiv({ cls: 'impulse-pause-segment', attr: { role: 'tablist' } });

    const tabs = [
      { id: 'active', label: t.tabActive(data.activeAll.length) },
      { id: 'ready', label: t.tabReady(data.readyAll.length) },
      { id: 'skipped', label: t.tabSkipped(data.skippedAll.length) },
      { id: 'bought', label: t.tabBought(data.boughtAll.length) },
    ];

    for (const tab of tabs) {
      const isActive = this.activeTab === tab.id;
      const btn = segment.createEl('button', {
        type: 'button',
        cls: `impulse-pause-seg-btn${isActive ? ' is-active' : ''}`,
        text: tab.label,
        attr: { role: 'tab', 'aria-selected': String(isActive), 'data-tab': tab.id },
      });
      btn.addEventListener('click', () => {
        this.activeTab = tab.id;
        this.categoryFilter = '';
        this.render();
      });
    }

    if (this.undoStack.length > 0) {
      const undoBtn = row.createEl('button', {
        type: 'button',
        cls: 'impulse-pause-undo-btn',
        attr: { title: t.btnUndoTitle, 'aria-label': t.btnUndoTitle },
      });
      renderIcon(undoBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'undo-2');
      undoBtn.createSpan({ text: t.btnUndo });
      undoBtn.addEventListener('click', () => this.performUndo());
    }
  }

  renderCategoryChips(root, t, data) {
    const bar = root.createDiv({ cls: 'impulse-pause-chips' });
    const allBtn = bar.createEl('button', {
      type: 'button',
      cls: `impulse-pause-chip${this.categoryFilter === '' ? ' is-active' : ''}`,
      text: t.filterAll,
      attr: { 'data-category': '' },
    });
    allBtn.addEventListener('click', () => {
      this.categoryFilter = '';
      this.render();
    });

    for (const [cat, count] of data.categoryCounts.entries()) {
      const btn = bar.createEl('button', {
        type: 'button',
        cls: `impulse-pause-chip${this.categoryFilter === cat ? ' is-active' : ''}`,
        text: `${getCategoryLabel(t, cat)} (${count})`,
        attr: { 'data-category': cat },
      });
      btn.addEventListener('click', () => {
        this.categoryFilter = this.categoryFilter === cat ? '' : cat;
        this.render();
      });
    }
  }

  renderActiveCard(listEl, t, item) {
    const isReady = item.status === 'ready';
    const card = listEl.createDiv({
      cls: `impulse-pause-card${isReady ? ' is-ready' : ' is-cooling'}`,
    });

    // Header
    const head = card.createDiv({ cls: 'impulse-pause-card-head' });
    const badges = head.createDiv({ cls: 'impulse-pause-card-badges' });
    badges.createSpan({
      cls: `impulse-pause-cat-badge is-cat-${item.category}`,
      text: getCategoryLabel(t, item.category),
    });

    const statusText = isReady
      ? (item.daysReady > 0 ? t.badgeReadyPast(item.daysReady) : t.badgeReady)
      : t.badgeDaysLeft(item.daysLeft);
    badges.createSpan({
      cls: `impulse-pause-status-badge${isReady ? ' is-ready' : ' is-cooling'}`,
      text: statusText,
    });
    badges.createSpan({
      cls: 'impulse-pause-meta-text',
      text: t.metaAdded(item.added),
    });

    const right = head.createDiv({ cls: 'impulse-pause-card-right' });
    const priceText = item.price != null ? formatPrice(item.price, item.currency, item.currencyPosition) : '';
    if (priceText) {
      right.createSpan({ cls: 'impulse-pause-price-tag', text: priceText });
    }

    const tools = right.createDiv({ cls: 'impulse-pause-card-tools' });
    const editBtn = tools.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-mini-icon-btn',
      attr: { 'aria-label': t.btnEditTitle, title: t.btnEditTitle },
    });
    renderIcon(editBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'pencil');
    editBtn.addEventListener('click', () => {
      this.editingItem = item;
      this.draft = {
        title: item.title,
        price: item.price != null ? String(item.price) : '',
        currency: item.currency,
        currencyPosition: item.currencyPosition,
        category: item.category,
        waitDays: item.waitDays,
        unlock: item.unlock,
        note: item.note || '',
        url: item.url || '',
      };
      this.formOpen = true;
      this.focusNameOnRender = true;
      this.render();
    });

    const delBtn = tools.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-mini-icon-btn is-danger',
      attr: { 'aria-label': t.btnDeleteTitle, title: t.btnDeleteTitle },
    });
    renderIcon(delBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'trash-2');
    delBtn.addEventListener('click', async () => {
      await this.commitMutation(() => this.plugin.deleteItem(item), t.noticeDeleted);
      await this.reloadAndRender();
    });

    // Body
    const body = card.createDiv({ cls: 'impulse-pause-card-body' });
    const textWrap = body.createDiv({ cls: 'impulse-pause-card-text' });
    textWrap.createDiv({ cls: 'impulse-pause-card-title', text: item.title });
    if (item.note) {
      textWrap.createDiv({ cls: 'impulse-pause-card-note', text: item.note });
    }
    this.appendLinkChip(body, t, item.url);

    // Progress bar
    const progressRow = card.createDiv({ cls: 'impulse-pause-progress-row' });
    const track = progressRow.createDiv({ cls: 'impulse-pause-progress-track' });
    const fill = track.createDiv({
      cls: `impulse-pause-progress-fill${isReady ? ' is-ready' : ''}`,
    });
    fill.style.setProperty('--ip-progress', `${item.progress}%`);
    progressRow.createSpan({
      cls: `impulse-pause-progress-label${isReady ? ' is-ready' : ''}`,
      text: t.progressDays(item.displayElapsedDays, item.totalDays),
    });

    // Actions
    const actions = card.createDiv({ cls: 'impulse-pause-card-actions' });
    const skipBtn = actions.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-action-btn is-skip',
      attr: { 'data-action': 'skip' },
    });
    renderIcon(skipBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'check');
    skipBtn.createSpan({
      text: priceText ? t.btnSkipWithPrice(priceText) : t.btnSkipPlain,
    });
    skipBtn.addEventListener('click', async () => {
      const msg = priceText ? t.noticeSkippedWithPrice(priceText) : t.noticeSkippedPlain;
      await this.commitMutation(() => this.plugin.markDecision(item, 'skipped', this.today), msg);
      await this.reloadAndRender();
    });

    const extendDays = this.plugin.settings.extendDays;
    const waitBtn = actions.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-action-btn is-extend',
      attr: { 'data-action': 'extend' },
    });
    renderIcon(waitBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'clock');
    waitBtn.createSpan({ text: t.btnWaitExtend(extendDays) });
    waitBtn.addEventListener('click', async () => {
      await this.commitMutation(
        () => this.plugin.extendItem(item, extendDays, this.today),
        t.noticeExtended(extendDays)
      );
      await this.reloadAndRender();
    });

    const boughtBtn = actions.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-action-btn is-bought',
      attr: { 'data-action': 'bought' },
    });
    renderIcon(boughtBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'shopping-bag');
    boughtBtn.createSpan({ text: t.btnBought });
    boughtBtn.addEventListener('click', async () => {
      await this.commitMutation(
        () => this.plugin.markDecision(item, 'bought', this.today),
        t.noticeBought
      );
      await this.reloadAndRender();
    });
  }

  renderDecidedCard(listEl, t, item) {
    const isSkipped = item.decision === 'skipped';
    const card = listEl.createDiv({
      cls: `impulse-pause-card is-decided ${isSkipped ? 'is-skipped' : 'is-bought'}`,
    });

    const head = card.createDiv({ cls: 'impulse-pause-card-head' });
    const badges = head.createDiv({ cls: 'impulse-pause-card-badges' });
    badges.createSpan({
      cls: `impulse-pause-cat-badge is-cat-${item.category}`,
      text: getCategoryLabel(t, item.category),
    });
    const decidedDate = item.decided || item.unlock || item.added;
    badges.createSpan({
      cls: 'impulse-pause-meta-text',
      text: isSkipped ? t.metaSkipped(decidedDate, item.daysWaited) : t.metaBought(decidedDate, item.daysWaited),
    });

    const priceText = item.price != null ? formatPrice(item.price, item.currency, item.currencyPosition) : '';
    if (priceText) {
      head.createSpan({
        cls: isSkipped ? 'impulse-pause-saved-badge' : 'impulse-pause-price-tag is-muted',
        text: isSkipped ? t.savedPriceTag(priceText) : priceText,
      });
    }

    const body = card.createDiv({ cls: 'impulse-pause-card-body' });
    const textWrap = body.createDiv({ cls: 'impulse-pause-card-text' });
    textWrap.createDiv({ cls: 'impulse-pause-card-title', text: item.title });
    if (item.note) {
      textWrap.createDiv({ cls: 'impulse-pause-card-note', text: item.note });
    }
    this.appendLinkChip(body, t, item.url);

    const actions = card.createDiv({ cls: 'impulse-pause-card-actions' });
    const reopenBtn = actions.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-action-btn is-compact',
      attr: { 'data-action': 'reopen' },
    });
    renderIcon(reopenBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'rotate-ccw');
    reopenBtn.createSpan({ text: t.btnReopen });
    reopenBtn.addEventListener('click', async () => {
      await this.commitMutation(() => this.plugin.reopenItem(item), t.noticeReopened);
      await this.reloadAndRender();
    });

    const delBtn = actions.createEl('button', {
      type: 'button',
      cls: 'impulse-pause-action-btn is-compact is-danger',
      attr: { 'data-action': 'delete' },
    });
    renderIcon(delBtn.createSpan({ cls: 'impulse-pause-btn-icon' }), 'trash-2');
    delBtn.createSpan({ text: t.btnDelete });
    delBtn.addEventListener('click', async () => {
      await this.commitMutation(() => this.plugin.deleteItem(item), t.noticeDeleted);
      await this.reloadAndRender();
    });
  }

  appendLinkChip(container, t, rawUrl) {
    const safeUrl = sanitizeUrl(rawUrl);
    if (!safeUrl) return;
    const link = container.createEl('a', {
      cls: 'impulse-pause-link-chip',
      href: safeUrl,
      attr: {
        target: '_blank',
        rel: 'noopener noreferrer',
      },
    });
    renderIcon(link.createSpan({ cls: 'impulse-pause-btn-icon' }), 'arrow-up-right');
    link.createSpan({ text: t.linkLabel });
  }

  renderEmptyState(listEl, t, data) {
    const box = listEl.createDiv({ cls: 'impulse-pause-empty' });
    const iconWrap = box.createDiv({ cls: 'impulse-pause-empty-icon' });
    let iconName = 'timer';
    let title = t.emptyActiveTitle;
    let desc = t.emptyActiveDesc;

    if (this.activeTab === 'ready') {
      iconName = 'clock';
      title = t.emptyReadyTitle;
      desc = t.emptyReadyDesc;
    } else if (this.activeTab === 'skipped') {
      iconName = 'check-circle-2';
      title = t.emptySkippedTitle;
      desc = t.emptySkippedDesc;
    } else if (this.activeTab === 'bought') {
      iconName = 'shopping-bag';
      title = t.emptyBoughtTitle;
      desc = t.emptyBoughtDesc;
    }

    renderIcon(iconWrap, iconName);
    box.createDiv({ cls: 'impulse-pause-empty-title', text: title });
    box.createDiv({ cls: 'impulse-pause-empty-desc', text: desc });

    if (this.activeTab === 'ready' && data.activeAll.length > 0) {
      const btn = box.createEl('button', {
        type: 'button',
        cls: 'impulse-pause-btn-ghost',
        text: t.btnShowActive,
      });
      btn.addEventListener('click', () => {
        this.activeTab = 'active';
        this.categoryFilter = '';
        this.render();
      });
    } else if (this.activeTab === 'active' && !this.formOpen) {
      const btn = box.createEl('button', {
        type: 'button',
        cls: 'mod-cta impulse-pause-btn-submit',
        text: t.btnAddFirst,
      });
      btn.addEventListener('click', () => {
        this.editingItem = null;
        this.draft = this.createEmptyDraft();
        this.formOpen = true;
        this.focusNameOnRender = true;
        this.render();
      });
    }
  }

  async commitMutation(mutator, successNotice) {
    const { t } = this.plugin.getLocaleBundle();
    const res = await mutator();
    if (!res || !res.ok) {
      new Notice(t.noticeConflict);
      return false;
    }
    this.undoStack.push({
      previousContent: res.previousContent,
      expectedContent: res.nextContent,
      existedBefore: res.existedBefore,
    });
    if (this.undoStack.length > 20) {
      this.undoStack.shift();
    }
    if (successNotice) new Notice(successNotice);
    return true;
  }

  async performUndo() {
    const { t } = this.plugin.getLocaleBundle();
    const entry = this.undoStack.pop();
    if (!entry) return;
    const ok = await this.plugin.restoreSnapshot(entry);
    new Notice(ok ? t.noticeUndoOk : t.noticeUndoFail);
    await this.reloadAndRender();
  }
}

class ImpulsePauseSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    const { t } = this.plugin.getLocaleBundle();
    containerEl.empty();

    new Setting(containerEl).setName(t.settingsStorageHeading).setHeading();

    new Setting(containerEl)
      .setName(t.settingsLanguageName)
      .setDesc(t.settingsLanguageDesc)
      .addDropdown(dd => dd
        .addOption('auto', t.settingsLanguageAuto)
        .addOption('en', t.settingsLanguageEn)
        .addOption('zh', t.settingsLanguageZh)
        .addOption('de', t.settingsLanguageDe)
        .addOption('ru', t.settingsLanguageRu)
        .addOption('ja', t.settingsLanguageJa)
        .setValue(this.plugin.settings.language)
        .onChange(async value => {
          this.plugin.settings.language = value;
          await this.plugin.saveSettings();
          this.plugin.refreshStatusBar();
          this.display();
        }));

    new Setting(containerEl)
      .setName(t.settingsNotePathName)
      .setDesc(t.settingsNotePathDesc)
      .addText(text => text
        .setPlaceholder(DEFAULT_SETTINGS.notePath)
        .setValue(this.plugin.settings.notePath)
        .onChange(async value => {
          this.plugin.settings.notePath = value.trim() || DEFAULT_SETTINGS.notePath;
          await this.plugin.saveSettings();
          this.plugin.refreshStatusBar();
        }));

    new Setting(containerEl)
      .setName(t.settingsCurrencyName)
      .setDesc(t.settingsCurrencyDesc)
      .addDropdown(dd => {
        for (const sym of SUPPORTED_CURRENCIES) {
          dd.addOption(sym, sym);
        }
        dd.setValue(this.plugin.settings.currencySymbol)
          .onChange(async value => {
            this.plugin.settings.currencySymbol = SUPPORTED_CURRENCIES.includes(value)
              ? value
              : DEFAULT_SETTINGS.currencySymbol;
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName(t.settingsStatusBarName)
      .setDesc(t.settingsStatusBarDesc)
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showStatusBar)
        .onChange(async value => {
          this.plugin.settings.showStatusBar = value;
          await this.plugin.saveSettings();
          this.plugin.refreshStatusBar();
        }));

    new Setting(containerEl).setName(t.settingsDefaultsHeading).setHeading();

    new Setting(containerEl)
      .setName(t.settingsWaitDaysName)
      .setDesc(t.settingsWaitDaysDesc)
      .addText(text => text
        .setPlaceholder(String(DEFAULT_SETTINGS.defaultWaitDays))
        .setValue(String(this.plugin.settings.defaultWaitDays))
        .onChange(async value => {
          this.plugin.settings.defaultWaitDays = clampInt(
            value,
            1,
            90,
            DEFAULT_SETTINGS.defaultWaitDays
          );
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName(t.settingsExtendDaysName)
      .setDesc(t.settingsExtendDaysDesc)
      .addText(text => text
        .setPlaceholder(String(DEFAULT_SETTINGS.extendDays))
        .setValue(String(this.plugin.settings.extendDays))
        .onChange(async value => {
          this.plugin.settings.extendDays = clampInt(
            value,
            1,
            30,
            DEFAULT_SETTINGS.extendDays
          );
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName(t.settingsCategoryName)
      .setDesc(t.settingsCategoryDesc)
      .addDropdown(dd => {
        for (const cat of SUPPORTED_CATEGORIES) {
          dd.addOption(cat, getCategoryLabel(t, cat));
        }
        dd.setValue(this.plugin.settings.defaultCategory)
          .onChange(async value => {
            this.plugin.settings.defaultCategory = SUPPORTED_CATEGORIES.includes(value)
              ? value
              : DEFAULT_SETTINGS.defaultCategory;
            await this.plugin.saveSettings();
          });
      });

    const fundingUrl = this.plugin.getPrimaryFundingUrl();
    if (fundingUrl) {
      new Setting(containerEl).setName(t.settingsSupportHeading).setHeading();
      new Setting(containerEl)
        .setName(t.settingsSupportName)
        .setDesc(t.settingsSupportDesc)
        .addButton(btn => btn
          .setButtonText(t.settingsSupportBtn)
          .onClick(() => {
            window.open(fundingUrl, '_blank', 'noopener,noreferrer');
          }));
    }
  }
}

class ImpulsePausePlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    const { t } = this.getLocaleBundle();

    this.addRibbonIcon('timer', t.ribbonTitle, () => {
      this.openList();
    });

    this.addCommand({
      id: 'open-list',
      name: t.cmdOpenList,
      callback: () => this.openList(),
    });

    this.addCommand({
      id: 'pause-item',
      name: t.cmdPauseItem,
      callback: () => this.openList({ openForm: true }),
    });

    this.addCommand({
      id: 'pause-selection',
      name: t.cmdPauseSelection,
      editorCallback: editor => {
        const selected = editor.getSelection();
        const raw = selected && selected.trim()
          ? selected.split(/\r?\n/)[0]
          : editor.getLine(editor.getCursor().line);
        const extracted = extractPurchaseFromText(raw, this.settings.currencySymbol);
        this.openList({
          openForm: true,
          prefillTitle: extracted.title,
          prefillPrice: extracted.price,
          prefillCurrency: extracted.currency,
          prefillCurrencyPosition: extracted.currencyPosition,
          prefillUrl: extracted.url,
        });
      },
    });

    this.addCommand({
      id: 'copy-summary',
      name: t.cmdCopySummary,
      callback: () => this.copySummaryCommand(),
    });

    this.addSettingTab(new ImpulsePauseSettingTab(this.app, this));

    this.statusBarEl = null;
    if (!Platform || !Platform.isMobile) {
      if (typeof this.addStatusBarItem === 'function') {
        this.statusBarEl = this.addStatusBarItem();
        this.statusBarEl.addClass('impulse-pause-status-bar');
        this.statusBarEl.addEventListener('click', () => this.openList());
      }
    }

    const onVaultChange = file => {
      if (file && file.path === this.getNotePath()) {
        this.refreshStatusBar();
      }
    };
    this.registerEvent(this.app.vault.on('modify', onVaultChange));
    this.registerEvent(this.app.vault.on('create', onVaultChange));
    this.registerEvent(this.app.vault.on('delete', onVaultChange));
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
      const target = this.getNotePath();
      if ((file && file.path === target) || oldPath === target) {
        this.refreshStatusBar();
      }
    }));

    this.app.workspace.onLayoutReady(() => {
      this.refreshStatusBar();
    });
  }

  getLocaleBundle() {
    const locale = resolveLocale(this.settings && this.settings.language);
    return { locale, t: MESSAGES[locale] || MESSAGES.en };
  }

  getNotePath() {
    return normalizeNotePath(this.settings.notePath, DEFAULT_SETTINGS.notePath);
  }

  getPrimaryFundingUrl() {
    const raw = this.manifest && this.manifest.fundingUrl;
    if (typeof raw === 'string') return sanitizeUrl(raw);
    if (raw && typeof raw === 'object') {
      const first = Object.values(raw).map(v => sanitizeUrl(v)).find(Boolean);
      if (first) return first;
    }
    return '';
  }

  async loadSettings() {
    const loaded = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded || {});
    this.settings.notePath = String(this.settings.notePath || '').trim() || DEFAULT_SETTINGS.notePath;
    if (!SUPPORTED_CURRENCIES.includes(this.settings.currencySymbol)) {
      this.settings.currencySymbol = DEFAULT_SETTINGS.currencySymbol;
    }
    this.settings.defaultWaitDays = clampInt(
      this.settings.defaultWaitDays,
      1,
      90,
      DEFAULT_SETTINGS.defaultWaitDays
    );
    this.settings.extendDays = clampInt(
      this.settings.extendDays,
      1,
      30,
      DEFAULT_SETTINGS.extendDays
    );
    if (!SUPPORTED_CATEGORIES.includes(this.settings.defaultCategory)) {
      this.settings.defaultCategory = DEFAULT_SETTINGS.defaultCategory;
    }
    this.settings.showStatusBar = Boolean(this.settings.showStatusBar);
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  openList(options = {}) {
    const modal = new ImpulsePauseModal(this.app, this, options);
    modal.open();
    return modal;
  }

  async copyText(text) {
    const { t } = this.getLocaleBundle();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through
    }
    new Notice(t.noticeClipboardFail);
    return false;
  }

  async copySummaryCommand() {
    const { locale, t } = this.getLocaleBundle();
    const today = getTodayStr();
    const { items } = await this.loadItems(today);
    if (!items.length) {
      new Notice(t.noticeNothingToCopy);
      return '';
    }
    const summary = buildSavingsSummary(items, locale, today, this.settings.currencySymbol);
    const ok = await this.copyText(summary);
    if (ok) {
      new Notice(t.noticeCopiedSummary);
    }
    return ok ? summary : '';
  }

  async refreshStatusBar() {
    if (!this.statusBarEl) return;
    if (!this.settings.showStatusBar) {
      this.statusBarEl.empty();
      this.statusBarEl.removeClass('is-visible', 'is-ready');
      return;
    }
    try {
      const today = getTodayStr();
      const { items } = await this.loadItems(today);
      const active = items.filter(it => !it.done);
      const ready = active.filter(it => it.status === 'ready');
      const { t } = this.getLocaleBundle();

      this.statusBarEl.empty();
      if (!active.length) {
        this.statusBarEl.removeClass('is-visible', 'is-ready');
        return;
      }
      this.statusBarEl.addClass('is-visible');
      this.statusBarEl.toggleClass('is-ready', ready.length > 0);
      const iconSpan = this.statusBarEl.createSpan({ cls: 'impulse-pause-sb-icon' });
      renderIcon(iconSpan, 'timer');
      this.statusBarEl.createSpan({
        text: ready.length > 0 ? t.statusBarReady(ready.length) : t.statusBarCooling(active.length),
      });
    } catch {
      // ignore status bar refresh errors
    }
  }

  getNoteFile() {
    const filePath = this.getNotePath();
    const abstract = this.app.vault.getFileByPath
      ? this.app.vault.getFileByPath(filePath)
      : this.app.vault.getAbstractFileByPath(filePath);
    return abstract instanceof TFile ? abstract : null;
  }

  async loadItems(today = getTodayStr()) {
    const file = this.getNoteFile();
    if (!file) {
      return { content: '', items: [] };
    }
    const content = await this.app.vault.read(file);
    const parsed = parsePurchaseMarkdown(
      content,
      today,
      this.settings.currencySymbol,
      this.settings.defaultWaitDays
    ).map(it => computeItemMeta(it, today));
    return { content, items: parsed };
  }

  async ensureParentFolders(filePath) {
    const { vault } = this.app;
    const segments = normalizePath(filePath).split('/').slice(0, -1);
    let current = '';
    for (const seg of segments) {
      current = current ? `${current}/${seg}` : seg;
      const exists = vault.getFolderByPath
        ? vault.getFolderByPath(current)
        : vault.getAbstractFileByPath(current);
      if (exists) continue;
      try {
        await vault.createFolder(current);
      } catch (error) {
        const recheck = vault.getFolderByPath
          ? vault.getFolderByPath(current)
          : vault.getAbstractFileByPath(current);
        if (!recheck) throw error;
      }
    }
  }

  async openNote() {
    const filePath = this.getNotePath();
    let file = this.getNoteFile();
    if (!file) {
      await this.ensureParentFolders(filePath);
      file = await this.app.vault.create(filePath, createInitialMarkdown(''));
    }
    const leaf = this.app.workspace.getLeaf(false);
    await leaf.openFile(file);
  }

  async addItem(newItem) {
    const filePath = this.getNotePath();
    const line = serializePurchaseItem(newItem);
    const file = this.getNoteFile();

    if (!file) {
      await this.ensureParentFolders(filePath);
      const nextContent = createInitialMarkdown(line);
      await this.app.vault.create(filePath, nextContent);
      await this.refreshStatusBar();
      return { ok: true, existedBefore: false, previousContent: '', nextContent };
    }

    let previousContent = '';
    let nextContent = '';
    await this.app.vault.process(file, content => {
      previousContent = content;
      nextContent = insertLineUnderHeading(content, 'Cooling', line);
      return nextContent;
    });
    await this.refreshStatusBar();
    return { ok: true, existedBefore: true, previousContent, nextContent };
  }

  async updateItem(oldItem, updatedItem) {
    const file = this.getNoteFile();
    if (!file) return { ok: false };
    const nextLine = serializePurchaseItem(updatedItem);
    let ok = false;
    let previousContent = '';
    let nextContent = '';

    await this.app.vault.process(file, content => {
      previousContent = content;
      const mutated = replaceLineInMarkdown(content, oldItem.rawLine, oldItem.lineIndex, nextLine);
      if (mutated == null) return content;
      ok = true;
      nextContent = mutated;
      return mutated;
    });
    if (ok) await this.refreshStatusBar();
    return { ok, existedBefore: true, previousContent, nextContent };
  }

  async extendItem(item, extraDays, today = getTodayStr()) {
    const days = clampInt(extraDays, 1, 30, this.settings.extendDays);
    const meta = computeItemMeta(item, today);
    const base = meta.daysLeft <= 0 ? today : meta.unlock;
    const nextUnlock = addDays(base, days);
    const nextWaitDays = Math.max(1, diffDays(meta.added, nextUnlock));
    const updated = {
      ...item,
      unlock: nextUnlock,
      waitDays: nextWaitDays,
    };
    return this.updateItem(item, updated);
  }

  async markDecision(item, decision, today = getTodayStr()) {
    const file = this.getNoteFile();
    if (!file) return { ok: false };
    const normalized = decision === 'bought' ? 'bought' : 'skipped';
    const heading = normalized === 'bought' ? 'Bought' : 'Skipped';
    const decidedItem = {
      ...item,
      done: true,
      decision: normalized,
      decided: today,
    };
    const nextLine = serializePurchaseItem(decidedItem);
    let ok = false;
    let previousContent = '';
    let nextContent = '';

    await this.app.vault.process(file, content => {
      previousContent = content;
      const mutated = moveLineToHeading(content, item.rawLine, item.lineIndex, heading, nextLine);
      if (mutated == null) return content;
      ok = true;
      nextContent = mutated;
      return mutated;
    });
    if (ok) await this.refreshStatusBar();
    return { ok, existedBefore: true, previousContent, nextContent };
  }

  async reopenItem(item) {
    const file = this.getNoteFile();
    if (!file) return { ok: false };
    const reopened = {
      ...item,
      done: false,
      decision: 'cooling',
      decided: '',
    };
    const nextLine = serializePurchaseItem(reopened);
    let ok = false;
    let previousContent = '';
    let nextContent = '';

    await this.app.vault.process(file, content => {
      previousContent = content;
      const mutated = moveLineToHeading(content, item.rawLine, item.lineIndex, 'Cooling', nextLine);
      if (mutated == null) return content;
      ok = true;
      nextContent = mutated;
      return mutated;
    });
    if (ok) await this.refreshStatusBar();
    return { ok, existedBefore: true, previousContent, nextContent };
  }

  async deleteItem(item) {
    const file = this.getNoteFile();
    if (!file) return { ok: false };
    let ok = false;
    let previousContent = '';
    let nextContent = '';

    await this.app.vault.process(file, content => {
      previousContent = content;
      const mutated = removeLineFromMarkdown(content, item.rawLine, item.lineIndex);
      if (mutated == null) return content;
      ok = true;
      nextContent = mutated;
      return mutated;
    });
    if (ok) await this.refreshStatusBar();
    return { ok, existedBefore: true, previousContent, nextContent };
  }

  async restoreSnapshot(entry) {
    const file = this.getNoteFile();
    if (!file) return false;
    let ok = false;
    await this.app.vault.process(file, content => {
      if (content !== entry.expectedContent) return content;
      ok = true;
      return entry.previousContent;
    });
    if (ok) await this.refreshStatusBar();
    return ok;
  }
}

ImpulsePausePlugin._internal = {
  DEFAULT_SETTINGS,
  MESSAGES,
  SUPPORTED_LOCALES,
  SUPPORTED_CATEGORIES,
  SUPPORTED_CURRENCIES,
  WAIT_PRESETS,
  clampInt,
  resolveLocale,
  getCategoryLabel,
  getTodayStr,
  isValidDate,
  addDays,
  diffDays,
  formatHeadingDate,
  normalizeNotePath,
  sanitizeSingleLine,
  sanitizeNoteText,
  sanitizeUrl,
  isZeroDecimalCurrency,
  formatPrice,
  parsePriceNumber,
  parsePriceToken,
  sumByCurrency,
  formatCurrencyTotals,
  parseMetaBlock,
  parsePurchaseLine,
  parsePurchaseMarkdown,
  serializePurchaseItem,
  computeItemMeta,
  sortActiveItems,
  sortDecidedItems,
  createInitialMarkdown,
  insertLineUnderHeading,
  replaceLineInMarkdown,
  removeLineFromMarkdown,
  moveLineToHeading,
  extractPurchaseFromText,
  buildSavingsSummary,
  ImpulsePauseModal,
  ImpulsePauseSettingTab,
};

module.exports = ImpulsePausePlugin;
