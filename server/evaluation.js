import { rankDiseaseRecords } from "./matcher.js";
import { filterImageExtractableTokens } from "./symptomOntology.js";

/**
 * Synthetic evaluation harness for the disease matcher.
 *
 * Cases are generated from the source-backed knowledge base itself
 * (real-db/merged.jsonl: 18 crops, 184 records): symptoms of a record are
 * kept, dropped, or mixed with distractor symptoms from other records of
 * the same crop, and the matcher must retrieve the source record.
 *
 * Every number produced here is SYNTHETIC. It measures ranking behaviour
 * under controlled symptom degradation; it does not measure accuracy on
 * real field photos, which remains unmeasured until labelled photos exist.
 */

export const SYNTHETIC_LABEL = "synthetic (generated from the knowledge base; not field-photo accuracy)";

// Fixed, documented assumptions for the synthetic runs: a good photo whose
// crop was identified confidently. Scores depend on these inputs.
export const EVAL_ASSUMPTIONS = { symptomConfidence: 0.8, cropConfidence: 0.9 };

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(values, rng) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function sample(values, count, rng) {
  return shuffled(values, rng).slice(0, Math.min(count, values.length));
}

export function recordSymptoms(record) {
  const raw = Array.isArray(record.symptoms_json)
    ? record.symptoms_json
    : JSON.parse(record.symptoms_json || "[]");
  return filterImageExtractableTokens(raw.filter(item => typeof item === "string"));
}

export const CONDITIONS = ["full", "partial_half", "single", "noisy_full", "partial_noisy"];

/**
 * Generate labelled synthetic cases. Deterministic for a given seed.
 * Records with no image-extractable symptoms cannot form a case and are
 * counted in `excludedRecords` instead of being silently dropped.
 */
export function generateSyntheticCases(records, { seed = 20261226, replicates = 4 } = {}) {
  const rng = mulberry32(seed);
  const byCrop = new Map();
  for (const record of records) {
    if (!byCrop.has(record.crop_id)) byCrop.set(record.crop_id, []);
    byCrop.get(record.crop_id).push(record);
  }

  const cases = [];
  let excludedRecords = 0;
  for (const record of records) {
    const symptoms = recordSymptoms(record);
    if (!symptoms.length) {
      excludedRecords += 1;
      continue;
    }
    const distractors = [...new Set(
      byCrop.get(record.crop_id)
        .filter(other => other.id !== record.id)
        .flatMap(other => recordSymptoms(other)),
    )].filter(token => !symptoms.includes(token));
    const half = Math.max(1, Math.ceil(symptoms.length / 2));

    const push = (condition, observed) => cases.push({
      id: `${record.id}:${condition}:${cases.length}`,
      goldId: record.id,
      cropId: record.crop_id,
      condition,
      symptoms: [...new Set(observed)].sort(),
      synthetic: true,
    });

    push("full", symptoms);
    for (let replicate = 0; replicate < replicates; replicate += 1) {
      push("partial_half", sample(symptoms, half, rng));
      push("single", sample(symptoms, 1, rng));
      push("noisy_full", [...symptoms, ...sample(distractors, 2, rng)]);
      push("partial_noisy", [...sample(symptoms, half, rng), ...sample(distractors, 2, rng)]);
    }
  }
  return { cases, excludedRecords };
}

// --- Baselines: deliberately simple rankers over the same symptom tokens ---

function overlapOf(record, observed) {
  return recordSymptoms(record).filter(token => observed.has(token)).length;
}

function rankByScore(records, symptoms, scoreOf) {
  const observed = new Set(symptoms);
  return records
    .map(record => ({ id: record.id, score: scoreOf(record, observed) }))
    .filter(entry => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
    .map(entry => entry.id);
}

export function rankBySharedCount(records, symptoms) {
  return rankByScore(records, symptoms, (record, observed) => overlapOf(record, observed));
}

export function rankByJaccard(records, symptoms) {
  return rankByScore(records, symptoms, (record, observed) => {
    const expected = new Set(recordSymptoms(record));
    const overlap = [...expected].filter(token => observed.has(token)).length;
    const union = new Set([...expected, ...observed]).size;
    return union ? overlap / union : 0;
  });
}

export function rankByTfIdf(records, symptoms) {
  const documentFrequency = new Map();
  for (const record of records) {
    for (const token of new Set(recordSymptoms(record))) {
      documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1);
    }
  }
  const idf = token => Math.log((records.length + 1) / ((documentFrequency.get(token) || 0) + 1)) + 1;
  const observedVector = new Map(symptoms.map(token => [token, idf(token)]));
  const observedNorm = Math.sqrt([...observedVector.values()].reduce((sum, value) => sum + value ** 2, 0)) || 1;
  return rankByScore(records, symptoms, record => {
    const tokens = [...new Set(recordSymptoms(record))];
    const norm = Math.sqrt(tokens.reduce((sum, token) => sum + idf(token) ** 2, 0)) || 1;
    const dot = tokens
      .filter(token => observedVector.has(token))
      .reduce((sum, token) => sum + idf(token) * observedVector.get(token), 0);
    return dot / (norm * observedNorm);
  });
}

