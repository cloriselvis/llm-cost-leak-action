const fs = require("fs");
const path = require("path");

const ignoredDirectoryNames = new Set([
  ".git",
  ".venv",
  "__pycache__",
  "coverage",
  "dist",
  "docs",
  "examples",
  "node_modules",
  "test",
  "tests"
]);
const scanFilePattern = /\.(js|mjs|cjs|ts|tsx|py)$/i;

const rules = [
  {
    id: "LLM-COST-001",
    severity: "high",
    title: "LLM call appears inside a retry or loop path",
    why: "Retries and loops can multiply the same expensive context before anyone sees the provider bill.",
    fix: "Set an explicit attempt ceiling, cost ceiling, and backoff policy; log per-attempt model, token, user, and feature metadata.",
    test(line, context) {
      return hasLlmCall(line) && /(retry|attempt|while\s*\(|for\s*\(|setInterval|Promise\.all)/i.test(context);
    }
  },
  {
    id: "LLM-COST-002",
    severity: "medium",
    title: "LLM call lacks nearby user/customer/feature attribution",
    why: "Total spend is not enough to understand feature margin, customer margin, or agent path economics.",
    fix: "Attach user, customer, feature, workflow, node, or agent identifiers to every LLM call or trace span.",
    test(line, context) {
      return hasLlmCall(line) && !/(metadata|tags|user_id|userId|customer_id|customerId|tenant_id|tenantId|account_id|accountId|feature|workflow|agent_id|agentId|trace_id|traceId)/i.test(context);
    }
  },
  {
    id: "LLM-COST-003",
    severity: "high",
    title: "Repeated full-context or history send without a cache/windowing hint",
    why: "Full conversation or document history sent on every call can dominate input-token cost.",
    fix: "Add summarization, retrieval, cache-aware prompts, truncation, or a windowing policy; report cached/read/write token assumptions separately.",
    test(line, context) {
      const repeatedContextMarker = /(\bhistory\b|\bconversation\b|\btranscript\b|\bentire\b|\bfull\b|\ball\b|concat\s*\(|\.join\s*\(|\.\.\.)/i;
      const payloadMarker = /\b(messages|prompt|input|context|history|conversation|transcript)\b/i;
      const lineMarker = repeatedContextMarker.test(line) || hasTextGenerationCall(line);
      if (!lineMarker) return false;
      const block = `${line}\n${context}`;
      return payloadMarker.test(block)
        && repeatedContextMarker.test(block)
        && hasTextGenerationCall(context)
        && !/(cache|cached|summary|summarize|truncate|window|slice|maxContext|retrieval)/i.test(context);
    }
  },
  {
    id: "LLM-COST-004",
    severity: "medium",
    title: "Expensive model appears hardcoded without routing policy",
    why: "Hardcoded premium models can turn simple tasks into avoidable margin loss.",
    fix: "Route easy tasks to cheaper models, keep an override path for hard cases, and record model choice in cost metadata.",
    test(line, context) {
      return /(["'`])(gpt-5|gpt-4\.1|gpt-4o(?!-mini)|o[13]|claude-(opus|sonnet)|gemini-.*pro)\1/i.test(line)
        && hasLlmCall(context)
        && !/(route|router|fallback|cheap|mini|haiku|flash|policy|classification)/i.test(context);
    }
  },
  {
    id: "LLM-COST-005",
    severity: "medium",
    title: "LLM call has no visible output cap",
    why: "Unbounded completions, verbose failures, and tool traces can inflate output-token spend.",
    fix: "Set max output tokens or an equivalent cap, and make long-output paths explicit.",
    test(line, context) {
      return hasTextGenerationCall(line) && !/(max_tokens|max_output_tokens|max_completion_tokens|maxTokens|maxOutputTokens|temperature|response_format)/i.test(context);
    }
  },
  {
    id: "LLM-COST-006",
    severity: "high",
    title: "Cost math ignores cache/reasoning/tool-call token categories",
    why: "Provider cost math can drift when cached tokens, reasoning tokens, context thresholds, or provider-specific usage fields are ignored.",
    fix: "Use provider-returned usage where possible; track input, output, cached read/write, reasoning, audio/image/tool tokens, and pricing source version.",
    window: 30,
    test(line, context) {
      const costMath = /(\breturn\b|=|\+=).*(_tokens|tokens?)\s*\*|input_tokens\s*\+\s*output_tokens/i.test(line);
      return costMath && !/(cached_tokens|cache_read|cache_creation|reasoning_tokens|audio_tokens|image_tokens|tool_calls|usage_details|prompt_tokens_details|pricing_source|model_cost_map)/i.test(context);
    }
  },
  {
    id: "LLM-COST-007",
    severity: "medium",
    title: "Agent/workflow file has LLM calls but no budget guard",
    why: "Long-running agents need cost ceilings before the billing dashboard becomes the alert.",
    fix: "Add a per-run, per-user, or per-customer budget ceiling and stop/warn behavior.",
    fileLevel: true,
    testFile(text) {
      return hasLlmCall(text) && /(agent|workflow|graph|node|planner|runner|loop)/i.test(text) && !/(budget|spendLimit|costLimit|maxCost|quota|ceiling|allowance)/i.test(text);
    }
  }
];

function hasLlmCall(text) {
  return /(chat\.completions\.create|responses\.create|openai\.(ChatCompletion|Completion|Image|Audio|Edit|Moderation)\.(create|transcribe|atranscribe|translate)|generateContent|llm\.invoke|model\.invoke|client\.(chat|responses)|litellm\.completion)/i.test(text)
    || /((anthropic|claude)[\s\S]{0,240}(messages\.create|client\.messages\.create)|(messages\.create|client\.messages\.create)[\s\S]{0,240}(anthropic|claude))/i.test(text);
}

function hasTextGenerationCall(text) {
  return /(chat\.completions\.create|responses\.create|openai\.(ChatCompletion|Completion|Edit)\.create|generateContent|llm\.invoke|model\.invoke|client\.(chat|responses)|litellm\.completion)/i.test(text)
    || /((anthropic|claude)[\s\S]{0,240}(messages\.create|client\.messages\.create)|(messages\.create|client\.messages\.create)[\s\S]{0,240}(anthropic|claude))/i.test(text);
}

function walkFiles(targetPath) {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Target does not exist: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (stat.isFile()) return [resolved];

  const files = [];
  for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || ignoredDirectoryNames.has(entry.name)) continue;
    const fullPath = path.join(resolved, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(fullPath));
    } else if (scanFilePattern.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

function scanFile(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/);
  const findings = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    for (const rule of rules.filter((item) => !item.fileLevel)) {
      const windowSize = rule.window || 6;
      const start = Math.max(0, index - windowSize);
      const end = Math.min(lines.length, index + windowSize + 1);
      const context = lines.slice(start, end).join("\n");
      if (!rule.test(line, context)) continue;
      findings.push({
        filePath,
        line: index + 1,
        rule,
        snippet: line.trim().slice(0, 240)
      });
    }
  }

  for (const rule of rules.filter((item) => item.fileLevel)) {
    if (!rule.testFile(text)) continue;
    findings.push({
      filePath,
      line: 1,
      rule,
      snippet: "File-level pattern: LLM/agent workflow without visible budget guard."
    });
  }

  return findings;
}

function scanTarget(targetPath, options = {}) {
  const files = walkFiles(targetPath);
  const findings = files.flatMap(scanFile);
  const groups = groupFindings(findings);
  const report = renderReport(targetPath, findings, {
    maxFindings: normalizeMaxFindings(options.maxFindings),
    generatedAt: options.generatedAt,
    filesCount: files.length
  });
  const bySeverity = findings.reduce((acc, finding) => {
    acc[finding.rule.severity] = (acc[finding.rule.severity] || 0) + 1;
    return acc;
  }, {});
  const byConfidence = groups.reduce((acc, group) => {
    acc[group.confidence] = (acc[group.confidence] || 0) + 1;
    return acc;
  }, {});

  return {
    files,
    findings,
    groups,
    report,
    summary: {
      filesCount: files.length,
      findingsCount: findings.length,
      groupedCount: groups.length,
      highSeverityCount: bySeverity.high || 0,
      mediumSeverityCount: bySeverity.medium || 0,
      highConfidenceCount: byConfidence["high-confidence"] || 0,
      reviewNeededCount: byConfidence["review-needed"] || 0
    }
  };
}

function writeReport(outputPath, report) {
  const resolvedOutput = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(resolvedOutput), { recursive: true });
  fs.writeFileSync(resolvedOutput, report, "utf8");
  return resolvedOutput;
}

function renderReport(targetPath, findings, options = {}) {
  const resolvedTarget = path.resolve(targetPath);
  const targetStat = fs.statSync(resolvedTarget);
  const targetBase = targetStat.isDirectory() ? resolvedTarget : path.dirname(resolvedTarget);
  const maxFindings = normalizeMaxFindings(options.maxFindings);
  const groups = groupFindings(findings);
  const bySeverity = findings.reduce((acc, finding) => {
    acc[finding.rule.severity] = (acc[finding.rule.severity] || 0) + 1;
    return acc;
  }, {});
  const byConfidence = groups.reduce((acc, group) => {
    acc[group.confidence] = (acc[group.confidence] || 0) + 1;
    return acc;
  }, {});
  const rel = (filePath) => {
    const resolvedFile = path.resolve(filePath);
    const withinTarget = path.relative(targetBase, resolvedFile);
    if (withinTarget && !withinTarget.startsWith("..") && !path.isAbsolute(withinTarget)) {
      return withinTarget.replace(/\\/g, "/");
    }
    return path.relative(process.cwd(), resolvedFile).replace(/\\/g, "/");
  };
  const ownerSummary = groups.slice(0, Math.min(5, maxFindings)).map((group, index) => [
    `${index + 1}. **${group.rule.title}** (${group.rule.id}, ${group.confidenceLabel})`,
    `   - Where: ${group.locations.slice(0, 3).map((item) => `\`${rel(item.filePath)}:${item.line}\``).join(", ")}${group.locations.length > 3 ? `, plus ${group.locations.length - 3} more` : ""}`,
    `   - Why it matters: ${group.rule.why}`,
    `   - First safe fix: ${group.rule.fix}`
  ].join("\n"));

  const highConfidenceGroups = groups.filter((group) => group.confidence === "high-confidence");
  const reviewGroups = groups.filter((group) => group.confidence === "review-needed");
  const highConfidenceRows = renderGroupRows(highConfidenceGroups, rel, maxFindings);
  const reviewRows = renderGroupRows(reviewGroups, rel, maxFindings);
  const truncatedGroupCount = Math.max(0, highConfidenceGroups.length - highConfidenceRows.length)
    + Math.max(0, reviewGroups.length - reviewRows.length);

  return [
    "# LLM Cost Leak Scanner Report",
    "",
    `Generated: ${options.generatedAt || new Date().toISOString()}`,
    `Target: \`${path.basename(resolvedTarget)}\``,
    "",
    "## Summary",
    "",
    `- Files scanned: ${options.filesCount || countFilesWithFindings(findings)}.`,
    `- Raw findings: ${findings.length}.`,
    `- Grouped issues for review: ${groups.length}.`,
    `- High severity: ${bySeverity.high || 0}`,
    `- Medium severity: ${bySeverity.medium || 0}`,
    `- High-confidence grouped issues: ${byConfidence["high-confidence"] || 0}`,
    `- Review-needed grouped issues: ${byConfidence["review-needed"] || 0}`,
    `- Report table row cap: ${maxFindings}`,
    truncatedGroupCount ? `- Report tables truncated by ${truncatedGroupCount} grouped issue rows. Counts above use the full scan.` : "- Report tables were not truncated.",
    "",
    "This report estimates cost-risk patterns. It does not calculate exact provider bills and does not collect prompts, completions, API keys, or private logs.",
    "",
    "## Owner-Facing Summary",
    "",
    ownerSummary.length ? ownerSummary.join("\n\n") : "No grouped issues found.",
    "",
    "## High-Confidence Issues",
    "",
    highConfidenceRows.length ? "| Severity | Rule | Group | Locations | Why it matters | First safe fix | Example |" : "No high-confidence issues.",
    highConfidenceRows.length ? "| --- | --- | --- | --- | --- | --- | --- |" : "",
    ...highConfidenceRows,
    "",
    "## Review-Needed Issues",
    "",
    reviewRows.length ? "| Severity | Rule | Group | Locations | Why it matters | First safe fix | Example |" : "No review-needed issues.",
    reviewRows.length ? "| --- | --- | --- | --- | --- | --- | --- |" : "",
    ...reviewRows,
    "",
    "## Rule Details",
    "",
    ...rules.map((rule) => [
      `### ${rule.id}: ${rule.title}`,
      "",
      `- Severity: ${rule.severity}`,
      `- Why it matters: ${rule.why}`,
      `- First safe fix: ${rule.fix}`,
      ""
    ].join("\n")),
    "## Commercial Read",
    "",
    "If this scanner can produce a clear report on synthetic and public examples, the next route test is not paid setup. The next test is whether a README/demo report can attract a repo-run request, star, issue, sponsor question, or inbound pricing question without cold outreach.",
    ""
  ].join("\n");
}

function countFilesWithFindings(findings) {
  const uniqueFiles = new Set(findings.map((finding) => finding.filePath));
  return uniqueFiles.size;
}

function normalizeMaxFindings(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return 200;
  return Math.floor(parsed);
}

function escapeTable(value) {
  return String(value || "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function groupFindings(findings) {
  const severityOrder = { high: 0, medium: 1 };
  const groupsByKey = new Map();
  for (const finding of findings) {
    const key = finding.rule.id;
    const existing = groupsByKey.get(key);
    if (existing) {
      existing.findings.push(finding);
      existing.locations.push({ filePath: finding.filePath, line: finding.line });
      continue;
    }
    const confidence = confidenceForRule(finding.rule.id);
    groupsByKey.set(key, {
      rule: finding.rule,
      confidence,
      confidenceLabel: confidence === "high-confidence" ? "high confidence" : "review needed",
      findings: [finding],
      locations: [{ filePath: finding.filePath, line: finding.line }]
    });
  }

  return Array.from(groupsByKey.values()).sort((left, right) => {
    if (severityOrder[left.rule.severity] !== severityOrder[right.rule.severity]) {
      return severityOrder[left.rule.severity] - severityOrder[right.rule.severity];
    }
    if (left.confidence !== right.confidence) {
      return left.confidence === "high-confidence" ? -1 : 1;
    }
    return left.rule.id.localeCompare(right.rule.id);
  });
}

function confidenceForRule(ruleId) {
  if (["LLM-COST-001", "LLM-COST-003", "LLM-COST-004", "LLM-COST-006"].includes(ruleId)) {
    return "high-confidence";
  }
  return "review-needed";
}

function renderGroupRows(groups, rel, maxRows) {
  return groups.slice(0, maxRows).map((group) => {
    const firstFinding = group.findings[0];
    const locations = group.locations
      .slice(0, 4)
      .map((item) => `\`${rel(item.filePath)}:${item.line}\``)
      .join("<br>");
    const suffix = group.locations.length > 4 ? `<br>+${group.locations.length - 4} more` : "";
    const example = firstFinding ? firstFinding.snippet : "";
    return `| ${group.rule.severity} | ${group.rule.id} | ${escapeTable(group.rule.title)} | ${locations}${suffix} | ${escapeTable(group.rule.why)} | ${escapeTable(group.rule.fix)} | ${escapeTable(example)} |`;
  });
}

module.exports = {
  rules,
  scanTarget,
  writeReport,
  renderReport,
  groupFindings,
  walkFiles,
  scanFile
};
