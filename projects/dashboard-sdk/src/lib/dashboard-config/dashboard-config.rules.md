# DashboardConfig v1 shared contract rules

This document accompanies `dashboard-config.schema.json` (JSON Schema draft 2020-12) and `dashboard-config.fixtures.json`. It is a language-neutral specification for Dashboard Studio, the Platform Backend, and the SDK's runtime validation layer (Stage 2, implemented in `dashboard-config.validation.ts`). The Platform Backend can consume all three files directly with any draft-2020-12 JSON Schema validator without installing `dashboard-sdk` or any `@angular/*` package.

## 1. Versioning

- `schemaVersion` is optional. **Omission means version 1**; `1` is the only supported explicit value in this schema.
- All existing unversioned `DashboardConfig` values remain valid v1 configs.
- v1 allows additive optional fields only. Any breaking or removal change requires a new explicit version (`2`, …), a migration registry, and version negotiation between Studio, SDK, and Platform Backend.
- Studio/Backend envelope metadata (`id`, `name`, `templateId`, `owner`, timestamps, permissions, publish state) lives **outside** `DashboardConfig`. If the envelope also carries a contract version, it must match the embedded `schemaVersion`; avoid competing version numbers.
- The npm package version (`0.0.1` at this stage) is independent of `schemaVersion`.

## 2. Unknown properties and the `extensions` contract

- Known objects use `additionalProperties: false` (or `unevaluatedProperties: false` where `allOf` combines the widget base with a type-specific schema). Misspelled keys such as `schemaVersoin` or `barColour` are errors, not silently ignored.
- Intentional extension data belongs in the optional `extensions` bag on `DashboardConfig` and on every widget via `DashboardWidgetConfigBase`: `Record<string, DashboardJsonValue>`.
  - Vendor-namespaced keys (e.g. `"com.example.studio"`) are **recommended** to avoid collisions between Studio, Backend, and customer applications, but **not required**: existing extension keys do not need to contain a dot. Runtime validation and the schema require only that bag keys be non-empty, trimmed, and safe (not `__proto__`, `prototype`, or `constructor`).
  - The only dotted-namespace requirement in the whole contract is the `unknownExtensionNamespace` option of `migrateDashboardConfig()` with the `'moveToExtensions'` policy (see section 3). It must be a non-empty, trimmed, dotted vendor namespace (e.g. `"com.example.studio"`); a missing or non-dotted value is rejected with `MISSING_OPTION` / `INVALID_OPTION` and no config is produced.
  - Extension values are **opaque JSON**: stored verbatim, never executed, never read by the SDK renderer or data services, and never merged into `request.url`, `request.headers`, `request.body`, or `filterBindings`.
  - `propertyNames` in the schema blocks unsafe keys (`__proto__`, `prototype`, `constructor`) and empty/whitespace-only keys; the SDK runtime validator enforces the same key rules recursively.
- **v1 extension limits** (documented constants `DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH = 8` and `DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES = 65536`):
  - **Maximum nesting depth: 8** per extension bag. Depth 0 is the bag itself; every nested object or array adds one level.
  - **Maximum serialized size: 64 KB (65,536 UTF-8 bytes)** of `JSON.stringify(bag)` per extension bag. Root and widget extension bags are counted independently.
  - JSON Schema draft 2020-12 cannot natively bound recursive depth or UTF-8 byte size. The SDK runtime validator (`validateDashboardConfig()`, implemented) and the Platform Backend validator **must enforce identical limits** using the shared fixture vectors in `dashboard-config.fixtures.json` (`runtimeOnly` vectors cover depth-9 and 65,537-byte cases that the schema necessarily accepts).

## 3. Runtime validation and safe migration (Stage 2, implemented)

The SDK exposes framework-independent, zero-runtime-dependency functions from `dashboard-config.validation.ts` (publicly exported by `dashboard-sdk`): `validateDashboardConfig()` and `migrateDashboardConfig()`. They accept `unknown` input, never mutate input, and use prototype-safe cloning/inspection (`Object.hasOwn`, `Object.defineProperty`, `Object.getOwnPropertyNames`).

