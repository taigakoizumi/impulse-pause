# Impulse Pause

Pause unplanned purchases before you buy. **Impulse Pause** keeps everything you are thinking about buying in a single plain-Markdown note, tracks each item's cooling-off window with clean countdown progress bars, highlights items that are ready to decide, and adds up the total money you save whenever you choose to skip.

Completely **standalone** (no Daily Notes, Dataview, or Tasks plugins required), desktop & mobile friendly, and available in **5 languages**: **English**, **Simplified Chinese (简体中文)**, **German (Deutsch)**, **Russian (Русский)**, and **Japanese (日本語)**.

![Impulse Pause cooling-off list](docs/screenshot.png)

---

## Features

- **Savings hero summary**: See **Saved by skipping**, **Ready to decide**, and **Cooling down** totals at a glance — with separate grouped sums when mixing currencies (for example, `$358 · ¥12,800`).
- **Visual countdown progress**: Each active item displays elapsed vs. total wait days (`2 / 3 days`, `7 / 7 days`) and sorts automatically so **Ready to decide** items surface first (longest ready first), followed by items unlocking soonest.
- **Fast one-tap decisions with Undo**:
  - **Skipped — save $X**: Moves the item under `## Skipped`, records `status: skipped` and `decided`, and immediately boosts your saved total.
  - **Wait +3d**: Extends the unlock date and updates the total wait duration (interval customizable in settings).
  - **Bought**: Moves intentional purchases under `## Bought` with `status: bought` and `decided`.
  - **Back to cooling**: Reopens any skipped or bought item back under `## Cooling`.
  - **Undo (`Z`)**: Reverts the last change (up to 20 snapshots) while protecting against external edits.
- **Category filtering & safe links**: Organize items across `tech`, `fashion`, `home`, `hobby`, `food`, and `other`, add an optional reason note, and attach optional `http://` or `https://` product links (non-HTTP schemes are rejected).
- **Capture from any note**: Run **Pause selected item** while editing any note to pre-fill the title, optional price (`$49`, `¥3,500`, `€29.99`, and more), and optional link directly into the form.
- **Copy savings summary**: Copy a concise Markdown recap of total saved, total bought, ready items, and items still cooling off.
- **100% plain Markdown storage**: Stored in `Impulse Pause.md` (created automatically on first add, customizable in settings) — human-readable, editable by hand, and sync-friendly across devices.
- **Zero vault scanning & zero network calls**: Reads only your configured cooling-off note and never performs external network requests.

---

## Plain Markdown format

Your data is stored as standard Markdown checklists in `Impulse Pause.md`:

```markdown
# Impulse Pause

## Cooling
- [ ] Mechanical travel keyboard — $149 `[tech]` (added: 2026-12-03 · unlock: 2026-12-10 · wait: 7d · note: Want quieter switches for cafes) [link](https://example.com/keyboard)
- [ ] Wool overshirt — $118 `[fashion]` (added: 2026-12-08 · unlock: 2026-12-11 · wait: 3d · note: Saw in winter sale)
- [ ] Pour-over gooseneck kettle — $85 `[home]` (added: 2026-12-09 · unlock: 2026-12-16 · wait: 7d)

## Skipped
- [x] Ultrawide monitor light bar — $109 `[tech]` (added: 2026-11-28 · unlock: 2026-12-05 · wait: 7d · status: skipped · decided: 2026-12-06)
- [x] Noise-canceling earbuds upgrade — $249 `[tech]` (added: 2026-11-20 · unlock: 2026-12-04 · wait: 14d · status: skipped · decided: 2026-12-04)

## Bought
- [x] Merino wool beanie — $38 `[fashion]` (added: 2026-11-18 · unlock: 2026-11-25 · wait: 7d · status: bought · decided: 2026-11-26)
```

---

## Quick start

1. Install and enable **Impulse Pause** in **Settings → Community plugins**.
2. Click the **timer icon** in the ribbon (or run `Impulse Pause: Open cooling-off list`).
3. Click **Pause item**, enter the item name, optional price, category, and cooling-off period (`1d` / `3d` / `7d` / `14d` / `30d` or custom date).
4. Once the countdown reaches 100%, decide calmly: **Skipped — save $X**, **Wait +3d**, or **Bought**.

---

## Commands

| Command | Action |
| :--- | :--- |
| `Impulse Pause: Open cooling-off list` | Open the cooling-off list modal |
| `Impulse Pause: Pause a new purchase` | Open the modal directly on the add-item form |
| `Impulse Pause: Pause selected item` | Pre-fill a new paused item (title, optional price, and optional link) from the selection or current line |
| `Impulse Pause: Copy savings summary` | Copy a Markdown summary of saved, bought, ready, and cooling items |

---

## Support development

Impulse Pause is free and open source under the MIT License. If it helps you skip impulse buys and keep more money in your pocket, you can support ongoing maintenance here:

- [Buy Me a Coffee](https://buymeacoffee.com/taigakoizumi)

---

## 日本語概要

**Impulse Pause** は、衝動買いしそうなアイテムを**標準Markdownノート1枚で一時保留にし、冷却期間のカウントダウンバーを見ながら落ち着いて判断し、見送って節約できた合計額を自動集計できる**軽量・モバイル対応のプラグインです（他プラグイン不要・単体完結）。

- **節約額のひと目サマリー**：上部の3カードで「見送って節約した額」「判断OK」「冷却中」を確認できます。`$358 · ¥12,800` のように複数通貨が混在しても通貨ごとに安全に集計します。
- **ワンタップ判断＆元に戻す（`Z`）**：「見送って節約」「`+3日待つ`」「購入済にする」「冷却中に戻す」を1タップで操作でき、すべて `Impulse Pause.md` の標準チェックリストに保存されます（外部編集を検知する Undo 保護付き）。
- **任意のノートからすぐ登録＆サマリーコピー**：選択行・現在行から金額と `https://` リンクを自動抽出してフォームにプリフィルでき、全体の節約サマリーも Markdown 形式でクリップボードへコピーできます。

---

## License

[MIT](LICENSE)
