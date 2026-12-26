# Matcher evaluation — synthetic cases only

> **synthetic (generated from the knowledge base; not field-photo accuracy).** Cases are generated from the source-backed knowledge base
> (18 crops, 184 records in `real-db/merged.jsonl`) by keeping,
> dropping, or adding distractor symptoms, and the matcher must retrieve the source record.
> This measures ranking behaviour under controlled symptom degradation.
> It does **not** measure accuracy on real field photos; that remains unmeasured
> until labelled photos are available with permission.

Seed 20261226, 4 replicates per degraded condition, 3128 synthetic cases,
0 records excluded (no image-extractable symptoms).
Assumed inputs for every synthetic case: symptomConfidence=0.8, cropConfidence=0.9 (a good photo, confidently identified crop).
Conditions: `full` (all record symptoms), `partial_half` (half kept), `single` (one kept),
`noisy_full` (all + 2 distractors from other records of the same crop),
`partial_noisy` (half + 2 distractors). Baselines rank the same crop records from the same
tokens: unweighted shared-symptom count, Jaccard, and TF-IDF cosine. Ties break by record id.
MRR is capped at rank 3 because the matcher returns at most 3 candidates.

## Overall (synthetic)

### All conditions

| ranker | cases | top-1 | top-3 | MRR@3 |
|---|---:|---:|---:|---:|
| matcher | 3128 | 80.7% | 98.2% | 0.888 |
| shared_count | 3128 | 79.3% | 97.8% | 0.877 |
| jaccard | 3128 | 83.1% | 98.7% | 0.904 |
| tfidf_cosine | 3128 | 82.0% | 98.2% | 0.894 |

## By condition (synthetic)

### full

| ranker | cases | top-1 | top-3 | MRR@3 |
|---|---:|---:|---:|---:|
| matcher | 184 | 98.4% | 100.0% | 0.992 |
| shared_count | 184 | 96.7% | 100.0% | 0.984 |
| jaccard | 184 | 99.5% | 100.0% | 0.997 |
| tfidf_cosine | 184 | 99.5% | 100.0% | 0.997 |

### partial_half

| ranker | cases | top-1 | top-3 | MRR@3 |
|---|---:|---:|---:|---:|
| matcher | 736 | 88.3% | 100.0% | 0.940 |
| shared_count | 736 | 87.2% | 99.6% | 0.931 |
| jaccard | 736 | 90.3% | 100.0% | 0.951 |
| tfidf_cosine | 736 | 90.9% | 99.9% | 0.953 |

### single

| ranker | cases | top-1 | top-3 | MRR@3 |
|---|---:|---:|---:|---:|
| matcher | 736 | 67.1% | 96.3% | 0.804 |
| shared_count | 736 | 67.3% | 95.4% | 0.799 |
| jaccard | 736 | 66.7% | 96.1% | 0.802 |
| tfidf_cosine | 736 | 66.7% | 95.2% | 0.796 |

### noisy_full

| ranker | cases | top-1 | top-3 | MRR@3 |
|---|---:|---:|---:|---:|
| matcher | 736 | 95.0% | 100.0% | 0.974 |
| shared_count | 736 | 93.9% | 100.0% | 0.968 |
| jaccard | 736 | 97.8% | 100.0% | 0.989 |
| tfidf_cosine | 736 | 97.5% | 100.0% | 0.988 |

### partial_noisy

| ranker | cases | top-1 | top-3 | MRR@3 |
|---|---:|---:|---:|---:|
| matcher | 736 | 67.9% | 96.1% | 0.810 |
| shared_count | 736 | 64.3% | 95.5% | 0.784 |
| jaccard | 736 | 73.2% | 98.5% | 0.851 |
| tfidf_cosine | 736 | 68.6% | 97.0% | 0.815 |

## Abstention (synthetic)

Production answers only when the leading candidate passes the `retrievalSufficient` gate
(≥2 matched evidence units, not generic-only, candidate-specific evidence).
On synthetic cases that gate answers 63.5% of cases at 82.5% selective top-1.
Adding an evidence-score threshold on top trades coverage for selective accuracy:

| score threshold | coverage | abstention | selective top-1 | answered |
|---:|---:|---:|---:|---:|
| 0 | 63.5% | 36.5% | 82.5% | 1985 |
| 40 | 63.5% | 36.5% | 82.5% | 1985 |
| 45 | 63.5% | 36.5% | 82.5% | 1985 |
| 50 | 62.4% | 37.6% | 82.3% | 1951 |
| 55 | 62.4% | 37.6% | 82.3% | 1951 |
| 60 | 61.9% | 38.1% | 82.3% | 1937 |
| 65 | 56.8% | 43.2% | 82.4% | 1776 |
| 70 | 45.3% | 54.7% | 83.3% | 1418 |
| 75 | 32.9% | 67.1% | 85.1% | 1028 |
| 80 | 20.9% | 79.1% | 90.5% | 655 |
| 85 | 3.2% | 96.8% | 78.8% | 99 |
| 90 | 0.0% | 100.0% | — | 0 |

## Calibration (synthetic)

The evidence score is documented in code as *not a probability*. This table measures the gap:
empirical top-1 rate of the leading candidate per score bin, against score/100.

| score bin | cases | mean score | empirical top-1 | gap vs score/100 |
|---|---:|---:|---:|---:|
| 0-39 | 2 | 38 | 100.0% | 0.620 |
| 40-54 | 92 | 48.8 | 96.7% | 0.480 |
| 55-64 | 1003 | 58.2 | 72.2% | 0.140 |
| 65-74 | 912 | 69.3 | 81.7% | 0.124 |
| 75-84 | 1020 | 79.5 | 86.9% | 0.074 |
| 85-100 | 99 | 85.9 | 78.8% | -0.071 |

Expected calibration error (synthetic): 0.122 over 3128 scored cases.
Read the score as a ranking/evidence scale, never as a percentage chance of being right.

## Negative controls (synthetic)

- Shuffled gold labels within crop: top-1 2.3%, top-3 17.5% (must collapse toward chance).
- Empty symptoms: 0 candidates returned (must be 0).
- Unknown symptom tokens: 0 candidates returned (must be 0).
- Noise-only cases (2 random crop symptoms, no gold record): production gate still answers 31.9% of 360 synthetic cases — random sign pairs can look like evidence, which is why field confirmation stays in the product.

## What this evaluation changed (synthetic)

The first run of this harness measured the old ranking — ordering candidates by the
displayed evidence score, whose safety ceilings compress many candidates to the same cap —
at 72.4% synthetic top-1 overall, below every baseline. Candidates are now ordered by a
separate ranking score: F1 over evidence units (precision penalises matching only
distractor signs; coverage is recall), a small discrimination tiebreak, and differential
penalties/bonuses. That measures 80.7% synthetic top-1 and 98.2% top-3 on the same cases,
with the displayed score, ceilings, and abstention gate unchanged. The result is stable
across seeds (top-1 80.4–80.7% synthetic on seeds 7 and 12345).

Honest gap: plain token Jaccard still measures higher (83.1% synthetic top-1). The matcher
groups symptom aliases into evidence units instead of counting raw tokens (so one sign
cannot vote twice) and applies differential penalties that random synthetic distractors
sometimes trigger against the gold record. Whether that trade is right on real photos is
unmeasured; the synthetic numbers say the ranking is now close to, not above, the simple
baseline, and the safety semantics are the reason to keep it.

Reproduce: `node scripts/evaluate-matcher.mjs` (deterministic, seeded).
CI gate: `node scripts/evaluate-matcher.mjs --check`.
