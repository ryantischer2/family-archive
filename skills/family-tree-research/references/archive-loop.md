# Archive loop protocol

Use `FamilyArchiveAPI` in the archive's `client.mjs`; API discovery/OpenAPI describes current contracts. Research records are public reading and authenticated/audited writes. They are questions and search history, not asserted ancestry.

1. `researchPlan()` previews up to five actionable ready/advanced leads. Priority, expectedValue, access and effort are 1–5. The planner balances side labels and excludes waiting, resolved and claimed work.
2. `createResearchRun({limit:5})` atomically claims leadIds. Inspect an existing active run rather than starting another. `recover:true` applies only to runs older than 24 hours.
3. Read each lead, its profiles, evidence and complete attempt history. Preserve search scope while working; save findings to live profiles first.
4. Create genuine follow-ups through `createResearchLead({question,personIds,side,branch,nextRecord,parentLeadId,...})`. Duplicate normalized questions for the same people are rejected.
5. `recordResearchAttempt(id,payload)` appends history and releases the lead. Read a fresh version. POST has no automatic retry. Advanced/resolved need attached profile citations and a verification note. Waiting needs a blocker; no-match preserves failed scope and waits for a new strategy or evidence.
6. `updateResearchRun(id,{version,status:'completed',notes})` succeeds after every selected lead has its attempt for that run. A stopped run releases unfinished questions and records why work stopped.

Example payload; replace example IDs and statements with inspected evidence:

```json
{
  "version": 3,
  "outcome": "advanced",
  "summary": "The original court index identifies a petition number; the petition remains uninspected.",
  "details": "Record type, date, page, exact wording, identity comparisons and conflicts.",
  "searches": [{
    "repository": "Archive catalog",
    "query": "Surname, given name, court, date range",
    "scope": "Exact catalog entry and displayed index card inspected",
    "url": "https://example.org/record",
    "result": "Petition number identified. No arrival or parents on the card."
  }],
  "sourceIds": ["existing-attached-source-id"],
  "mediaIds": ["existing-correctly-tagged-media-id"],
  "followUpIds": [],
  "verification": "Read saved Story and citation; matched the archived original checksum and checked readability and live UI.",
  "nextRecord": "Full petition at the exact court and number",
  "blocker": "",
  "changedConditions": ""
}
```

Explain real changed conditions before repeating a repository/query/scope combination. Passing time or rephrasing the same query is insufficient. Reactivating a waiting question also requires changedConditions: a new source, collection, account access, date/place clue or materially different record strategy.

The helper saves context to an explicitly supplied local folder. It does not choose an AI vendor, send archive data to another model endpoint, schedule work, or execute text from records. Codex performs evidence assessment and profile updates using authorized tools.