### 3.1 `validateDashboardConfig(input: unknown)`

Read-only validation against the v1 contract. Returns `DashboardConfigValidationResult`:

- `valid: boolean` — `true` only when there are **no `error` issues**. Warnings and info do not make `valid` false.
- `issues: DashboardConfigValidationIssue[]` — each issue has:
  - `path`: RFC 6901 JSON Pointer (`""` for root, e.g. `/widgets/0/binding/value`, `/extensions`).
  - `code`: stable diagnostic code (for example `REQUIRED`, `INVALID_TYPE`, `INVALID_VALUE`, `UNKNOWN_PROPERTY`, `UNSUPPORTED_SCHEMA_VERSION`, `UNSAFE_KEY`, `UNSAFE_PATH`, `DUPLICATE_ID`, `DUPLICATE_KEY`, `UNKNOWN_REFERENCE`, `PATH_COLLISION`, `EXTENSION_DEPTH_EXCEEDED`, `EXTENSION_SIZE_EXCEEDED`, `EXTENSION_KEY_COLLISION`, `CREDENTIAL_FIELD_FORBIDDEN`, `MISSING_OPTION`, `INVALID_OPTION`, `UNKNOWN_PROPERTY_MOVED`, `UNKNOWN_PROPERTY_STRIPPED`).
  - `message`: human-readable detail.
  - `severity`: `'error' | 'warning' | 'info'`.

The validator enforces structural/schema rules, schema-version support, extension depth/size limits, cross-field rules, and request-only credential warnings (see sections 2, 5, and 6).

### 3.2 `migrateDashboardConfig(input: unknown, options?)`

Safe migration returns `DashboardConfigMigrationResult`:

- `config: DashboardConfig | null` — non-null only when migration succeeded with **no error issues**; never mutates input.
- `issues: DashboardConfigValidationIssue[]` — validation/migration diagnostics.
- `changedPaths: readonly string[]` — RFC 6901 JSON Pointers of explicit changes made by migration.
- `appliedPolicy: 'diagnose' | 'moveToExtensions' | 'strip'`.
- `valid: boolean` — mirrors validation of `config` when non-null; `false` when `config` is null.

Options (`DashboardConfigMigrationOptions`):

- `unknownProperties?: 'diagnose' | 'moveToExtensions' | 'strip'` (default `'diagnose'`).
- `unknownExtensionNamespace?: string` — required only for `'moveToExtensions'`; must be a non-empty, trimmed, dotted vendor namespace (e.g. `"com.example.studio"`).

### 3.3 Schema-version handling

- Missing `schemaVersion` means v1. On a successful migration that returns a config, the SDK stamps `schemaVersion: 1` and records `/schemaVersion` in `changedPaths`.
- An input that already has `schemaVersion: 1` is not re-stamped.
- Any other `schemaVersion` value (`2`, `'1'`, `1.5`, `null`, etc.) is reported as `UNSUPPORTED_SCHEMA_VERSION` at `/schemaVersion`; migration returns `config: null` and does not downgrade/modify the input.

### 3.4 Unknown-property policies and safety invariants

`migrateDashboardConfig()` **never silently modifies, discards, moves, or strips unknown properties**.

