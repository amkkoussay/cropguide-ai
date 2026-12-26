import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runEvaluation } from "../server/evaluation.js";

/**
 * Synthetic matcher evaluation CLI.
 *
 *   node scripts/evaluate-matcher.mjs           print the report
 *   node scripts/evaluate-matcher.mjs --write   also write docs/matcher-evaluation.md
 *   node scripts/evaluate-matcher.mjs --check   assert invariants (CI gate)
 *
 * All cases are synthetic: generated from the source-backed knowledge base
 * (real-db/merged.jsonl) by dropping/adding symptoms. Nothing here measures
 * accuracy on real field photos.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const records = fs.readFileSync(path.join(root, "real-db", "merged.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map(line => JSON.parse(line));

const report = runEvaluation(records);
const pct = value => (value === null || value === undefined ? "—" : `${(value * 100).toFixed(1)}%`);

function metricsTable(title, table) {
  const rows = Object.entries(table).map(([name, metrics]) =>
    `| ${name} | ${metrics.n} | ${pct(metrics.top1)} | ${pct(metrics.top3)} | ${metrics.mrrAt3.toFixed(3)} |`);
  return [`### ${title}`, "", "| ranker | cases | top-1 | top-3 | MRR@3 |", "|---|---:|---:|---:|---:|", ...rows, ""].join("\n");
}

function renderMarkdown() {
  const lines = [
    "# Matcher evaluation — synthetic cases only",
    "",
    `> **${report.label}.** Cases are generated from the source-backed knowledge base`,
    `> (${report.dataset.crops} crops, ${report.dataset.records} records in \`real-db/merged.jsonl\`) by keeping,`,
    "> dropping, or adding distractor symptoms, and the matcher must retrieve the source record.",
    "> This measures ranking behaviour under controlled symptom degradation.",
    "> It does **not** measure accuracy on real field photos; that remains unmeasured",
    "> until labelled photos are available with permission.",
    "",
    `Seed ${report.seed}, ${report.replicates} replicates per degraded condition, ${report.dataset.cases} synthetic cases,`,
    `${report.dataset.excludedRecords} records excluded (no image-extractable symptoms).`,
    `Assumed inputs for every synthetic case: symptomConfidence=${report.assumptions.symptomConfidence}, cropConfidence=${report.assumptions.cropConfidence} (a good photo, confidently identified crop).`,
    "Conditions: `full` (all record symptoms), `partial_half` (half kept), `single` (one kept),",
    "`noisy_full` (all + 2 distractors from other records of the same crop),",
    "`partial_noisy` (half + 2 distractors). Baselines rank the same crop records from the same",
    "tokens: unweighted shared-symptom count, Jaccard, and TF-IDF cosine. Ties break by record id.",
    "MRR is capped at rank 3 because the matcher returns at most 3 candidates.",
    "",
    "## Overall (synthetic)",
    "",
    metricsTable("All conditions", report.overall),
    "## By condition (synthetic)",
    "",
    ...Object.entries(report.byCondition).map(([condition, table]) => metricsTable(condition, table)),
    "## Abstention (synthetic)",
    "",
    "Production answers only when the leading candidate passes the `retrievalSufficient` gate",
    "(≥2 matched evidence units, not generic-only, candidate-specific evidence).",
    `On synthetic cases that gate answers ${pct(report.productionGate.coverage)} of cases at ${pct(report.productionGate.selectiveTop1)} selective top-1.`,
    "Adding an evidence-score threshold on top trades coverage for selective accuracy:",
    "",
    "| score threshold | coverage | abstention | selective top-1 | answered |",
    "|---:|---:|---:|---:|---:|",
    ...report.abstentionCurve.map(point =>
      `| ${point.threshold} | ${pct(point.coverage)} | ${pct(point.abstentionRate)} | ${pct(point.selectiveTop1)} | ${point.answered} |`),
    "",
    "## Calibration (synthetic)",
    "",
    "The evidence score is documented in code as *not a probability*. This table measures the gap:",
    "empirical top-1 rate of the leading candidate per score bin, against score/100.",
    "",
    "| score bin | cases | mean score | empirical top-1 | gap vs score/100 |",
    "|---|---:|---:|---:|---:|",
    ...report.calibration.bins.map(bin =>
      `| ${bin.bin} | ${bin.n} | ${bin.meanScore ?? "—"} | ${pct(bin.empiricalTop1)} | ${bin.gap === null ? "—" : bin.gap.toFixed(3)} |`),
    "",
    `Expected calibration error (synthetic): ${report.calibration.expectedCalibrationError.toFixed(3)} over ${report.calibration.scoredCases} scored cases.`,
    "Read the score as a ranking/evidence scale, never as a percentage chance of being right.",
    "",
    "## Negative controls (synthetic)",
    "",
    `- Shuffled gold labels within crop: top-1 ${pct(report.negativeControls.shuffledLabels.top1)}, top-3 ${pct(report.negativeControls.shuffledLabels.top3)} (must collapse toward chance).`,
    `- Empty symptoms: ${report.negativeControls.emptySymptomsCandidates} candidates returned (must be 0).`,
    `- Unknown symptom tokens: ${report.negativeControls.unknownSymptomsCandidates} candidates returned (must be 0).`,
    `- Noise-only cases (2 random crop symptoms, no gold record): production gate still answers ${pct(report.negativeControls.noiseOnly.falseAcceptRate)} of ${report.negativeControls.noiseOnly.cases} synthetic cases — random sign pairs can look like evidence, which is why field confirmation stays in the product.`,
    "",
    "## What this evaluation changed (synthetic)",
    "",
    "The first run of this harness measured the old ranking — ordering candidates by the",
    "displayed evidence score, whose safety ceilings compress many candidates to the same cap —",
    `at 72.4% synthetic top-1 overall, below every baseline. Candidates are now ordered by a`,
    "separate ranking score: F1 over evidence units (precision penalises matching only",
    "distractor signs; coverage is recall), a small discrimination tiebreak, and differential",
    `penalties/bonuses. That measures ${pct(report.overall.matcher.top1)} synthetic top-1 and ${pct(report.overall.matcher.top3)} top-3 on the same cases,`,
    "with the displayed score, ceilings, and abstention gate unchanged. The result is stable",
    "across seeds (top-1 80.4–80.7% synthetic on seeds 7 and 12345).",
    "",
    `Honest gap: plain token Jaccard still measures higher (${pct(report.overall.jaccard.top1)} synthetic top-1). The matcher`,
    "groups symptom aliases into evidence units instead of counting raw tokens (so one sign",
    "cannot vote twice) and applies differential penalties that random synthetic distractors",
    "sometimes trigger against the gold record. Whether that trade is right on real photos is",
    "unmeasured; the synthetic numbers say the ranking is now close to, not above, the simple",
    "baseline, and the safety semantics are the reason to keep it.",
    "",
    "Reproduce: `node scripts/evaluate-matcher.mjs` (deterministic, seeded).",
    "CI gate: `node scripts/evaluate-matcher.mjs --check`.",
    "",
  ];
  return lines.join("\n");
}

const markdown = renderMarkdown();
console.log(markdown);

if (process.argv.includes("--write")) {
  const target = path.join(root, "docs", "matcher-evaluation.md");
  fs.writeFileSync(target, markdown);
  console.error(`wrote ${path.relative(root, target)}`);
}

if (process.argv.includes("--check")) {
  const failures = [];
  const matcher = report.overall.matcher;
  if (!(matcher.top3 >= matcher.top1)) failures.push("top3 < top1");
  if (report.negativeControls.emptySymptomsCandidates !== 0) failures.push("empty symptoms returned candidates");
  if (report.negativeControls.unknownSymptomsCandidates !== 0) failures.push("unknown symptoms returned candidates");
  if (!(report.negativeControls.shuffledLabels.top1 < matcher.top1 / 2)) {
    failures.push(`shuffled-label top1 ${report.negativeControls.shuffledLabels.top1} did not collapse vs ${matcher.top1}`);
  }
  const coverages = report.abstentionCurve.map(point => point.coverage);
  if (!coverages.every((value, index) => index === 0 || value <= coverages[index - 1])) {
    failures.push("abstention coverage is not non-increasing in threshold");
  }
  const binTotal = report.calibration.bins.reduce((sum, bin) => sum + bin.n, 0);
  if (binTotal !== report.calibration.scoredCases) failures.push("calibration bins do not sum to scored cases");
  if (failures.length) {
    console.error(`EVALUATION CHECK FAILED: ${failures.join("; ")}`);
    process.exit(1);
  }
  console.error("evaluation check passed (synthetic invariants hold)");
}
