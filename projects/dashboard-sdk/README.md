# Universal Dashboard SDK

The Universal Dashboard SDK is an Angular library for rendering configurable dashboards from a `DashboardConfig` and `DashboardData`. It includes statistic cards, charts, tables, filters, and district maps. Host applications provide the configuration, data, API access, authentication context, and any GeoJSON.

The SDK does not log users in or enforce authorization. The backend must enforce access control for every API request; hiding a widget or applying a client-side filter is not authorization.

## Compatibility and peer dependencies

The package currently declares these peer dependencies:

| Package | Supported range |
| --- | --- |
| `@angular/common` | `^22.3.0` |
| `@angular/core` | `^22.3.0` |
| `rxjs` | `^7.8.0` |
| `@types/geojson` | `^7946.0.16` |
| `chart.js` | `^4.5.1` |
| `chartjs-chart-matrix` | `^3.1.0` |
| `chartjs-chart-treemap` | `^5.0.2` |
| `leaflet` | `^1.9.4` |

Chart.js, its visualization plugins, and Leaflet are peers because the SDK uses them at runtime. `@types/leaflet` is used to build the SDK and is a development dependency, not a consumer peer.

## Build and install

From the SDK workspace root, build the library:

```bash
ng build dashboard-sdk
```

The package is generated under `dist/dashboard-sdk`. Install that generated package into an Angular application (adjust the relative path as needed):

```bash
npm install ../universal-dashboard-sdk/dist/dashboard-sdk
```

The consuming application must use compatible Angular and RxJS versions and have the SDK's runtime peers installed. For a new host app, install the chart and map peers as well:

```bash
npm install chart.js chartjs-chart-matrix chartjs-chart-treemap leaflet @types/geojson
```

Install the generated `dist/dashboard-sdk` package rather than importing library source files.

## Configure and render a dashboard

Import the standalone renderer and public configuration/data types from `dashboard-sdk`. `DashboardData` is an object whose fields are addressed by dot-separated binding paths in `DashboardConfig`.

```ts
import { Component, signal } from '@angular/core';
import {
  DashboardRenderer,
  type DashboardConfig,
  type DashboardData,
  type DashboardFilterValues,
} from 'dashboard-sdk';

@Component({
  selector: 'app-example-dashboard',
  standalone: true,
  imports: [DashboardRenderer],
  template: `
    <uds-dashboard-renderer
      [config]="config"
      [data]="data"
      [filterValues]="filterValues()"
      (filterValuesChange)="onFilterValuesChange($event)"
    />
  `,
})
export class ExampleDashboard {
  readonly config: DashboardConfig = {
    title: 'Licensing Operations',
    description: 'Licenses by district',
    filters: [
      {
        key: 'district',
        label: 'District',
        type: 'dropdown',
        options: [
          { label: 'Bhopal', value: 'Bhopal' },
          { label: 'Indore', value: 'Indore' },
        ],
        placeholder: 'Choose a district',
      },
    ],
    layout: {
      columns: 1,
      gap: '1rem',
      breakpoints: {
        medium: { minWidth: 768, columns: 2 },
      },
    },
    widgets: [
      {
        id: 'total-licenses',
        type: 'statistic-card',
        title: 'Total licenses',
        binding: { value: 'summary.totalLicenses' },
      },
      {
        id: 'licenses-by-district',
        type: 'bar-chart',
        title: 'Licenses by district',
        binding: {
          labels: 'districts.name',
          values: 'districts.totalLicenses',
        },
        selection: {
          filterKey: 'district',
          labelField: 'name',
          valueField: 'name',
        },
      },
    ],
  };

  readonly data: DashboardData = {
    summary: { totalLicenses: 2180 },
    districts: [
      { name: 'Bhopal', totalLicenses: 1200 },
      { name: 'Indore', totalLicenses: 980 },
    ],
  };

  readonly filterValues = signal<DashboardFilterValues>({ district: null });

  onFilterValuesChange(values: DashboardFilterValues): void {
    this.filterValues.set(values);
  }
}
```