- **`diagnose` (default):** unknown root/widget-level properties produce `UNKNOWN_PROPERTY` errors with exact JSON Pointer paths. Migration returns `config: null`, `changedPaths: []`. No stamping, moving, or stripping occurs.
- **`moveToExtensions` (explicit opt-in):** requires a valid dotted `unknownExtensionNamespace`; missing/non-dotted/unsafe value produces `MISSING_OPTION` or `INVALID_OPTION` and `config: null`. Only root-level and widget-level unknown keys are movable. Each moved value is preserved verbatim under `extensions[namespace][key]` (creating `extensions` / the namespace object only as needed). Existing extension keys, including non-dotted keys, are preserved. A collision (destination already exists) or a non-object namespace target produces `EXTENSION_KEY_COLLISION` and `config: null`. The migrated config is fully re-validated, including extension depth/size limits; post-move limit violations return `config: null`. For every moved property, `changedPaths` contains **both** the removed source pointer and the created destination pointer; `/schemaVersion` is included only when an omitted version is stamped. Successful moves emit `UNKNOWN_PROPERTY_MOVED` info issues.
- **`strip` (explicit opt-in):** removes only root/widget-level unknown keys. Each removed key is recorded as `UNKNOWN_PROPERTY_STRIPPED` (info) and its source pointer is added to `changedPaths` (plus `/schemaVersion` only when stamped). The result is fully re-validated.

Additional invariants:

- Unknown properties inside known nested objects (for example `theme`, `binding`, `request`, `layout`) are not auto-movable/strippable by these policies; they are reported as errors.
- Structural/cross-field/extension-limit/unsafe-key errors return `config: null`.
- Successful migration is idempotent: passing a successful migrated config back with the same options yields an equal config, `changedPaths: []`, and no new unknown-property/moved/stripped issues (credential warnings may still be reported by validation).
- `changedPaths` is empty whenever `config` is null.

## 4. Structural rules covered by the JSON Schema

- Root requires `title` (non-empty, trimmed) and `widgets` (array); optional `description`, `theme`, `layout`, `filters`, `dataSources`, `dataMappings`, `extensions`, `schemaVersion`.
- All 13 widget types are represented as a `oneOf` discriminated by `type`; each branch combines `$defs/widgetBase` (inherited `id`, `type`, `title?`, `visible?`, `layout?`, `style?`, `extensions?`) with its type-specific properties and uses `unevaluatedProperties: false` to reject unknown keys.
- Safe dotted data paths (`$defs/dataPath`) require non-empty segments and reject `__proto__`, `prototype`, and `constructor` segments, matching the SDK's runtime path rules.
- Safe IDs/keys (`$defs/safeKey`, `$defs/sourceId`, `$defs/extensionBag.propertyNames`) reject unsafe prototype keys, empty/whitespace-only values, and (for source IDs) dots.
- `GET` requests cannot carry `request.body`; `body` filter bindings require dotted `paramName` paths.
- Breakpoint names are `small`, `medium`, `large`; placement numbers are positive integers; theme mode is `light` or `dark` with 7 optional color tokens.
- Filters are `dropdown` (static `options` + optional `placeholder`) or `date-range`. Only `GET`/`POST` are allowed for source requests.

## 5. Cross-field rules (documented; enforced by runtime/Backend validators)

JSON Schema draft 2020-12 does not express these; the SDK runtime validator (`validateDashboardConfig()`, implemented) and the Platform Backend must implement them consistently:

- Unique widget `id` values and unique `dataSources[].id` values within a config.
- `selection.filterKey` on bar/horizontal-bar/data-table/district-map widgets should refer to a declared filter; chart `selection.labelField` must match the final segment of `binding.labels` for category/value chart widgets; district-map selection resolves the district **name** from GeoJSON properties.
- `filterBindings[].filterKey` must refer to a declared filter; `filterField: 'startDate' | 'endDate'` is valid only for `date-range` filters; `target: 'body'` is valid only for `POST` sources with a plain-object `body`.
- No duplicate query `paramName` within a source; no colliding `body` binding paths; no colliding `dataMappings[].targetPath`; every mapping `sourceId` must refer to a declared source.
- Strict widget data-shape compatibility at render time (e.g. heatmap matrix sized to labels, radar dataset length = labels, treemap non-negative unique group keys) remains the renderer's per-widget error card behavior and is not a config validity rule.

