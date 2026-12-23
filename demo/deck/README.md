# Senior management demo deck

Source for the ten-slide deck used to demo Panelytics to senior management. The live copy is a
Claude artifact: <https://claude.ai/artifact/JKVdkWXaQqLJVtbmpVEEwX>. This folder is the
version-controlled copy, so the deck can be reviewed in a pull request and rebuilt if the artifact
is lost.

The `.pptx` files one level up are separate decks: `DEMO_2026-10-21_v1/v2.pptx` are the earlier October decks, and `Panelytics_Explained.pptx` (Inter font) / `Panelytics_Explained_Calibri.pptx` (same deck in Calibri, for machines without Inter) are the five-slide explainer of every stat from 22 Dec 2026. Their numbers come from the invented sample workbook with names replaced by letters.

## Layout

| Path | What it is |
|---|---|
| `deck.json` | Slide order, sections, fonts. `order` is the running order |
| `deck.css` | The whole visual design: palette, type scale, the `.metrics`, `.split`, `.pair` and `.cuts` layouts |
| `slides/*.html` | One `<section>` per slide. The `<aside>` in each is speaker notes, hidden when presenting |
| `../screenshots/*.png` | The captures the slides reference, at 2× |

Slides reference images as `/_blob/<id>`, which only resolves inside the artifact. The matching
file in `../screenshots/` is named after what it shows.

## Running order

| # | Slide | What it carries |
|---|---|---|
| 1 | `scope` | Cover: what the tool reads, and the four groupings |
| 2 | `upload` | One upload → 871 interviews, 522 candidates, 26 panels |
| 3 | `dashboard` | The panel grid, with the PRMedian benchmark strip |
| 4 | `panels` | The six panel measures and how each is worked out |
| 5 | `verdict` | One panel read end to end: Oliver Queen, score 29 |
| 6 | `recruiters` | The six recruiter measures |
| 7 | `funnel` | Pepper Potts vs Lucius Fox — the strongest moment in the demo |
| 8 | `ratios` | The Ratio Guide and user-defined columns |
| 9 | `pending` | 139 candidates stalled, the longest at 180 days |
| 10 | `status` | What works, what is still to come, decisions needed |

## Keeping it honest

Every figure comes from the app running on the bundled sample workbook
(`sample_panel_stats.xlsx`), not from a mock-up, and slide 2 says on screen that the data is
invented. When the sample is regenerated (`python data/generate_sample_workbook.py`) the numbers in
slides 2, 5, 7 and 9 change and the screenshots need retaking — they are quoted in the prose, so a
stale deck will contradict a live demo.

Screenshots are captured from the running dashboard at 1440px wide, device scale 2, in light
theme, cropped to the element rather than the window: the filter bar plus stat strip for
`kpis.png`, `section[class*=tableContainer]` for the three grids, and the dialog itself for the
popover and the Ratio Guide.

## Rebuilding

Edit the files here, then publish them to the artifact with the artifact tools (`publish_files`,
`mode: "patch"`, paths `project/deck.json` and `project/slides/<id>.html`). **Read the live files
first** — the deck can also be edited in the browser, and a publish from a stale local copy
overwrites those edits silently.

Slides are 1920×1080 with 128px side padding. Keep the lowest in-flow element above y=920, or it
collides with the footer band; a tall screenshot is the usual cause.
