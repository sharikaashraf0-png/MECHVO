# MECHVO Predictive Maintenance - Model Comparison

## Research context
All three versions use synthetic academic datasets.
Results do not establish real-world predictive accuracy.

## Test results

| Version | Accuracy | Balanced accuracy | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|
| V1 | 0.5324 | 0.5429 | 0.5080 | 0.8044 | 0.6227 |
| V2 | 0.4417 | 0.5541 | 0.2916 | 0.7901 | 0.4260 |
| V3 | 0.4506 | 0.5379 | 0.2346 | 0.6906 | 0.3502 |

## Research conclusion

The tested logistic regression models do not provide sufficient evidence for reliable predictive maintenance.

V3 did not outperform V1 or V2 on test balanced accuracy. Its test precision was also low, indicating many false alarms.

The majority-class baseline achieved higher raw accuracy because it predicted every test observation as negative. Balanced accuracy is therefore more informative for this comparison.

## Application decision

Do not enable predictive maintenance alerts or risk scores in MECHVO.
Keep the existing NO PREDICTIONS status.

Future validation requires genuine operational history and independently recorded failure outcomes.

## Dataset versions
- V1: predictive_maintenance_synthetic_v1.csv
- V2: predictive_maintenance_synthetic_v2.csv
- V3: predictive_maintenance_synthetic_v3.csv
