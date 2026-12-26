import { describe, expect, it } from "vitest";
import {
  abstentionCurve,
  calibration,
  evaluateCases,
  generateSyntheticCases,
  negativeControls,
  rankingMetrics,
  rankByJaccard,
  rankBySharedCount,
} from "./evaluation.js";
import { rankDiseaseRecords } from "./matcher.js";

function record(id, cropId, symptoms) {
  return {
    id,
    crop_id: cropId,
    scientific_name: "Example species",
    symptoms_json: JSON.stringify(symptoms),
    name_ar: "اسم", name_fr: "Nom", name_en: "Name",
    evidence_ar: "دليل", evidence_fr: "Preuve", evidence_en: "Evidence",
    field_check_ar: "تحقق", field_check_fr: "Vérifier", field_check_en: "Check",
    immediate_care_ar: "إدارة", immediate_care_fr: "Gérer", immediate_care_en: "Manage",
    conditional_care_ar: "مشروط", conditional_care_fr: "Conditionnel", conditional_care_en: "Conditional",
    safety_ar: "سلامة", safety_fr: "Sécurité", safety_en: "Safety",
    source_url: "https://example.edu/record",
    source_scope: "record_specific",
    review_status: "reviewed",
  };
}

const records = [
  record("olive_peacock_spot", "olive", ["circular_dark_spot", "yellow_halo", "upper_leaf_spot", "leaf_drop"]),
  record("olive_anthracnose", "olive", ["sunken_fruit_lesion", "fruit_mummification", "shoot_dieback"]),
  record("olive_bacterial_knot", "olive", ["dark_canker", "gumming", "shoot_dieback"]),
  record("tomato_early_blight", "tomato", ["brown_leaf_spot", "yellow_halo", "leaf_drop"]),
];

describe("synthetic case generation", () => {
  it("is deterministic for a seed and labels every case synthetic", () => {
    const first = generateSyntheticCases(records, { seed: 42, replicates: 2 });
    const second = generateSyntheticCases(records, { seed: 42, replicates: 2 });
    expect(first.cases).toEqual(second.cases);
    expect(first.cases.every(testCase => testCase.synthetic)).toBe(true);
    expect(first.excludedRecords).toBe(0);
    // 1 full + 2 replicates x 4 degraded conditions, per record.
    expect(first.cases).toHaveLength(records.length * 9);
  });

  it("counts records with no image-extractable symptoms as excluded", () => {
    const { cases, excludedRecords } = generateSyntheticCases(
      [...records, record("olive_invented", "olive", ["not_a_real_symptom"])],
      { seed: 42, replicates: 1 },
    );
    expect(excludedRecords).toBe(1);
    expect(cases.some(testCase => testCase.goldId === "olive_invented")).toBe(false);
  });
});

describe("ranking metrics", () => {
  it("computes top-1, top-3 and MRR@3 by hand-checkable example", () => {
    const metrics = rankingMetrics(
      [["a", "b"], ["b", "a"], ["c", "d", "e"], []],
      ["a", "a", "a", "a"],
    );
    expect(metrics).toEqual({ n: 4, top1: 0.25, top3: 0.5, mrrAt3: 0.375 });
  });

  it("baselines only rank records sharing a symptom", () => {
    const olive = records.filter(item => item.crop_id === "olive");
    expect(rankBySharedCount(olive, ["circular_dark_spot"])).toEqual(["olive_peacock_spot"]);
    expect(rankByJaccard(olive, ["invented_token"])).toEqual([]);
  });
});

describe("evaluation, abstention and calibration", () => {
  const { cases } = generateSyntheticCases(records, { seed: 42, replicates: 3 });
  const evaluation = evaluateCases(records, cases);

  it("reports matcher and baselines with top3 >= top1", () => {
    for (const metrics of Object.values(evaluation.overall)) {
      expect(metrics.top3).toBeGreaterThanOrEqual(metrics.top1);
      expect(metrics.n).toBe(cases.length);
    }
  });

  it("abstention coverage never increases as the threshold rises", () => {
    const curve = abstentionCurve(evaluation.runs);
    for (let index = 1; index < curve.length; index += 1) {
      expect(curve[index].coverage).toBeLessThanOrEqual(curve[index - 1].coverage);
    }
  });

  it("calibration bins sum to the scored cases", () => {
    const result = calibration(evaluation.runs);
    expect(result.bins.reduce((sum, bin) => sum + bin.n, 0)).toBe(result.scoredCases);
    expect(result.expectedCalibrationError).toBeGreaterThanOrEqual(0);
  });
});

describe("negative controls", () => {
  it("empty and unknown symptoms return no candidates", () => {
    const controls = negativeControls(records, generateSyntheticCases(records, { seed: 42 }).cases, { seed: 42 });
    expect(controls.emptySymptomsCandidates).toBe(0);
    expect(controls.unknownSymptomsCandidates).toBe(0);
    expect(controls.noiseOnly.cases).toBeGreaterThan(0);
  });
});

describe("matcher ranking score", () => {
  it("ranks a fully matched record above a distractor-only record", () => {
    const olive = records.filter(item => item.crop_id === "olive");
    const candidates = rankDiseaseRecords(olive, {
      symptoms: ["circular_dark_spot", "yellow_halo", "upper_leaf_spot", "leaf_drop", "gumming"],
      symptomConfidence: 0.8,
      cropConfidence: 0.9,
    });
    expect(candidates[0].id).toBe("olive_peacock_spot");
    expect(candidates[0].evidence.precision).toBeGreaterThan(0);
    expect(candidates[0].evidence.rankingScore).toBeGreaterThan(candidates[1].evidence.rankingScore);
  });
});
