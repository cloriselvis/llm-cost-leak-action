#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { scanTarget, writeReport } = require("./scanner");

function input(name, fallback) {
  const key = `INPUT_${name.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
  const value = process.env[key];
  return value && value.trim() ? value.trim() : fallback;
}

function appendEnvFile(filePath, lines) {
  if (!filePath) return;
  fs.appendFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function main() {
  const targetPath = path.resolve(process.cwd(), input("path", "."));
  const outputPath = path.resolve(process.cwd(), input("output", "llm-cost-leak-report.md"));
  const failOn = input("fail-on", "never").toLowerCase();
  const maxFindings = Number(input("max-findings", "200"));
  const result = scanTarget(targetPath, { maxFindings });
  const reportPath = writeReport(outputPath, result.report);

  const outputs = {
    "report-path": reportPath,
    "findings-count": String(result.summary.findingsCount),
    "grouped-count": String(result.summary.groupedCount),
    "high-confidence-count": String(result.summary.highConfidenceCount)
  };

  appendEnvFile(process.env.GITHUB_OUTPUT, Object.entries(outputs).map(([key, value]) => `${key}=${value}`));
  appendEnvFile(process.env.GITHUB_STEP_SUMMARY, [
    "## LLM Cost Leak Check",
    "",
    `- Report: \`${reportPath}\``,
    `- Raw findings: ${outputs["findings-count"]}`,
    `- Grouped issues: ${outputs["grouped-count"]}`,
    `- High-confidence grouped issues: ${outputs["high-confidence-count"]}`,
    `- Report table row cap: ${Number.isFinite(maxFindings) ? maxFindings : 200}`,
    "",
    "This local proof ran without network calls or external services."
  ]);

  const actionResult = {
    reportPath,
    findingsCount: Number(outputs["findings-count"]),
    groupedCount: result.summary.groupedCount,
    highConfidenceCount: result.summary.highConfidenceCount,
    highSeverityCount: result.summary.highSeverityCount,
    maxFindings: Number.isFinite(maxFindings) ? maxFindings : 200,
    failOn,
    scanner: "standalone-package-module"
  };

  process.stdout.write(`${JSON.stringify(actionResult, null, 2)}\n`);

  if (failOn === "any" && actionResult.findingsCount > 0) process.exit(1);
  if (failOn === "high" && (actionResult.highConfidenceCount > 0 || actionResult.highSeverityCount > 0)) process.exit(1);
}

main();