export const BASELINES = {
  shared_count: rankBySharedCount,
  jaccard: rankByJaccard,
  tfidf_cosine: rankByTfIdf,
};

// --- Metrics ---

export function rankingMetrics(rankedIdLists, goldIds) {
  const n = goldIds.length;
  if (!n) return { n: 0, top1: 0, top3: 0, mrrAt3: 0 };
  let top1 = 0;
  let top3 = 0;
  let reciprocalRank = 0;
  rankedIdLists.forEach((ranked, index) => {
    const position = ranked.slice(0, 3).indexOf(goldIds[index]);
    if (position === 0) top1 += 1;
    if (position >= 0) {
      top3 += 1;
      reciprocalRank += 1 / (position + 1);
    }
  });
  return {
    n,
    top1: Number((top1 / n).toFixed(4)),
    top3: Number((top3 / n).toFixed(4)),
    mrrAt3: Number((reciprocalRank / n).toFixed(4)),
  };
}

function groupByCrop(records) {
  const byCrop = new Map();
  for (const record of records) {
    if (!byCrop.has(record.crop_id)) byCrop.set(record.crop_id, []);
    byCrop.get(record.crop_id).push(record);
  }
  return byCrop;
}

/** Run the matcher and every baseline over the synthetic cases. */
export function evaluateCases(records, cases, assumptions = EVAL_ASSUMPTIONS) {
  const byCrop = groupByCrop(records);
  const runs = cases.map(testCase => {
    const cropRecords = byCrop.get(testCase.cropId) || [];
    const candidates = rankDiseaseRecords(cropRecords, { symptoms: testCase.symptoms, ...assumptions });
    return {
      testCase,
      candidates,
      ranked: {
        matcher: candidates.map(candidate => candidate.id),
        ...Object.fromEntries(
          Object.entries(BASELINES).map(([name, rank]) => [name, rank(cropRecords, testCase.symptoms)]),
        ),
      },
    };
  });

  const summarise = subset => Object.fromEntries(
    ["matcher", ...Object.keys(BASELINES)].map(name => [
      name,
      rankingMetrics(subset.map(run => run.ranked[name]), subset.map(run => run.testCase.goldId)),
    ]),
  );

  return {
    runs,
    overall: summarise(runs),
    byCondition: Object.fromEntries(
      CONDITIONS.map(condition => [condition, summarise(runs.filter(run => run.testCase.condition === condition))]),
    ),
  };
}

/**
 * Abstention curve: answer only when the leading candidate passes the
 * production retrieval gate and an evidence-score threshold. Coverage is
 * the share answered; selectiveTop1 is accuracy among answered cases.
 */
export function abstentionCurve(runs, thresholds = [0, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90]) {
  return thresholds.map(threshold => {
    const answered = runs.filter(run => {
      const leading = run.candidates[0];
      return leading && leading.evidence.retrievalSufficient && leading.evidenceScore >= threshold;
    });
    const correct = answered.filter(run => run.candidates[0].id === run.testCase.goldId).length;
    return {
      threshold,
      coverage: runs.length ? Number((answered.length / runs.length).toFixed(4)) : 0,
      abstentionRate: runs.length ? Number((1 - answered.length / runs.length).toFixed(4)) : 0,
      selectiveTop1: answered.length ? Number((correct / answered.length).toFixed(4)) : null,
      answered: answered.length,
    };
  });
}

/** Production gate alone (retrievalSufficient, no extra score threshold). */
export function productionGateStats(runs) {
  const [gate] = abstentionCurve(runs, [0]);
  return gate;
}

/**
 * Calibration of the evidence score. The score is documented as "not a
 * probability"; this measures how far score/100 sits from the empirical
 * top-1 rate in each score bin, so the gap is a number, not a claim.
 */
