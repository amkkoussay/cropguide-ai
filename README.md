<p align="center">
  <img src="client/public/assets/readme-banner.svg" alt="CropGuide — See the signs. Know the next step." width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/crops-18-164A3A" alt="18 crops" />
  <img src="https://img.shields.io/badge/records-184-164A3A" alt="184 records" />
  <img src="https://img.shields.io/badge/languages-AR_%2F_FR_%2F_EN-D6B65A" alt="Arabic, French, English" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license" />
</p>

**CropGuide** is a plant-health field guide. You take a photo of a sick leaf or fruit, and the app tells you what the visible signs could mean. It is a first check, not a final answer.

> The app is live and working.

<p align="center">
  <img src="client/public/assets/cropguide-v2-hero.png" alt="CropGuide app — new design" width="100%" />
</p>

<p align="center">
  <img src="client/public/assets/demo.gif" alt="CropGuide demo — uploading a specimen photo, browsing the method and the crops, and switching the interface to Arabic" width="100%" />
</p>

## What you can do

- Take a photo with your phone (JPEG, PNG or WebP, up to 7 MB)
- See the plant name and how sure the app is
- See up to 3 possible diseases, with the visible signs that support each one
- Read everything in 3 languages: Arabic, French, English
- Read what to check in the field before you use any product

## How it works

1. **Find the plant** — the app uses Plant.id to find the plant name. It checks 10 answers and says "I don't know" if it is not sure.
2. **Read the signs** — an AI looks at the photo and picks signs from a small list (like `yellow_halo` or `leaf_spot`). It does not guess the disease directly.
3. **Compare the evidence** — the app searches a disease-record knowledge base and shows the best matches (see Coverage below: 18 crops, 184 source-verified records). If the signs are not clear enough, it shows no answer. **No answer is better than a wrong answer.**

## Example

1. You take a photo of a tomato leaf with brown spots
2. The app says: "This looks like Tomato — 84% sure"
3. The app shows: "Early Blight — limited signs" + what to check in the field

## Coverage

**18 crops and 184 disease records** — olive, date palm, citrus, almond, grape, tomato, potato, wheat, barley, chickpea, cucumber, faba bean, maize, onion, peach, pepper, strawberry and watermelon. Every record is source-backed and individually verified, exported from [`real-db/`](real-db/) — the shipped knowledge base contains no template-generated entries.

Full list: [`data/coverage.md`](data/coverage.md)

| | | |
|:---:|:---:|:---:|
| <img src="client/public/assets/cropguide-tomato.jpg" width="150" alt="Tomato — early blight" /><br/>**Tomato**<br/>*Solanum lycopersicum* | <img src="client/public/assets/cropguide-potato.jpg" width="150" alt="Potato — late blight" /><br/>**Potato**<br/>*Solanum tuberosum* | <img src="client/public/assets/cropguide-specimen.jpg" width="150" alt="Olive" /><br/>**Olive**<br/>*Olea europaea* |
| <img src="client/public/assets/cropguide-wheat.jpg" width="150" alt="Wheat — stripe rust" /><br/>**Wheat**<br/>*Triticum aestivum* | <img src="client/public/assets/cropguide-tomato.jpg" width="150" alt="Pepper" /><br/>**Pepper**<br/>*Capsicum annuum* | <img src="client/public/assets/cropguide-cucumber.jpg" width="150" alt="Cucumber — downy mildew" /><br/>**Cucumber**<br/>*Cucumis sativus* |

## Try it on your computer

You need Node.js 22, pnpm and Python 3.

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000

To make it ready for the web:

```bash
pnpm build
pnpm start
```

You need three keys to make the photo check work — see `.env.example` (copy it to `.env` and fill in your own keys; never commit real keys):

- `PLANT_ID_API_KEY` — Plant.id, identifies the plant in the photo (`server/plant.js`)
- `BUILT_IN_FORGE_API_KEY` — Manus Forge, the vision model that reads visible symptoms from the photo (`server/vision.js`)
- `BUILT_IN_FORGE_API_URL` — Manus Forge API base URL (default `https://forge.manus.im`)

## Tech

- Node.js + Express (server)
- React + Vite (the app you see)
- SQLite (small database)
- Python (to build the database)
- Plant.id + Gemini (to read the photo)

Tests: `pnpm test` (47 tests) — they check that the code works, including the evaluation harness below. They do not check if the disease answer is always right.

## Evaluation (synthetic)

The matcher is measured, not just tested: `pnpm eval` generates 3,128 **synthetic** cases from the 184 source-backed records (symptoms kept, dropped, or mixed with distractors from the same crop) and ranks them against simple baselines. On those synthetic cases the matcher reaches 80.7% top-1 / 98.2% top-3 (shared-count 79.3% / 97.8%, Jaccard 83.1% / 98.7%, TF-IDF 82.0% / 98.2% — all synthetic). The production abstention gate answers 63.5% of synthetic cases at 82.5% selective top-1; the rest get "no sufficient match" instead of a guess. The evidence score is not a probability: its synthetic calibration error is 0.122, so read it as an evidence scale, never a percentage chance.

These synthetic numbers measure ranking under controlled symptom degradation. They do **not** measure accuracy on real field photos, which remains unmeasured until labelled photos are available with permission. Full protocol, per-condition tables, abstention curve, calibration bins and negative controls: [`docs/matcher-evaluation.md`](docs/matcher-evaluation.md). CI runs the tests, the data checks, and the synthetic evaluation invariants on every push.

## Important

- The app looks at one photo only.
- It shows **possible** answers, not a sure answer.
- Do not buy or use a product because the app says so.
- Always ask a local agriculture expert before you do anything.

## History

Old versions are saved as git tags. To see an old version:

```bash
git tag              # see all versions
git checkout v0.3    # go to version 0.3
git checkout master  # come back
```

| Version | Tag | What is new |
|---|---|---|
| 0.1 | — | First app that works |
| 0.2 | — | 7 crops, 3 languages |
| 0.3 | `v0.3` | More data |
| 0.4 | `v0.4` | Better details |
| 0.5 | `v0.5` | Better ranking |
| 0.6 | `v0.6` | Better for bad photos |
| 0.7 | `v0.7` | Checks for image size, tries again if needed |
| **0.8** | **`v0.8`** | **Now: better groups for common signs, better plant check** |

## License

MIT
