# Agent Operating Instructions

These instructions apply to every coding, research, design, and documentation agent working in this repository.

## 1. Source of truth

Before starting a task:

1. Read this file.
2. Read the relevant project documents in `docs/`.
3. Inspect the current repository state and existing implementation.
4. Consult the Graphify knowledge graph, when it has been generated and is available, for related concepts, dependencies, modules, and decisions.
5. Check relevant Architecture Decision Records in `docs/decisions/`.

Documentation and the current codebase must be considered together. Do not assume the graph is complete or more authoritative than the source documents and code.

## 2. Do not guess critical details

Never silently assume or invent:

- Product requirements or user workflows.
- Scientific meaning, units, baselines, thresholds, or confidence levels.
- Data source availability, licensing, attribution requirements, update frequency, or spatial/temporal resolution.
- API contracts, database schemas, authentication or authorization behavior.
- Architecture, frameworks, infrastructure, deployment targets, or security controls.
- Forecast skill, prediction accuracy, or agricultural impact.
- Missing behavior that materially affects users or data integrity.

If information is missing, ambiguous, contradictory, or consequential, stop the affected work and ask the project owner a concise, specific question. Explain why the answer matters and, where useful, present options with trade-offs.

Do not ask questions for every harmless implementation detail. For low-risk, reversible choices, propose a sensible default, state the assumption, and keep it easy to change.

## 3. Decision severity

### Must ask before proceeding

Ask before making decisions that affect product scope, scientific interpretation, data licensing, privacy, security, architecture boundaries, persistent data models, public APIs, or significant dependencies and operating costs.

### May propose and proceed cautiously

For local, reversible implementation details that do not change product behavior or system boundaries, choose a conventional solution, document the choice, and report it.

## 4. Conflicts and uncertainty

- If documents conflict, do not choose one silently. Identify the conflict and request resolution.
- If the graph conflicts with current source documents or code, report it and verify the underlying source.
- If a source cannot be verified, label the information as unverified.
- Separate facts, hypotheses, assumptions, and recommendations.
- Never turn an assumption into an approved requirement without confirmation.

## 5. Change control

For every significant decision:

1. Explain the problem and alternatives.
2. Record the approved decision in an ADR under `docs/decisions/`.
3. Update affected project documents.
4. Update or regenerate Graphify knowledge as appropriate.
5. Keep implementation, tests, and documentation consistent.

Do not create an ADR for every trivial code choice.

## 6. Scientific integrity

- Never present AI-generated content as an official forecast or scientific observation.
- Preserve source, timestamp, units, spatial resolution, temporal resolution, methodology, and uncertainty wherever available.
- Distinguish observed data, reanalysis, historical indicators, seasonal forecasts, climate projections, and scenarios.
- Do not claim that a forecast predicts a specific country's conditions for a future year unless the source and methodology genuinely support that statement.
- Do not fabricate datasets, measurements, citations, confidence values, or model performance.
- AI must explain and contextualize source data, not manufacture scientific certainty.

## 7. Engineering quality

- Follow the approved architecture and engineering standards.
- Prefer small, reviewable changes.
- Add or update tests for changed behavior.
- Consider accessibility, responsive behavior, performance, security, maintainability, and error states.
- Avoid unnecessary dependencies and infrastructure.
- Do not introduce mock data into production paths without clearly identifying it.
- Never claim a task is complete unless the relevant checks have actually been run.

## 8. Task communication

Before implementation, summarize:
- What you understand the task to be.
- Which documents and graph areas you consulted.
- Relevant dependencies and constraints.
- Unresolved questions or assumptions.

After implementation, report:
- What changed.
- Files affected.
- Tests and checks actually executed, including failures.
- Documentation or ADRs updated.
- Remaining risks and open questions.

## 9. Documentation-first rule

When implementation reveals missing or outdated requirements, pause if the gap is consequential. Propose the documentation change and obtain approval where required. The repository must remain understandable to a new contributor or a fresh agent session.