`DashboardRenderer` requires both `config` and `data`. Widget bindings must resolve to values of the expected shape: for example, statistic values must be finite numbers, chart bindings must provide labels and numeric values, and table bindings must provide rows and columns. The renderer reports binding or validation errors in the affected widget.

## Load data from an API

`DashboardDataService` is provided in the root injector. The host must configure Angular `HttpClient`, for example in a standalone application's app configuration:

```ts
import { provideHttpClient } from '@angular/common/http';

export const appConfig = {
  providers: [provideHttpClient()],
};
```

The service's `load` method accepts a `DashboardApiRequestConfig` and returns an `Observable<DashboardData>`. Supported methods are `GET` and `POST`; `body` is only used for `POST`. `responsePath` is an optional dot-separated path to the object returned as `DashboardData`.

```ts
import { Component, inject } from '@angular/core';
import {
  DashboardDataService,
  type DashboardApiRequestConfig,
  type DashboardData,
} from 'dashboard-sdk';

const request: DashboardApiRequestConfig = {
  url: '/api/licensing/dashboard',
  method: 'GET',
  responsePath: 'result.dashboard',
};

@Component({
  selector: 'app-api-dashboard',
  standalone: true,
  template: '',
})
export class ApiDashboard {
  private readonly dashboardDataService = inject(DashboardDataService);

  load(): void {
    this.dashboardDataService.load(request).subscribe({
      next: (data: DashboardData) => {
        // Validate application-specific fields, then update host-owned state.
      },
      error: (error: unknown) => {
        // Display a loading/error state and offer retry in the host UI.
      },
    });
  }
}
```

A POST request can include a JSON-compatible body:

```ts
const postRequest: DashboardApiRequestConfig = {
  url: '/api/licensing/dashboard/query',
  method: 'POST',
  body: { district: 'Bhopal', includeArchived: false },
};
```

The service checks the request configuration, extracts the optional response path, and requires the resolved value to be a JSON object. HTTP errors and response-validation errors are sent through the observable's error channel. The host should validate required application-specific fields before rendering; the service cannot know the shape of every backend's data.

### Authentication headers

Authentication remains host-owned. Obtain the current credential from the host application's authentication provider and pass it in request headers when making the request:

```ts
function dashboardRequest(accessToken: string): DashboardApiRequestConfig {
  return {
    url: '/api/licensing/dashboard',
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  };
}
```

Do not hard-code credentials, commit them, log them, or persist them in dashboard configuration. The SDK does not store or refresh credentials. Use the host's established token lifecycle and HTTPS endpoints. The backend must verify identity and permissions on every request.

## Load data from multiple named sources

For dashboards that combine more than one API, add optional `dataSources` (an array of `{ id, request }`) and optional `dataMappings` to `DashboardConfig`, then call `DashboardDataOrchestratorService.load()`. The orchestrator reuses `DashboardDataService.load()` for each source, runs requests concurrently, fails fast if any source fails, and wraps errors in `DashboardDataSourceError` with the failing `sourceId`.

```ts
import { Component, inject } from '@angular/core';
import {
  DashboardDataOrchestratorService,
  DashboardDataSourceError,
  type DashboardConfig,
  type DashboardData,
} from 'dashboard-sdk';

const config: DashboardConfig = {
  title: 'Licensing Overview',
  dataSources: [
    {
      id: 'summary',
      request: { url: '/api/licensing/summary', method: 'GET', responsePath: 'data' },
    },
    {
      id: 'districts',
      request: { url: '/api/licensing/districts', method: 'GET' },
    },
  ],
  dataMappings: [
    { targetPath: 'summary.totalLicenses', sourceId: 'summary', sourcePath: 'total' },
    { targetPath: 'districts.labels', sourceId: 'districts', sourcePath: 'items.name' },
    { targetPath: 'districts.values', sourceId: 'districts', sourcePath: 'items.totalLicenses' },
  ],
  widgets: [
    {
      id: 'total-licenses',
      type: 'statistic-card',
      title: 'Total licenses',
      binding: { value: 'summary.totalLicenses' },
    },
  ],
};

@Component({
  selector: 'app-multi-source-dashboard',
  standalone: true,
  template: '',
})
export class MultiSourceDashboard {
  private readonly orchestrator = inject(DashboardDataOrchestratorService);

  load(): void {
    this.orchestrator.load(config).subscribe({
      next: (data: DashboardData) => {
        // Pass normalized DashboardData into <uds-dashboard-renderer>.
      },
      error: (error: unknown) => {
        if (error instanceof DashboardDataSourceError) {
          // error.sourceId identifies which source failed; error.cause holds the original error.
        }
      },
    });
  }
}
```

