# Metabase Hybrid | metabase-hybrid

Build an Angular BI platform combining native dashboards with optional
Metabase analytics behind FastAPI. Retain the shared database and REST paths.

## Hybrid milestones and parity checklist

- Planned before adapter work. Pin the intended Metabase version and edition.
  Verify OSS capabilities, API compatibility, authentication, embedding
  restrictions, branding, redistribution and licensing against official
  documentation and a test instance. Record evidence and decision per feature.
  No capability or license clearance is assumed here. Do not copy proprietary code or assets.
- Planned after phase 6, subject to review. Implement a backend Metabase adapter.
  Test supported question results against native widget fixtures and verify
  denied access, API drift and provider outages fail safely.
- License-dependent after phase 9. Evaluate embedded questions and dashboards,
  filter support and interactive access separately. Keep signing server-side.
  Demonstrate approved embeds beside native widgets, verify isolation and
  expiry, and disable unavailable modes. Test standalone native publishing in phase 10.

## Baseline and parity checklist

Phase 0 only. Both projects start at 56d2075a34b60d967caa348290ecb3ba06458036.
Status reflects source and spec inspection. No new test run or claim of parity.
Implemented means present in this snapshot. Partial identifies outstanding work.
Planned items require implementation and acceptance tests. License-dependent
items also require a documented review before development.

| Capability | Status | Evidence or remaining scope |
| --- | --- | --- |
| Versioned DashboardConfig v1 | Implemented | projects/dashboard-sdk/src/lib/dashboard-config contains schema, fixtures, rules and Stage 2 opt-in validation and migration |
| Angular rendering | Implemented | projects/dashboard-sdk includes renderer, orchestration, filters and 13 widgets including table, map and statistic card |
| Studio editing (3A) | Implemented | projects/dashboard-studio/src/app includes palette, selection, duplicate/reorder/remove widgets, undo/redo, mock preview, diagnostics and JSON import/export |
| Appearance (3B-1) | Partial | Theme, supported widget colors, grid placement, breakpoint overrides and device previews exist. Finish styling and direct manipulation below |
| Data binding and filtering | Partial | SDK runtime support exists. Studio needs visual discovery, binding, mapping and interactions |
| Connections and self-service queries | Planned | Phases 4 through 8 |
| Dashboard lifecycle and hosted embedding | Partial | SDK rendering and config exchange exist. Add persistence, versioning and independent publication |
| Platform administration and delivery | Planned | Phase 11 |

## Shared architecture

Angular Studio authors a versioned config consumed by the Angular SDK and existing
consumer. Keep provider code outside the SDK. FastAPI authenticates the caller,
checks resource permissions and resolves opaque connection and question IDs.
A provider interface advertises capabilities and handles connection tests,
discovery, preview and execution. Return typed columns, rows, pagination and
safe errors. Map results to native widgets at the application boundary.
Keep embedded content separate from tabular results. Reject unsupported operations.
Validate config on both sides against the same schema, rules and fixtures.
Version incompatible changes and test migrations against old exports.

## Shared roadmap and acceptance criteria

Each numbered phase is future work for both branches. Require automated coverage
and a Studio demonstration for each applicable user flow before marking complete.

1. Finish widget styling. Inventory all 13 widgets and expose applicable backgrounds,
   colors, fonts, borders, shadows and spacing. Verify defaults, undo, preview
   and export/reimport at each breakpoint.
2. Add drag-and-drop and resizing. Verify grid bounds, collision handling,
   responsive overrides, keyboard controls and undo/redo.
3. Establish FastAPI with authentication, role checks, auditing and contract tests.
   Deny unauthorized access and match SDK fixture outcomes.
4. Build GUI wizards for PostgreSQL, MariaDB, MySQL and REST GET/POST.
   Test, save and reopen connections without exposing credentials.
5. Discover schemas, tables, columns and JSON fields from inspected responses.
   Show bounded previews and hide inaccessible resources.
6. Formalize provider interfaces across connectors. Run common contract tests
   and expose only supported operations in Studio.
7. Build visual queries with source/schema/table and column selection, joins,
   nested filters, sorting, grouping, date buckets, calculated fields, count,
   sum, average, min and max. Compare previews against fixture results.
   Gate the advanced SQL editor separately by permission.
8. Save questions and reusable datasets. Verify reuse across dashboards and
   denial after permission revocation.
9. Add visual binding, chart suggestions and filter mapping. Use the test below.
10. Persist, duplicate, template, version, restore and publish dashboards.
    Embed a published version in an SDK host while keeping drafts private.
11. Expand visualizations and add user management, collections, folders,
    dashboard and source permissions, audit review, permission-aware caching,
    CSV/Excel/PDF exports, schedules, reports, alerts and sharing.
    Test access isolation across delivery channels and rehearse deployment
    and rollback from production documentation.

### Filter acceptance test

Without code or JSON edits, create a District dropdown with dynamic options
from a database column or API field. Visually connect it to a chart, table
and statistic card using a column, GET parameter and POST body field.
Verify all three refresh, unrelated widgets stay unchanged and mappings survive
reload. Test defaults, clear/reset, searchable and multi-select options,
dates and ranges, numbers and ranges, text, booleans and cascading options.
Check widget cross-filtering, drill-down and authorized drill-through.

## Security gates

Keep all credentials, API tokens and signing keys in backend secret storage.
Never include secrets in frontend code, exported JSON, logs or previews.
Existing Studio credential warnings alone do not enforce this requirement.
Test export rejection and redaction. Reauthorize metadata, queries, embeds,
downloads and scheduled jobs server-side. Default to read-only database roles,
bind values, allowlist identifiers and enforce time, row, byte and concurrency
limits even for advanced SQL. Prevent SSRF with approved destinations, scheme
and port restrictions, DNS and redirect checks, blocked internal and metadata
addresses and network egress controls. Test denial paths.

## Foundation synchronization

Keep master as the reviewed provider-neutral baseline. Develop common changes
on short-lived branches from master. Check SDK, Studio, contract fixtures and
backward compatibility with existing consumer usage before approval.
After review, merge updated master into each project separately and rerun
shared and provider tests. Record the adopted commit. Extract common fixes
for separate review. Never merge either product branch back into master.

## Independent local development

Use a separate PowerShell terminal per worktree. These are future setup
commands once dependency installation is approved. Each checkout needs its
own node_modules and dist. Build the SDK first because tsconfig resolves
dashboard-sdk from dist. No backend is needed for the baseline mock preview.

```powershell
Set-Location 'C:\Users\Suraj\Downloads\universal-dashboard-metabase'
git status --short --branch
npm ci
npm run build -- dashboard-sdk
npm run build -- dashboard-studio
npm run build -- universal-dashboard-sdk
npm test -- dashboard-sdk --watch=false
npm test -- dashboard-studio --watch=false
npm test -- universal-dashboard-sdk --watch=false
npm start -- dashboard-studio --port 4201
```
