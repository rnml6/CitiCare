# Standardized medical conditions

The starter catalog in `src/utils/medicalConditions.js` uses terminology from
[MedlinePlus Health Topics](https://medlineplus.gov/healthtopics.html), including
[High Blood Pressure (also called Hypertension)](https://medlineplus.gov/highbloodpressure.html),
[COPD](https://medlineplus.gov/copd.html), and
[Diabetes Type 2](https://medlineplus.gov/diabetestype2.html). Abbreviations such
as HTN and CKD are matched only in the structured condition-name field.

Before marking the catalog healthcare professional–approved, have the local
clinical lead review the names and each alias for local usage, and record the
reviewer, date, and approved catalog version. Review future additions the same
way. Never map broad or ambiguous terms to a more specific diagnosis (for
example, `Diabetes` must not become `Type 2 Diabetes`).

The catalog suggests standard names in resident and consultation forms. The API
normalizes known names and aliases on save. Unlisted names remain available as
free text. Analytics normalize legacy labels at read time and count each
resident once per condition. No database migration is required; existing rows
and narrative notes are not rewritten.