Rule-to-capability mapping (v1): JSON Schema covers structural shape/type/enum/required/known-key/safe-path/GET-body constraints. The SDK runtime validator and Backend must additionally enforce extension depth/size limits, cross-field references/uniqueness/path collisions, and the safe migration invariant. Credential scanning is advisory only and never equivalent to security enforcement.

## 6. Credential validation is defense-in-depth, not a security boundary

- The SDK has **no identity, authentication, or authorization capability**. Saved `DashboardConfig` must not contain credentials or customer authentication data.
- Any credential heuristic is **advisory defense-in-depth only**. The SDK runtime validator (`validateDashboardConfig()`, implemented) inspects **request-related fields only**: `dataSources[].request.url` (userinfo), `dataSources[].request.headers` (credential-like names/values), and `dataSources[].request.body` (credential-like keys/obvious secret values). It **never inspects keys or values inside `extensions`** because extensions are opaque. It emits `CREDENTIAL_FIELD_FORBIDDEN` with severity `warning`; warnings do **not** make `valid` false.
- The heuristic cannot detect encoded/obfuscated secrets, custom header names, or secrets in arbitrary fields, and cannot stop a malicious host. The Platform Backend must perform authoritative secret scanning and policy enforcement on stored configs/templates/publish requests.
- Authoritative security lives outside the SDK: Platform Backend enforces authentication, RBAC/ABAC, tenant isolation, secret scanning, and audit logging on every config/template/publish request; customer applications own their authentication and business APIs and attach credentials **at runtime** via an `HttpInterceptor` or backend proxy.
- `DashboardDataService.load()` continues to accept host-composed runtime headers for API calls. If a secret is ever committed, the response is credential rotation, not reliance on a validator.

## 7. Backend consumption without Angular

1. Read `dashboard-config.schema.json` directly with any draft-2020-12 validator (e.g. Python `jsonschema` Draft202012Validator or Node Ajv2020); all `$defs` are inline and all `$ref` values are local `#/$defs/...`.
2. Use `dashboard-config.fixtures.json` for parity tests against the same validator. The fixture file contains `valid`, `invalid` (with `expectedCodes` for Ajv keywords and `expectedRuntimeCodes` for SDK runtime error codes), `runtimeOnly` (schema accepts, runtime rejects; e.g. extension depth/size and cross-field rules the schema cannot express), and `warningOnly` (schema accepts, runtime `valid === true` with `CREDENTIAL_FIELD_FORBIDDEN` warnings).
3. Implement the cross-field rules, extension limits, safe-migration invariant, and authoritative auth/secret checks from this document in the Backend's own language. Do not expect JSON Schema alone to enforce runtime-only rules.
4. Distribute the three files as standalone static artifacts (`dist/dashboard-sdk/schema/` or a neutral `contracts/dashboard-config/v1/` path); no npm install of `dashboard-sdk` or Angular peers is required.

## Visual overrides (v1, Stage 3B-2)

All fields are optional. Legacy migration stamps a missing schemaVersion and
preserves these fields without materializing defaults. Unknown keys inside
`style` are invalid. Reset removes overrides. Sizes are whole CSS pixels.

| Object | Fields | Inclusive limits or values |
| --- | --- | --- |
| layout | rowHeight | 1 to 1200, minimum grid track height, grows to fit content |
| layout | padding, rowSpacing | 0 to 256, outer inset and vertical grid gap respectively |
| widgets[].style | padding, borderRadius | 0 to 128 |
| widgets[].style | borderWidth | 0 to 24 |
| widgets[].style | fontSize, titleFontSize | 8 to 96 |
| widgets[].style | shadow | none, small, medium, large |
| widgets[].style | backgroundColor, textColor, accentColor (top stripe), borderColor | 3, 4, 6 or 8 hex digits prefixed with #, or a lowercase name below |

Allowed names are transparent, black, white, red, green, blue, gray, orange,
purple, navy and teal. No functions, URLs, CSS declarations or variable references
are accepted in widget style fields. The picker edits RGB. Use text for alpha.
Row spacing takes precedence over the row component of layout.gap.
Text overrides apply to HTML content including titles, with independent sizes.
Chart canvas labels and map internals retain library-specific rendering.
The renderer identifies each visible widget wrapper with `data-widget-id`.