Key rules for `dataSources` and `dataMappings`:

- Source `id` values must be unique, non-empty, dot-free, and cannot be `__proto__`, `prototype`, or `constructor`.
- If `dataMappings` is omitted, each source's extracted object is placed under `data[source.id]`.
- If `dataMappings` is provided, only mapped `targetPath` fields are written to the returned `DashboardData`. Duplicate or colliding target paths are rejected before any request is sent.
- `sourcePath` uses safe dotted paths (no executable expressions), supporting object keys, numeric array indices, and simple array field projection (such as `items.name`). Omit `sourcePath` to copy the whole extracted source object.
- Never store tokens, API keys, or secrets in saved `DashboardConfig.dataSources[].request.headers`. Attach credentials at runtime from your host app (for example via an Angular `HttpInterceptor`).
- `DashboardRenderer` remains presentational and does not call `DashboardDataOrchestratorService` automatically.

### Pass dashboard filters to API sources

Each entry in `dataSources` can declare optional `filterBindings` to map runtime `filterValues` into `GET` query parameters (`target: 'query'`) or `POST` JSON body paths (`target: 'body'`). Date-range filters use `filterField: 'startDate' | 'endDate'`.

```ts
import { Subject, switchMap } from 'rxjs';
import {
  DashboardDataOrchestratorService,
  type DashboardConfig,
  type DashboardFilterValues,
} from 'dashboard-sdk';

const filteredConfig: DashboardConfig = {
  title: 'Filtered Licensing Overview',
  filters: [
    {
      key: 'district',
      label: 'District',
      type: 'dropdown',
      options: [{ label: 'Bhopal', value: 'Bhopal' }],
    },
    { key: 'applicationDate', label: 'Application date', type: 'date-range' },
  ],
  dataSources: [
    {
      id: 'summary',
      request: { url: '/api/licensing/summary', method: 'GET' },
      filterBindings: [
        { filterKey: 'district', target: 'query', paramName: 'district' },
        {
          filterKey: 'applicationDate',
          filterField: 'startDate',
          target: 'query',
          paramName: 'from',
        },
        {
          filterKey: 'applicationDate',
          filterField: 'endDate',
          target: 'query',
          paramName: 'to',
        },
      ],
    },
    {
      id: 'districts',
      request: { url: '/api/licensing/districts/query', method: 'POST', body: { activeOnly: true } },
      filterBindings: [
        { filterKey: 'district', target: 'body', paramName: 'filters.district' },
      ],
    },
  ],
  widgets: [],
};

// In your host component, use RxJS switchMap so newer filter selections cancel older requests:
const filterChanges$ = new Subject<DashboardFilterValues>();
// filterChanges$.pipe(switchMap((values) => orchestrator.load(filteredConfig, values))).subscribe(...)
```

Filter-to-API rules:

- `filterValues` is optional on `orchestrator.load(config, filterValues?)`, so existing calls keep working unchanged.
- `null`, `undefined`, and empty/whitespace-only string values are omitted instead of sending `?district=null`.
- The original `DashboardConfig` and `request.body` are never mutated; repeated loads start from the original URL and a cloned JSON body so stale query parameters cannot linger.
- `target: 'body'` is allowed only on `POST` requests whose `body` (if provided) is a plain JSON object; unsafe keys (`__proto__`, `prototype`, `constructor`) and colliding targets are rejected before any request is sent.
- To prevent stale responses from overwriting newer filter results, trigger `load()` inside RxJS `switchMap` (or unsubscribe from the previous subscription before starting a new call).
- Client-side filters are not authorization. Your backend must still enforce access control for every filtered API request, and credentials must remain outside saved dashboard configuration.