export function calibration(runs, binEdges = [0, 40, 55, 65, 75, 85, 101]) {
  const bins = [];
  for (let index = 0; index < binEdges.length - 1; index += 1) {
    const [low, high] = [binEdges[index], binEdges[index + 1]];
    const subset = runs.filter(run => {
      const leading = run.candidates[0];
      return leading && leading.evidenceScore >= low && leading.evidenceScore < high;
    });
    if (!subset.length) {
      bins.push({ bin: `${low}-${high - 1}`, n: 0, meanScore: null, empiricalTop1: null, gap: null });
      continue;
    }
    const meanScore = subset.reduce((sum, run) => sum + run.candidates[0].evidenceScore, 0) / subset.length;
    const empiricalTop1 = subset.filter(run => run.candidates[0].id === run.testCase.goldId).length / subset.length;
    bins.push({
      bin: `${low}-${high - 1}`,
      n: subset.length,
      meanScore: Number(meanScore.toFixed(1)),
      empiricalTop1: Number(empiricalTop1.toFixed(4)),
      gap: Number((empiricalTop1 - meanScore / 100).toFixed(4)),
    });
  }
  const scored = runs.filter(run => run.candidates[0]);
  const ece = scored.length
    ? bins.reduce((sum, bin) => sum + (bin.n / scored.length) * Math.abs(bin.gap || 0), 0)
    : 0;
  return { bins, expectedCalibrationError: Number(ece.toFixed(4)), scoredCases: scored.length };
}

/**
 * Negative controls. If these do not collapse, the headline metrics are
 * measuring leakage or a bug, not ranking quality.
 */
export function negativeControls(records, cases, { seed = 20261226, assumptions = EVAL_ASSUMPTIONS } = {}) {
  const byCrop = groupByCrop(records);
  const rng = mulberry32(seed ^ 0x9e3779b9);

  // 1. Shuffled gold labels within each crop: top-1 must fall to ~chance.
  const shuffledCases = cases.map(testCase => {
    const cropRecords = byCrop.get(testCase.cropId) || [];
    const others = cropRecords.filter(record => record.id !== testCase.goldId);
    const fakeGold = others.length ? others[Math.floor(rng() * others.length)].id : testCase.goldId;
    return { ...testCase, goldId: fakeGold };
  });
  const shuffledEval = evaluateCases(records, shuffledCases, assumptions);

  // 2. Empty and unknown symptoms: the matcher must return no candidates.
  const sampleCrop = records[0]?.crop_id;
  const cropRecords = byCrop.get(sampleCrop) || [];
  const emptyCandidates = rankDiseaseRecords(cropRecords, { symptoms: [], ...assumptions });
  const unknownCandidates = rankDiseaseRecords(cropRecords, {
    symptoms: ["not_a_real_symptom", "also_invented"],
    ...assumptions,
  });

  // 3. Noise-only cases: two random crop symptoms with no gold record.
  //    How often would the production gate still answer (false accept)?
  let noiseCases = 0;
  let noiseAccepted = 0;
  for (const [cropId, cropRecordList] of byCrop) {
    const vocabulary = [...new Set(cropRecordList.flatMap(record => recordSymptoms(record)))];
    for (let replicate = 0; replicate < 20; replicate += 1) {
      const symptoms = sample(vocabulary, 2, rng);
      const candidates = rankDiseaseRecords(cropRecordList, { symptoms, ...assumptions });
      noiseCases += 1;
      if (candidates[0]?.evidence.retrievalSufficient) noiseAccepted += 1;
      void cropId;
    }
  }

  return {
    shuffledLabels: shuffledEval.overall.matcher,
    emptySymptomsCandidates: emptyCandidates.length,
    unknownSymptomsCandidates: unknownCandidates.length,
    noiseOnly: {
      cases: noiseCases,
      falseAcceptRate: noiseCases ? Number((noiseAccepted / noiseCases).toFixed(4)) : 0,
    },
  };
}

export function runEvaluation(records, { seed = 20261226, replicates = 4 } = {}) {
  const { cases, excludedRecords } = generateSyntheticCases(records, { seed, replicates });
  const evaluation = evaluateCases(records, cases);
  return {
    synthetic: true,
    label: SYNTHETIC_LABEL,
    seed,
    replicates,
    assumptions: EVAL_ASSUMPTIONS,
    dataset: {
      crops: new Set(records.map(record => record.crop_id)).size,
      records: records.length,
      excludedRecords,
      cases: cases.length,
    },
    overall: evaluation.overall,
    byCondition: evaluation.byCondition,
    productionGate: productionGateStats(evaluation.runs),
    abstentionCurve: abstentionCurve(evaluation.runs),
    calibration: calibration(evaluation.runs),
    negativeControls: negativeControls(records, cases, { seed }),
  };
}