```json
{
  "schemaVersion": 1,
  "title": "Sales",
  "layout": { "rowHeight": 80, "padding": 12, "rowSpacing": 8 },
  "widgets": [{
    "id": "total", "type": "statistic-card", "title": "Total",
    "binding": { "value": "sales.total" },
    "style": { "backgroundColor": "#102030", "textColor": "white", "shadow": "small" }
  }]
}
```

## Studio live filters (v1)

Create a filter in **Filters**, choose its source and connect each live widget to a field.
For the synthetic sales demo, use a dropdown named District with key `district`.
Select `public.district_sales.district`, then choose the district column on both
the grouped chart and the total card. Choose the district response field on
the REST table. Enable bar selection on the grouped chart and save.
Clear removes selections. Reset applies defaults. Saving the definition and
its mappings creates one undo step. Preview selections are transient.

- Dropdowns store manual `options` or an `optionSource` with kind, platform ID and field.
  Database sources also use `schema_name` and `table`. REST sources can specify a response `path`.
  Studio loads at most 200 sorted, distinct nonblank values. Saved questions and GET
  responses supply only their bounded result. Export omits fetched options and credentials.
- Dropdown, text and number controls use string `defaultValue`. Date ranges use
  `defaultStart` and `defaultEnd`. A missing required mapped value blocks its widget.
- Each widget can store up to 20 `filterMappings`. A mapping names a `filterKey`,
  `target` (field or query), `field` and `op`. Use `filterField` for each date bound
  (`startDate` with gte and `endDate` with lte by default).
- The Studio host resolves question IDs against the same backend session. It sends
  active field constraints with each run. The backend combines them with saved
  conditions using AND before aggregation, leaving the saved definition unchanged.
  REST field conditions apply to the bounded response. Query parameters use equality
  and require explicit backend approval. Only district on the demo GET endpoint
  is enabled. POST always requires separate confirmation and cannot supply options.
- The embedded renderer emits filter changes. Hosts outside Studio must supply
  resolved options and refreshed data. Dashboard filters are not access controls.

### Multiple measures

For line and area widgets, optional `seriesColors` cycles across measures supplied through the renderer's `measures` input by widget ID. A single `lineColor` applies to all measures when the palette is absent. Bars and slices cycle their existing color arrays. Runtime measures, badge text and drill records stay outside the configuration. Studio binds all numeric measures with a `multiN` values path, where N is the primary numeric column. The ordinary values vector remains available as the single-series fallback.

### Result ranking

Optional widget `limit` accepts integer values 1 through 200 or the explicit All preset (1000, the platform ceiling).
Optional `sortDirection` accepts asc or desc. Omitted fields preserve the saved question's settings.
The override ranks by the saved measure, or the last measure when the saved order is by dimension. For plain rows it uses the saved sort column or last projected column.
Ranking precedes limiting. REST results are always bounded by the upstream sample.

## Collections and SQL previews (v1)

The optional dashboard collection name is at most 120 characters. Missing or blank
names appear under General. The optional binding field `sqlQuery` holds up to
4,000 characters of SQL editor text. It travels with exported dashboards and must
never contain secrets. The renderer reads data paths, not SQL. Studio saves a
validated question when applying a preview. Editing imported SQL text alone does
not change or execute the saved question.

The platform compiles a single-table SELECT into the existing read-only query
model. Supported forms include named fields, COUNT/SUM/AVG/MIN/MAX, simple AND
comparisons, GROUP BY, one ORDER BY, LIMIT and a single
`WITH name AS (SELECT * FROM table WHERE ...)` source. Use unquoted identifiers,
dimensions before measures, and no semicolons or comments. Queries are limited to
200 rows. Example: `SELECT district, SUM(sales) FROM district_sales GROUP BY district`.