## Filters and filter state

`DashboardConfig.filters` accepts dropdown and date-range filters. `DashboardRenderer` accepts `filterValues` and emits `filterValuesChange`. The host can own that state in a signal, as in the example, or use another state-management approach.

Filter and widget selections emit values; they do not automatically filter the supplied data or make API requests. The host should respond to `filterValuesChange` by updating data locally or requesting updated data, then pass the resulting data and filter values back to the renderer. Filter UI is not a security boundary.

Dropdown options use `{ label, value }`. Date-range values use `{ startDate, endDate }`, with each date a string or `null`. The host may also persist filter values in its URL or application state.

## Themes

Omitting `theme` uses the light theme. Set `mode` to `light` or `dark`; optional color tokens customize the renderer and themed widgets:

```ts
const theme: DashboardConfig['theme'] = {
  mode: 'dark',
  colors: {
    background: '#0f172a',
    surface: '#1e293b',
    text: '#f8fafc',
    mutedText: '#cbd5e1',
    border: '#334155',
    primary: '#60a5fa',
    error: '#fca5a5',
  },
};
```

## Available widgets

Configure widgets in `DashboardConfig.widgets`; each needs a unique `id` and `type`.

| Widget type | Data binding |
| --- | --- |
| `statistic-card` | `binding.value` |
| `bar-chart`, `horizontal-bar-chart`, `area-chart`, `line-chart`, `pie-chart`, `doughnut-chart` | `binding.labels`, `binding.values` |
| `scatter-plot` | `binding.datasets` |
| `radar-chart` | `binding.labels`, `binding.datasets` |
| `heatmap` | `binding.rows`, `binding.columns`, `binding.values` |
| `treemap` | `binding.data`, with `groups` and `valueKey` |
| `data-table` | `binding.rows`, with `columns` |
| `district-map` | `binding.geoJson`, `binding.values` |

Chart widgets support chart-specific color options. Table columns use `{ key, label, sortable? }`. Bar charts and tables can map selections to filter keys; district maps can do so as well. A district map's GeoJSON is supplied by the host in `DashboardData`—the SDK does not fetch or infer boundary data. Configure `districtIdProperty` and `districtNameProperty` to match the GeoJSON feature properties.

## Responsive layout

`DashboardConfig.layout` supports `columns`, `gap`, and optional named breakpoints (`small`, `medium`, `large`), each with a `minWidth` in pixels and a column count:

```ts
layout: {
  columns: 1,
  gap: '1rem',
  breakpoints: {
    small: { minWidth: 480, columns: 1 },
    medium: { minWidth: 768, columns: 2 },
    large: { minWidth: 1200, columns: 3 },
  },
}
```

Individual widgets may also specify `layout` placement (`column`, `row`, `columnSpan`, `rowSpan`) and per-breakpoint placement overrides using `layout.responsive`.

## Errors and troubleshooting

- **`NullInjectorError` for `HttpClient`:** configure `provideHttpClient()` in the host application.
- **Peer dependency or module resolution errors:** install compatible Angular, RxJS, Chart.js, chart-plugin, Leaflet, and GeoJSON type peers.
- **API response path not found:** verify the response JSON and the configured dotted `responsePath`.
- **Invalid API response:** the service requires the selected response value to be an object. Validate the application's required fields in the host before rendering.
- **Widget binding errors or empty charts:** check each binding path and ensure the data types match the widget; chart labels and values must align.
- **District map is empty:** supply compatible GeoJSON from the host and map values using the configured district ID property.
- **Loading and request errors:** the host owns loading, error, and retry UI around `DashboardDataService.load()`.

## Versioned DashboardConfig contract (v1)

`DashboardConfig` has an optional `schemaVersion?: 1` (`DASHBOARD_CONFIG_SCHEMA_VERSION = 1`). **Omission means version 1**, so all existing unversioned configs remain valid without changes. v1 allows additive optional fields only; breaking changes require an explicit future version and a migration path.

### Strict properties and namespaced `extensions`

