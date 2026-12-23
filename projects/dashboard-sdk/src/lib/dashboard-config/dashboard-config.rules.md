# DashboardConfig v1 shared contract rules

This document accompanies `dashboard-config.schema.json` (JSON Schema draft 2020-12) and `dashboard-config.fixtures.json`. It is a language-neutral specification for Dashboard Studio, the Platform Backend, and future runtime validation in the SDK. The Platform Backend can consume all three files directly with any draft-2020-12 JSON Schema validator without installing `dashboard-sdk` or any `@angular/*` package.

## 1. Versioning

- `schemaVersion` is optional. **Omission means version 1**; `1` is the only supported explicit value in this schema.
- All existing unversioned `DashboardConfig` values remain valid v1 configs.
- v1 allows additive optional fields only. Any breaking or removal change requires a new explicit version (`2`, …), a migration registry, and version negotiation between Studio, SDK, and Platform Backend.
- Studio/Backend envelope metadata (`id`, `name`, `templateId`, `owner`, timestamps, permissions, publish state) lives **outside** `DashboardConfig`. If the envelope also carries a contract version, it must match the embedded `schemaVersion`; avoid competing version numbers.
- The npm package version (`0.0.1` at this stage) is independent of `schemaVersion`.

## 2. Unknown properties and the `extensions` contract

- Known objects use `additionalProperties: false` (or `unevaluatedProperties: false` where `allOf` combines the widget base with a type-specific schema). Misspelled keys such as `schemaVersoin` or `barColour` are errors, not silently ignored.
- Intentional extension data belongs in the optional `extensions` bag on `DashboardConfig` and on every widget via `DashboardWidgetConfigBase`: `Record<string, DashboardJsonValue>`.
  - Keys should be vendor-namespaced (e.g. `"com.example.studio"`) to avoid collisions between Studio, Backend, and customer applications.
  - Extension values are **opaque JSON**: stored verbatim, never executed, never read by the SDK renderer or data services, and never merged into `request.url`, `request.headers`, `request.body`, or `filterBindings`.
  - `propertyNames` in the schema blocks unsafe keys (`__proto__`, `prototype`, `constructor`) and empty/whitespace-only keys.
- **v1 extension limits** (documented constants `DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH = 8` and `DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES = 65536`):
  - **Maximum nesting depth: 8** per extension bag. Depth 0 is the bag itself; every nested object or array adds one level.
  - **Maximum serialized size: 64 KB (65,536 UTF-8 bytes)** of `JSON.stringify(bag)` per extension bag. Root and widget extension bags are counted independently.
  - JSON Schema draft 2020-12 cannot natively bound recursive depth or UTF-8 byte size. Both the SDK runtime validator (future stage) and the Platform Backend validator **must enforce identical limits** using the shared fixture vectors in `dashboard-config.fixtures.json`.

## 3. Safe migration invariant (binding for future implementation)

`migrateDashboardConfig()` must **never silently modify, discard, move, or strip unknown properties**. It must return clear diagnostics (such as `UNKNOWN_PROPERTY` with the property path/key). Moving unknown properties into `extensions` or stripping them is allowed **only with an explicit opt-in option** (e.g. `unknownProperties: 'diagnose' | 'moveToExtensions' | 'strip'`, default `'diagnose'`). Stage 1 implements no migration function; this invariant is recorded here so Stage 2 and Backend migrations preserve user data.

## 4. Structural rules covered by the JSON Schema

- Root requires `title` (non-empty, trimmed) and `widgets` (array); optional `description`, `theme`, `layout`, `filters`, `dataSources`, `dataMappings`, `extensions`, `schemaVersion`.
- All 13 widget types are represented as a `oneOf` discriminated by `type`; each branch combines `$defs/widgetBase` (inherited `id`, `type`, `title?`, `visible?`, `layout?`, `extensions?`) with its type-specific properties and uses `unevaluatedProperties: false` to reject unknown keys.
- Safe dotted data paths (`$defs/dataPath`) require non-empty segments and reject `__proto__`, `prototype`, and `constructor` segments, matching the SDK's runtime path rules.
- Safe IDs/keys (`$defs/safeKey`, `$defs/sourceId`, `$defs/extensionBag.propertyNames`) reject unsafe prototype keys, empty/whitespace-only values, and (for source IDs) dots.
- `GET` requests cannot carry `request.body`; `body` filter bindings require dotted `paramName` paths.
- Breakpoint names are `small`, `medium`, `large`; placement numbers are positive integers; theme mode is `light` or `dark` with 7 optional color tokens.
- Filters are `dropdown` (static `options` + optional `placeholder`) or `date-range`. Only `GET`/`POST` are allowed for source requests.

## 5. Cross-field rules (documented; enforced by runtime/Backend validators)

JSON Schema draft 2020-12 does not express these; Stage 2 SDK `validateDashboardConfig()` and the Platform Backend must implement them consistently:

- Unique widget `id` values and unique `dataSources[].id` values within a config.
- `selection.filterKey` on bar/horizontal-bar/data-table/district-map widgets should refer to a declared filter; chart `selection.labelField` must match the final segment of `binding.labels`; district-map selection resolves the district **name** from GeoJSON properties.
- `filterBindings[].filterKey` must refer to a declared filter; `filterField: 'startDate' | 'endDate'` is valid only for `date-range` filters; `target: 'body'` is valid only for `POST` sources with a plain-object `body`.
- No duplicate query `paramName` within a source; no colliding `body` binding paths; no colliding `dataMappings[].targetPath`; every mapping `sourceId` must refer to a declared source.
- Strict widget data-shape compatibility at render time (e.g. heatmap matrix sized to labels, radar dataset length = labels, treemap non-negative unique group keys) remains the renderer's per-widget error card behavior and is not a config validity rule.

## 6. Credential validation is defense-in-depth, not a security boundary

- The SDK has **no identity, authentication, or authorization capability**. Saved `DashboardConfig` must not contain credentials or customer authentication data.
- Any credential heuristic (e.g. flagging `authorization`, `proxy-authorization`, `cookie`, `set-cookie`, `x-api-key`, `api-key`, `apikey`, `client-secret`, or `token`-style header names, URL userinfo, or obvious secrets in `body`/`extensions`) is **advisory defense-in-depth only**. It cannot detect encoded/obfuscated secrets, custom header names, or secrets in arbitrary fields, and cannot stop a malicious host.
- Authoritative security lives outside the SDK: Platform Backend enforces authentication, RBAC/ABAC, tenant isolation, secret scanning, and audit logging on every config/template/publish request; customer applications own their authentication and business APIs and attach credentials **at runtime** via an `HttpInterceptor` or backend proxy.
- `DashboardDataService.load()` continues to accept host-composed runtime headers for API calls. If a secret is ever committed, the response is credential rotation, not reliance on a validator.

## 7. Backend consumption without Angular

1. Read `dashboard-config.schema.json` directly with any draft-2020-12 validator (e.g. Python `jsonschema` Draft202012Validator or Node Ajv2020); all `$defs` are inline and all `$ref` values are local `#/$defs/...`.
2. Use `dashboard-config.fixtures.json` (`valid` / `invalid` arrays) for parity tests against the same validator.
3. Implement the cross-field rules, extension limits, safe-migration invariant, and authoritative auth checks from this document in the Backend's own language.
4. Distribute the three files as standalone static artifacts (`dist/dashboard-sdk/schema/` or a neutral `contracts/dashboard-config/v1/` path); no npm install of `dashboard-sdk` or Angular peers is required.
