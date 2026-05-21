# Fixture Policy

This repository does not ship raw project fixtures yet.

Reason: the public surface should avoid accidental private prompts, completions, API keys, customer text, logs, billing exports, or copied third-party code. The current proof uses synthetic fixtures kept in the private lab workspace.

Public fixture rule for a later release:

- Include only tiny synthetic code examples.
- Avoid real API keys, prompts, completions, customer data, logs, invoices, or billing exports.
- Keep examples intentionally artificial so no repo owner is implied to have a cost problem.
- Prefer one fixture per rule family instead of copying full applications.

Until public fixtures exist, the README should point to the action workflow and describe the local proof baseline without shipping private or third-party data.