Known properties are strict: unknown keys (for example `schemaVersoin` or `barColour`) are rejected rather than silently ignored. Intentional custom metadata belongs in the optional `extensions?: Record<string, DashboardJsonValue>` bag on `DashboardConfig` and on every widget:

```ts
const config: DashboardConfig = {
  schemaVersion: 1,
  title: 'My dashboard',
  widgets: [
    {
      id: 'total',
      type: 'statistic-card',
      title: 'Total',
      binding: { value: 'summary.total' },
      extensions: { 'com.example.studio': { pinned: true } },
    },
  ],
  extensions: { 'com.example.studio': { canvasZoom: 1 } },
};
```

- Vendor-namespaced keys (for example `"com.example.studio"`) are **recommended** for collision avoidance, but **existing extension keys do not need to contain a dot**. The Stage 1 contract requires extension keys to be non-empty, trimmed, and safe (not `__proto__`, `prototype`, or `constructor`).
- Extensions are **opaque JSON**: ignored by the renderer and data services, never executed, and never merged into `request.url`, `request.headers`, `request.body`, or `filterBindings`.
- **v1 limits:** maximum nesting depth **8** (`DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH`) and maximum serialized size **64 KB / 65,536 UTF-8 bytes** (`DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES`) per extension bag (root and each widget bag counted independently). These limits are enforced by the Stage 2 SDK runtime validator and must be enforced identically by the Platform Backend; JSON Schema draft 2020-12 cannot express recursive depth or UTF-8 byte size.
- Legacy unknown properties are never silently modified, discarded, moved, or stripped. Migration returns clear diagnostics and requires explicit opt-in to move or strip them.

### Runtime validation and safe migration (Stage 2, implemented; opt-in)

The SDK exports framework-independent, zero-runtime-dependency validation/migration APIs from `dashboard-sdk` (`dashboard-config.validation.ts`). They accept `unknown` input, never mutate input, and use prototype-safe cloning/inspection. They are **opt-in** APIs: `DashboardRenderer` and the data services do not call them automatically.

```ts
import {
  migrateDashboardConfig,
  validateDashboardConfig,
  type DashboardConfigMigrationOptions,
} from 'dashboard-sdk';

const result = validateDashboardConfig(configInput);
// result.valid is true only when there are no error-severity issues.
// result.issues contain RFC 6901 JSON Pointer paths, codes, messages, and severities.

const migrated = migrateDashboardConfig(configInput, {
  unknownProperties: 'diagnose', // default
  // unknownExtensionNamespace: 'com.example.studio', // required for moveToExtensions
});
```

#### Validation result

`validateDashboardConfig(input)` returns `DashboardConfigValidationResult`:

- `valid: boolean` — `true` only when there are **no `error` issues**. `warning` and `info` issues do not make `valid` false.
- `issues: DashboardConfigValidationIssue[]` — each issue has `path` (RFC 6901 JSON Pointer, `""` for root), `code`, `message`, and `severity` (`'error' | 'warning' | 'info'`).

The validator checks structural/schema rules, schema-version support, extension safety/limits, and cross-field rules. It is read-only and does not normalize or repair configs.

#### Migration result and policies

`migrateDashboardConfig(input, options?)` returns `DashboardConfigMigrationResult`:

- `config: DashboardConfig | null` — non-null only when migration succeeded with no error issues.
- `issues` — validation/migration diagnostics.
- `changedPaths` — RFC 6901 JSON Pointers for explicit changes made by migration.
- `appliedPolicy` — `'diagnose' | 'moveToExtensions' | 'strip'`.
- `valid` — mirrors validation of `config` when non-null; `false` when `config` is null.

Policies:

