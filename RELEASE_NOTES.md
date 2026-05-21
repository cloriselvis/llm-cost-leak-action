# Release Notes Draft

## v0.1.0

Initial free beta for `llm-cost-leak-action`.

### Included

- Root `action.yml` using `node20`.
- Public-facing README with quick start, limits, privacy boundary, and measurement signals.
- MIT license decision.
- Package-local scanner implementation in `src/scanner.js`.
- Action wrapper in `src/index.js`.
- Runtime entrypoint in `dist/index.js`.
- Example workflow at `examples/basic.yml`.
- Fixture policy at `docs/fixture-policy.md`.

### Current Proof

Synthetic fixture run baseline:

- 12 raw findings
- 7 grouped issues
- 4 high-confidence grouped issues

The action writes:

- Markdown report
- `report-path`
- `findings-count`
- `grouped-count`
- `high-confidence-count`
- step summary when `GITHUB_STEP_SUMMARY` is present

### Hold Conditions

Do not add paid rails or Marketplace listing if any of these remain unresolved:

- public copy implies exact savings or billing accuracy,
- example workflow requires write permissions,
- release would require Marketplace agreement, Sponsors, payout, KYC, tax, bank, or security changes,
- no measurement window is defined,
- no clear mutate/demote rule exists after first exposure,
- the action still looks like scanner polish without a path to usage signals.

### First Measurement Window If Published Later

Measure for 24-72 hours and then again after one week:

- repo visits/clones if visible,
- stars, watches, forks,
- issues or discussions,
- rule requests,
- action usage references,
- requested repo runs or sanitized sample requests,
- sponsor, pricing, hosted report, or paid-audit questions.

Promote only on usage or payment-intent signals. Hold or mutate if the action receives only passive views or generic technical admiration.
