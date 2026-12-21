# IELTS official sample registry and experimental report
Sources (candidate submissions, not generic model essays):
- IELTS Academic Writing sample tasks (2023): https://cdn.ielts.org/Sample-tests/ielts-academic-writing-sample-tasks-2023.pdf
  - Task 1A pages 9–10: 5, 6; Task 1B pages 11–12: 6, 7; Task 1C pages 13–17: 5, 7, 8.5.
  - Task 2A pages 18–22: P-A 4, P-B 6.5, P-C 8.5.
  - Task 2B pages 23–26: T-A 5.5, T-B 7.5.
- IELTS computer-delivered example responses: https://ielts.org/cdn/computer-delivered-sample-tests-academic-writing/ielts-academic-writing-example-responses-to-parts-1-and-2-with-band-scores-and-examiner-comments.pdf
  - Task 1: 6, 4 (school travel); Task 2: 5.5, 7.5 (health).
- Public marking descriptors: https://ielts.org/take-a-test/preparation-resources/writing-test-resources

16 examples verified at source (9 Task 1, 7 Task 2). Do not count duplicated copies as new cases. No full copyrighted essays redistributed in this repository. Handwritten samples transcribed; uncertain spellings and line/paragraph boundaries possible. Labels and examiner comments never supplied to API.

## Actual Sol API runs, examiner-v1, 2026-12-21
| ID | Role | Official | Previous legacy (if paired) | Examiner | Mode | Lower | Official probability % | Tokens | Wall s |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T-A | calibration | 5.5 | 5 | 5 | 5 | 4.5 | 12 | 1575 | 12.2 |
| T-B | calibration | 7.5 | 5.5 | 6 | 6 | 5.5 | 0 | 1713 | 10.7 |
| P-A | holdout | 4 | — | 4.5 | 4.5 | 4 | 29 | 1470 | 9.1 |
| P-B | holdout | 6.5 | — | 5.5 | 5.5 | 5 | 1 | 1876 | 11.9 |
| P-C | holdout | 8.5 | — | 7 | 6.5 | 6 | 0 | 1652 | 11.9 |

P-A/P-B not previously API-scored; P-C was tested in past iteration but not used in this fit. Public samples may be present in model training. This is label-withheld benchmark, not guaranteed training-unseen.

Paired tourism MAE 1.25 -> 1.00, tokens mean 4463 -> 1644. Holdout MAE 1.00. Fit simple additive mean residual on tourism only: (0.5+1.5)/2=+1.0. Freeze and apply to poverty group: 5.5, 6.5, 8.0. Holdout MAE 0.67, within 0.5: 1/3 -> 2/3; low-band error worsens from 0.5 to 1.5. This experiment is too small to promote calibration to default. Probability mixture based on empirical residuals is exploratory only. Do not claim calibrated probabilities or adjust four criterion scores using overall labels. Task 1 not included in Task 2 calibration.

Split mode: optional two requests, independent assessor then coaching with locked scores. The ordinary production mode remains unchanged until validation supports promotion.

## Additional verification
Frozen +1.0 offset applied without refitting to both computer-delivered health samples.
| ID | Official | Examiner | Mode | Lower | Official probability % | Tokens | Wall s | Adjusted |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| H-A | 5.5 | 5.5 | 5.5 | 5 | 55 | 1599 | 11.5 | 6.5 |
| H-B | 7.5 | 6.5 | 6.5 | 6 | 1 | 1766 | 10.5 | 7.5 |

Combined five Task 2 validation cases: raw MAE 0.80, adjusted MAE 0.60, within 0.5 raw 2/5, adjusted 3/5. This is exploratory; high and low band biases differ. The two health examples were used in prior prompt iterations, not in this residual fit.

Live split-mode P-B repeat: grade 5.5 (TR 6 / CC 5.5 / LR 5.5 / GRA 5); coaching target 8, four dimensions present, same grade as independent run. Total 4,989 tokens, 42.0 s across both requests. No teacher scores override the examiner.

## Task 1 independent examiner verification (not fitted)
Official brick diagram from page 5, transcribed into seven connected process stages including both forming methods, all kiln temperatures and durations. Candidate scripts from pp. 13 and 16–17; handwritten uncertainties remain.
| ID | Official | Examiner | Mode | Lower | Official probability % | Tokens | Wall s |
|---|---:|---:|---:|---:|---:|---:|---:|
| B-A | 5 | 5.5 | 5.5 | 5 | 25 | 1734 | 9.8 |
| B-C | 8.5 | 7.5 | 7.5 | 7 | 0 | 1656 | 8.5 |

Task 1 MAE 0.75 on two scripts; never apply Task 2 offset. Nine distinct candidate scripts scored this round, plus one split-mode repeat (two API calls). No empirical probability calibration demonstrated. Raw examiner probability of official score remains zero for multiple high-band cases. Do not claim official equivalence.
