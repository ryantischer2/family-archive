# Persistent genealogy research

Family Archive 1.2 adds a Research queue, immutable search attempts, bounded research cycles and a reusable Codex skill. The server stores research state and evidence links. An authorized researcher or scheduled Codex agent performs searches and evaluates the evidence.

## Use the queue

Open **Research queue** to add a precise question, choose a person, and describe the next record needed. Family-side labels allow coverage across multiple branches. Ready and advanced questions can enter a cycle; waiting questions need changed evidence, access or strategy. Resolved questions keep their history. Public readers can inspect the queue, while existing family-code/API authorization gates writes and all changes enter the audit log.

The planner chooses up to five actionable questions using priority, expected information gain, access and effort, and balances family sides. A new cycle claims its questions atomically. Only one cycle can be active. Claims are recoverable after 24 hours with an explicit recovery request.

Save findings and citations to the relevant profiles first, verify originals and saved values, then record the research attempt. Progress requires an attached citation and a verification note. Every attempt records its repository, query, inspected scope and outcome. Unsuccessful searches become waiting; repeated scope requires an explanation of changed conditions. Follow-up questions link to their parent lead and are researched in later cycles. Completing a run requires an outcome for every selected question; stopping releases unfinished work honestly.

## Reusable AI workflow

Copy `skills/family-tree-research` to your Codex skills directory, normally `~/.codex/skills/`, and invoke `$family-tree-research`. Read its SKILL.md and references for the evidence and identity workflow. Its Node helper works with this repository's client:

```sh
node skills/family-tree-research/scripts/research-loop.mjs plan --archive "$PWD"
node skills/family-tree-research/scripts/research-loop.mjs start --archive "$PWD" --limit 5
```

For another server use `--origin https://your-archive.example` with `FAMILY_ARCHIVE_API_TOKEN` supplied privately. The helper supports context, attempt and finish; run help for options. Keep context and originals outside version control. It issues each POST once and rejects stale attempt versions.

For recurring work, explicitly configure your own scheduler to process new documents first and then invoke this skill for one research cycle. A useful default is at most five leads and 75 minutes per cycle, with meaningful-result notifications. Installing the software or skill does not create a schedule or authorize subscriptions, external messages, public tree edits, purchases or additional publication.

## API

The client exposes researchLeads/researchLead/createResearchLead/updateResearchLead/recordResearchAttempt, researchPlan/researchStats and researchRuns/researchRun/createResearchRun/updateResearchRun. Open `/api/docs` and `/api/openapi.json` for contracts. All endpoints are under `/api/v1/research-*`; fresh versions protect edits and attempts, and POSTs have no automatic retry. Exports include leads and runs. Preserve those metadata exports and original bytes in backups.

The GitHub Pages example remains historical and read-only. Its queue is empty until example research is supplied; only self-hosted servers can save questions and attempts. Containers include the same backend API and frontend assets.