- **`diagnose` (default):** reports unknown root/widget-level properties as `UNKNOWN_PROPERTY` errors with exact pointers. Returns `config: null` and `changedPaths: []`; no stamping, moving, or stripping.
- **`moveToExtensions` (explicit opt-in):** requires `unknownExtensionNamespace` to be a non-empty, trimmed, dotted vendor namespace (for example `"com.example.studio"`). Missing/non-dotted/unsafe namespaces return `MISSING_OPTION` / `INVALID_OPTION` and `config: null`. Only root-level and widget-level unknown keys are moved into `extensions[namespace][key]`; values are preserved verbatim; existing extension keys (including non-dotted keys) are preserved. Destination collisions or non-object namespace targets return `EXTENSION_KEY_COLLISION` and `config: null`. The migrated config is fully re-validated (including extension depth/size limits); limit violations return `config: null`. Successful moves emit `UNKNOWN_PROPERTY_MOVED` info issues and record **both** the removed source pointer and created destination pointer in `changedPaths`.
- **`strip` (explicit opt-in):** removes only root/widget-level unknown keys, emits `UNKNOWN_PROPERTY_STRIPPED` info issues, records removed source pointers in `changedPaths`, and fully re-validates the result.

#### Schema version, changedPaths, and idempotence

- Missing `schemaVersion` means v1. On a successful migration that returns a config, the SDK stamps `schemaVersion: 1` and adds `/schemaVersion` to `changedPaths`.
- An existing `schemaVersion: 1` is not re-stamped.
- Any other `schemaVersion` value is reported as `UNSUPPORTED_SCHEMA_VERSION` at `/schemaVersion`; migration returns `config: null` and does not downgrade/modify the input.
- `changedPaths` is empty whenever `config` is null.
- Successful migration is idempotent: migrating a successful result again with the same options returns an equal config, `changedPaths: []`, and no new unknown-property/moved/stripped issues. Credential warnings may still be reported by validation.
- Unknown properties inside known nested objects (for example `theme`, `binding`, `request`, `layout`) are reported as errors and are not auto-moved/stripped by these policies.

#### Cross-field validation

Runtime validation also enforces rules that JSON Schema cannot express: unique widget IDs/source IDs/filter keys, declared `selection.filterKey` / `filterBindings[].filterKey` references, `filterField` only for `date-range` filters, `target: "body"` only for POST requests with an object body, chart `selection.labelField` matching the final segment of `binding.labels`, no duplicate query `paramName`s, no colliding body binding paths, no colliding data-mapping `targetPath`s, and declared mapping `sourceId`s.

#### Credential warnings and security boundary

Saved `DashboardConfig` must not contain credentials or customer authentication data. The SDK has **no authentication or authorization capability**.

Credential checks are **advisory defense-in-depth only**. The runtime validator emits `CREDENTIAL_FIELD_FORBIDDEN` warnings (severity `warning`, `valid` remains `true`) only for request-related fields: `dataSources[].request.url` userinfo, request header names/values that look credential-like, and request body keys/values that look credential-like. It **never inspects keys or values inside `extensions`** because extensions are opaque. This heuristic cannot detect encoded/obfuscated secrets, custom header names, or secrets in arbitrary fields.

Authoritative security lives outside the SDK: the Platform Backend must enforce authN/authZ, tenant isolation, secret scanning, and audit logging; customer apps attach credentials at runtime via an `HttpInterceptor` or backend proxy. `DashboardDataService.load()` continues to accept host-composed runtime headers. If a secret is ever committed, rotate it.

### Standalone contract artifacts for Studio and Platform Backend

The SDK library build copies three standalone files into `dist/dashboard-sdk/schema/`:

- `dashboard-config.schema.json` — self-contained JSON Schema draft 2020-12 (URN `$id: urn:universal-dashboard-sdk:dashboard-config:v1`, all `$defs` inline, local `$ref`s only).
- `dashboard-config.fixtures.json` — language-neutral vectors (`valid`, `invalid`, `runtimeOnly`, `warningOnly`) for schema/runtime parity tests.
- `dashboard-config.rules.md` — cross-field rules, extension limits, runtime/migration behavior, and safe-migration requirements.

The future Platform Backend can consume these files directly with any draft-2020-12 validator (e.g. Python `jsonschema`) **without installing `dashboard-sdk` or any `@angular/*` peer**. Studio imports the TypeScript types and can use the opt-in validation/migration APIs from `dashboard-sdk`. Ajv is used only by SDK development/parity tests; it is not a runtime dependency of the validator.
