# Knowledge Tracing

BKT is implemented with evidence update followed by the learning transition:

- P(init), P(learn), P(guess), P(slip)
- current mastery probability
- attempts
- model version
- immutable attempt/skill update history

Defaults are starting values, not calibrated population parameters. Small samples are labeled insufficient. Calibration exposes log loss, Brier score, calibration error, and a constant 0.5 baseline.
