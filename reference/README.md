# Reference catalogue

Names and source links extracted from the public Cortex XQL indexes by
`npm run reference:update`. Generated data is reviewed and committed, never fetched
by the installed extension. Descriptions and vendor examples are not copied.

The checked date describes this snapshot, not a supported product release.
Review dates are internal provenance and are not displayed in editor help or
diagnostics. `packages/core/stage-help.ts` provides reviewed, independently written
definitions for every catalogued stage, using each catalogue entry's official
source link. Reviewed on 2026-11-05 against the individual stage pages; transpose
has only the official stage-index description, and datamodel uses the linked XDM
best-practices page. The index's conflicting preset/view descriptions are not used.
The switch stage was added on 2026-11-24 from its own page, which supports it only
in Data Pipeline filters; its case/default clauses get no dedicated parsing.
Unknown names produce warnings, because the catalogue can be incomplete.
External draft links in the indexes are replaced by citations to the official index.
So are broken index links: `json_functions_reference`'s page was removed, and its
index row now has no working target.
The separately documented `datamodel` entry is curated in the update script.

Stage-qualified function labels retain their context annotations and public source
links. A function used by both comp and windowcomp has one completion entry with
both source contexts; do not discard it because the display label has extra text.

`signatures.json` schema v2 is a separate curated set of call forms. Each form has
contexts, parameter optional/repeat flags, known/unknown arity, positional/special
syntax, validation permission, source and checked date. Empty parameters mean zero
arguments only when arityKnown is true. Special forms need their own display label.
All eight migrated baseline forms remain displayOnly; none authorizes rejection.

Migration is one-way: only v2 persisted facts pass build validation. The existing
core facade temporarily derives its old display shape from v2; it does not accept
v1 data. Runtime code reads curated forms only. `coverage.json` accounts for every
catalogue name, including aggregate contexts, and stays out of the VSIX along with
syntax/stage development facts. Run `node scripts/validate-reference.mjs` or check.

Function summaries are original one- or two-sentence descriptions written from each
function's official page (reviewed 2026-11-26 for every function that lacked one).
Where a page contradicts itself, the summary follows a synthetic test query:
`incidrlist` matches when any address is in range, `is_known_private_ipv4` covers
the RFC 1918 ranges only, and `extract_time`'s DAYOFWEEK counts Sunday as 1. The
same queries settled nine argument counts; each coverage entry's reason says what
they showed and when. Test queries use literal inputs only.

Test queries on 2026-11-30 and 2026-12-01 also covered functions whose pages are
consistent but wrong, and twelve listed functions that don't run (six refused by
name, six failing with a server error). Those summaries lead with what the queries
found and keep the page's meaning after it; CHANGELOG.md lists them. Names and
argument counts are unchanged, so no new warning comes from these results.
`tests/functions.test.cjs` keeps these findings from being overwritten.

The name-index refresh does not overwrite curated facts. It fails before writing
if a previously reviewed name disappears; intentional removals require a separately
reviewed inventory change. After a refresh, reconcile coverage/date/context/source
changes before check can pass. No automatic signature extraction or network tests.
