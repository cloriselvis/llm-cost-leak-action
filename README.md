# LLM Cost Leak Check

GitHub Action that scans code for likely expensive LLM API usage patterns and writes a Markdown preflight report.

This is a heuristic preflight check, not a billing dashboard or observability stack. It is designed to catch code patterns that often create surprise LLM spend before runtime instrumentation is in place.

## Quick Start

```yaml
name: LLM cost leak check

on:
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: cloriselvis/llm-cost-leak-action@main
        with:
          path: "."
          output: "llm-cost-leak-report.md"
          fail-on: "never"
          max-findings: "200"

      - uses: actions/upload-artifact@v4
        with:
          name: llm-cost-leak-report
          path: llm-cost-leak-report.md
```

For a tagged release later, replace `@main` with the release tag. This first public proof does not publish a release tag yet.

## What It Looks For

- LLM calls inside retry, loop, interval, or fan-out paths.
- Repeated full context, history, or transcript sends without cache, summary, retrieval, or windowing hints.
- Hardcoded premium model choices without a visible routing policy.
- LLM calls without nearby user, customer, feature, workflow, agent, or trace attribution.
- Text generation calls without visible output caps.
- Cost math that ignores cache, reasoning, audio/image, tool-call, or provider-specific usage fields.
- Agent or workflow files with LLM calls but no visible budget guard.

## What It Is Not

- It does not calculate an exact provider bill.
- It does not replace Langfuse, Helicone, Portkey, CostLayer, LiteLLM, provider billing dashboards, or runtime tracing.
- It does not guarantee savings.
- It does not prove that a repository is safe or unsafe.
- It can produce false positives and should be reviewed by a maintainer before changes are made.

## Inputs

| Input | Default | Notes |
| --- | --- | --- |
| `path` | `.` | File or directory to scan. |
| `output` | `llm-cost-leak-report.md` | Markdown report path. |
| `fail-on` | `never` | `never`, `high`, or `any`. The default is report-first. |
| `max-findings` | `200` | Caps grouped rows shown in each report table. Summary counts still use the full scan. |

## Outputs

| Output | Meaning |
| --- | --- |
| `report-path` | Absolute path to the generated report. |
| `findings-count` | Total raw findings. |
| `grouped-count` | Grouped issue count. |
| `high-confidence-count` | High-confidence grouped issue count. |

## Privacy Boundary

- Runs inside the GitHub Actions runner.
- Does not make network calls.
- Does not send code, prompts, completions, API keys, reports, logs, or billing exports to an external service.
- Scans only the configured checkout path or explicit `path`.
- Writes a local Markdown report, action outputs, and an optional step summary.

Do not upload private prompts, completions, keys, customer data, raw logs, or billing exports to this repository when filing issues or asking for help. Use sanitized snippets only.

## Local Usage

From the repository root:

```powershell
$env:INPUT_PATH='.'
$env:INPUT_OUTPUT='llm-cost-leak-report.md'
$env:INPUT_FAIL_ON='never'
$env:INPUT_MAX_FINDINGS='200'
node dist/index.js
```

Internal pre-publication fixture baseline:

- 12 raw findings
- 7 grouped issues
- 4 high-confidence grouped issues

## Current Status

This is an early free beta. Use it as a report-first check, review the Markdown output before making changes, and expect false positives while the rules are still being tuned.

The first public proof should measure usage signals before any paid rail:

- stars, watches, forks,
- issues or rule requests,
- action usage references,
- repo traffic/clones if visible,
- requested repo runs or sanitized samples,
- sponsor, pricing, hosted report, or paid-audit questions.
