import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DashboardDataOrchestratorService,
  DashboardDataSourceError,
  type DashboardDataSourceDefinition,
} from './dashboard-data-orchestrator.service';

describe('DashboardDataOrchestratorService', () => {
  let service: DashboardDataOrchestratorService;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(DashboardDataOrchestratorService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('returns an empty object without requests when no dataSources are configured', async () => {
    await expect(firstValueFrom(service.load({}))).resolves.toEqual({});
    await expect(firstValueFrom(service.load({ dataSources: [] }))).resolves.toEqual({});
    httpTestingController.expectNone(() => true);
  });

  it('loads multiple named sources concurrently and mounts them under their ids by default', async () => {
    const resultPromise = firstValueFrom(
      service.load({
        dataSources: [
          {
            id: 'summary',
            request: { url: '/api/summary', method: 'GET', responsePath: 'data' },
          },
          {
            id: 'districts',
            request: {
              url: '/api/districts/query',
              method: 'POST',
              body: { activeOnly: true },
            },
          },
        ],
      }),
    );

    const summaryRequest = httpTestingController.expectOne('/api/summary');
    const districtsRequest = httpTestingController.expectOne('/api/districts/query');

    expect(summaryRequest.request.method).toBe('GET');
    expect(districtsRequest.request.method).toBe('POST');
    expect(districtsRequest.request.body).toEqual({ activeOnly: true });

    districtsRequest.flush({ items: [{ name: 'Bhopal', totalLicenses: 1200 }] });
    summaryRequest.flush({ data: { totalLicenses: 1200 } });

    await expect(resultPromise).resolves.toEqual({
      summary: { totalLicenses: 1200 },
      districts: { items: [{ name: 'Bhopal', totalLicenses: 1200 }] },
    });
  });

  it('applies safe field-path mappings across nested objects, indices, projections, and whole objects', async () => {
    const resultPromise = firstValueFrom(
      service.load({
        dataSources: [
          {
            id: 'summary',
            request: { url: '/api/summary', method: 'GET', responsePath: 'result' },
          },
          {
            id: 'districts',
            request: { url: '/api/districts', method: 'GET' },
          },
        ],
        dataMappings: [
          {
            targetPath: 'overview.totalLicenses',
            sourceId: 'summary',
            sourcePath: 'totals.licenses',
          },
          {
            targetPath: 'overview.rawSummary',
            sourceId: 'summary',
          },
          {
            targetPath: 'districts.labels',
            sourceId: 'districts',
            sourcePath: 'items.name',
          },
          {
            targetPath: 'districts.values',
            sourceId: 'districts',
            sourcePath: 'items.totalLicenses',
          },
          {
            targetPath: 'featuredDistrict',
            sourceId: 'districts',
            sourcePath: 'items.0.name',
          },
        ],
      }),
    );

    httpTestingController
      .expectOne('/api/summary')
      .flush({ result: { totals: { licenses: 2180 } } });
    httpTestingController.expectOne('/api/districts').flush({
      items: [
        { name: 'Bhopal', totalLicenses: 1200 },
        { name: 'Indore', totalLicenses: 980 },
      ],
    });

    await expect(resultPromise).resolves.toEqual({
      overview: {
        totalLicenses: 2180,
        rawSummary: { totals: { licenses: 2180 } },
      },
      districts: {
        labels: ['Bhopal', 'Indore'],
        values: [1200, 980],
      },
      featuredDistrict: 'Bhopal',
    });
  });

  it('returns an empty object when dataMappings is explicitly empty', async () => {
    const resultPromise = firstValueFrom(
      service.load({
        dataSources: [{ id: 'summary', request: { url: '/api/summary', method: 'GET' } }],
        dataMappings: [],
      }),
    );

    httpTestingController.expectOne('/api/summary').flush({ total: 10 });

    await expect(resultPromise).resolves.toEqual({});
  });

  it('fails fast on HTTP errors, cancels pending requests, and includes the failing sourceId', async () => {
    const resultPromise = firstValueFrom(
      service.load({
        dataSources: [
          { id: 'summary', request: { url: '/api/summary', method: 'GET' } },
          { id: 'districts', request: { url: '/api/districts', method: 'GET' } },
        ],
      }),
    );

    const summaryRequest = httpTestingController.expectOne('/api/summary');
    const districtsRequest = httpTestingController.expectOne('/api/districts');

    districtsRequest.flush(
      { message: 'Unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    expect(summaryRequest.cancelled).toBe(true);

    let caughtError: unknown;
    try {
      await resultPromise;
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(DashboardDataSourceError);
    const sourceError = caughtError as DashboardDataSourceError;
    expect(sourceError.sourceId).toBe('districts');
    expect(sourceError.message).toContain('districts');
    expect(sourceError.message).toContain('HTTP 503');
    expect(sourceError.cause).toBeInstanceOf(HttpErrorResponse);
    expect((sourceError.cause as HttpErrorResponse).status).toBe(503);
  });

  it('wraps DashboardDataService response errors with the failing sourceId', async () => {
    const resultPromise = firstValueFrom(
      service.load({
        dataSources: [
          {
            id: 'summary',
            request: {
              url: '/api/summary',
              method: 'GET',
              responsePath: 'missing.path',
            },
          },
        ],
      }),
    );

    httpTestingController.expectOne('/api/summary').flush({ other: {} });

    let caughtError: unknown;
    try {
      await resultPromise;
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(DashboardDataSourceError);
    expect((caughtError as DashboardDataSourceError).sourceId).toBe('summary');
    expect((caughtError as DashboardDataSourceError).message).toContain('missing.path');
  });

  it('rejects missing mapped sourcePath fields with sourceId context', async () => {
    const resultPromise = firstValueFrom(
      service.load({
        dataSources: [
          { id: 'districts', request: { url: '/api/districts', method: 'GET' } },
        ],
        dataMappings: [
          {
            targetPath: 'districts.labels',
            sourceId: 'districts',
            sourcePath: 'items.name',
          },
        ],
      }),
    );

    httpTestingController.expectOne('/api/districts').flush({
      items: [{ name: 'Bhopal' }, { title: 'Missing name' }],
    });

    let caughtError: unknown;
    try {
      await resultPromise;
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(DashboardDataSourceError);
    const sourceError = caughtError as DashboardDataSourceError;
    expect(sourceError.sourceId).toBe('districts');
    expect(sourceError.message).toContain('items.name');
    expect(sourceError.message).toContain('districts.labels');
  });

  it('rejects inherited prototype keys when resolving sourcePath', async () => {
    const resultPromise = firstValueFrom(
      service.load({
        dataSources: [{ id: 'summary', request: { url: '/api/summary', method: 'GET' } }],
        dataMappings: [
          {
            targetPath: 'summary.text',
            sourceId: 'summary',
            sourcePath: 'toString',
          },
        ],
      }),
    );

    httpTestingController.expectOne('/api/summary').flush({ total: 1 });

    await expect(resultPromise).rejects.toBeInstanceOf(DashboardDataSourceError);
  });

  it('rejects invalid, duplicate, dotted, and unsafe source IDs without making requests', async () => {
    const invalidConfigs: DashboardDataSourceDefinition[] = [
      {
        dataSources: [{ id: '', request: { url: '/api/a', method: 'GET' } }],
      },
      {
        dataSources: [{ id: 'bad.id', request: { url: '/api/a', method: 'GET' } }],
      },
      {
        dataSources: [{ id: '__proto__', request: { url: '/api/a', method: 'GET' } }],
      },
      {
        dataSources: [{ id: 'prototype', request: { url: '/api/a', method: 'GET' } }],
      },
      {
        dataSources: [{ id: 'constructor', request: { url: '/api/a', method: 'GET' } }],
      },
      {
        dataSources: [
          { id: 'summary', request: { url: '/api/a', method: 'GET' } },
          { id: 'summary', request: { url: '/api/b', method: 'GET' } },
        ],
      },
    ];

    for (const config of invalidConfigs) {
      await expect(firstValueFrom(service.load(config))).rejects.toThrow();
    }

    httpTestingController.expectNone(() => true);
  });

  it('rejects unknown sources, unsafe paths, and target path collisions before requests', async () => {
    const invalidConfigs: DashboardDataSourceDefinition[] = [
      {
        dataSources: [{ id: 'summary', request: { url: '/api/summary', method: 'GET' } }],
        dataMappings: [{ targetPath: 'total', sourceId: 'missing' }],
      },
      {
        dataSources: [{ id: 'summary', request: { url: '/api/summary', method: 'GET' } }],
        dataMappings: [
          {
            targetPath: 'summary.__proto__.polluted',
            sourceId: 'summary',
            sourcePath: 'total',
          },
        ],
      },
      {
        dataSources: [{ id: 'summary', request: { url: '/api/summary', method: 'GET' } }],
        dataMappings: [
          {
            targetPath: 'summary.total',
            sourceId: 'summary',
            sourcePath: 'constructor.name',
          },
        ],
      },
      {
        dataSources: [{ id: 'summary', request: { url: '/api/summary', method: 'GET' } }],
        dataMappings: [
          { targetPath: 'summary.total', sourceId: 'summary', sourcePath: 'a' },
          { targetPath: 'summary.total', sourceId: 'summary', sourcePath: 'b' },
        ],
      },
      {
        dataSources: [{ id: 'summary', request: { url: '/api/summary', method: 'GET' } }],
        dataMappings: [
          { targetPath: 'summary', sourceId: 'summary' },
          { targetPath: 'summary.total', sourceId: 'summary', sourcePath: 'total' },
        ],
      },
    ];

    for (const config of invalidConfigs) {
      await expect(firstValueFrom(service.load(config))).rejects.toThrow();
    }

    httpTestingController.expectNone(() => true);
  });

  it('rejects malformed top-level configuration values without making requests', async () => {
    await expect(
      firstValueFrom(
        service.load(null as unknown as DashboardDataSourceDefinition),
      ),
    ).rejects.toThrow('Dashboard data source configuration must be an object.');

    await expect(
      firstValueFrom(
        service.load({
          dataSources: 'invalid' as unknown as DashboardDataSourceDefinition['dataSources'],
        }),
      ),
    ).rejects.toThrow('Dashboard dataSources must be an array.');

    await expect(
      firstValueFrom(
        service.load({
          dataSources: [],
          dataMappings: 'invalid' as unknown as DashboardDataSourceDefinition['dataMappings'],
        }),
      ),
    ).rejects.toThrow('Dashboard dataMappings must be an array.');

    httpTestingController.expectNone(() => true);
  });

  it('appends GET query filter bindings, preserves existing query/hash, and avoids stale params across loads', async () => {
    const config: DashboardDataSourceDefinition = {
      dataSources: [
        {
          id: 'summary',
          request: { url: '/api/summary?version=1#section', method: 'GET' },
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
      ],
    };

    const originalUrl = config.dataSources![0].request.url;

    const firstLoad = firstValueFrom(
      service.load(config, {
        district: 'New Bhopal',
        applicationDate: { startDate: '2026-01-01', endDate: '2026-01-31' },
      }),
    );
    const firstReq = httpTestingController.expectOne(
      '/api/summary?version=1&district=New+Bhopal&from=2026-01-01&to=2026-01-31#section',
    );
    expect(firstReq.request.method).toBe('GET');
    firstReq.flush({ total: 100 });
    await expect(firstLoad).resolves.toEqual({ summary: { total: 100 } });

    const secondLoad = firstValueFrom(
      service.load(config, {
        district: 'Indore',
        applicationDate: { startDate: null, endDate: '' },
      }),
    );
    const secondReq = httpTestingController.expectOne(
      '/api/summary?version=1&district=Indore#section',
    );
    secondReq.flush({ total: 80 });
    await expect(secondLoad).resolves.toEqual({ summary: { total: 80 } });

    const clearedLoad = firstValueFrom(
      service.load(config, {
        district: null,
        applicationDate: { startDate: null, endDate: null },
      }),
    );
    const clearedReq = httpTestingController.expectOne('/api/summary?version=1#section');
    clearedReq.flush({ total: 500 });
    await expect(clearedLoad).resolves.toEqual({ summary: { total: 500 } });

    expect(config.dataSources![0].request.url).toBe(originalUrl);
  });

  it('replaces a query parameter declared on the base URL when filter value is provided', async () => {
    const config: DashboardDataSourceDefinition = {
      dataSources: [
        {
          id: 'summary',
          request: { url: '/api/summary?district=All&version=2', method: 'GET' },
          filterBindings: [
            { filterKey: 'district', target: 'query', paramName: 'district' },
          ],
        },
      ],
    };

    const result = firstValueFrom(service.load(config, { district: 'Bhopal' }));
    const req = httpTestingController.expectOne(
      '/api/summary?district=Bhopal&version=2',
    );
    req.flush({ total: 42 });

    await expect(result).resolves.toEqual({ summary: { total: 42 } });
    expect(config.dataSources![0].request.url).toBe('/api/summary?district=All&version=2');
  });

  it('applies POST JSON body filter bindings without mutating original config or body', async () => {
    const originalBody = {
      activeOnly: true,
      filters: { region: 'MP' },
    };
    const config: DashboardDataSourceDefinition = {
      dataSources: [
        {
          id: 'districts',
          request: {
            url: '/api/districts/query',
            method: 'POST',
            body: originalBody,
          },
          filterBindings: [
            { filterKey: 'district', target: 'body', paramName: 'filters.district' },
            {
              filterKey: 'applicationDate',
              filterField: 'startDate',
              target: 'body',
              paramName: 'filters.dateRange.from',
            },
            {
              filterKey: 'applicationDate',
              filterField: 'endDate',
              target: 'body',
              paramName: 'filters.dateRange.to',
            },
          ],
        },
      ],
    };

    const firstLoad = firstValueFrom(
      service.load(config, {
        district: 'Bhopal',
        applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
      }),
    );
    const firstReq = httpTestingController.expectOne('/api/districts/query');
    expect(firstReq.request.body).toEqual({
      activeOnly: true,
      filters: {
        region: 'MP',
        district: 'Bhopal',
        dateRange: { from: '2026-03-01', to: '2026-03-31' },
      },
    });
    firstReq.flush({ items: [{ name: 'Bhopal' }] });
    await firstLoad;

    const secondLoad = firstValueFrom(
      service.load(config, {
        district: 'Indore',
        applicationDate: { startDate: null, endDate: null },
      }),
    );
    const secondReq = httpTestingController.expectOne('/api/districts/query');
    expect(secondReq.request.body).toEqual({
      activeOnly: true,
      filters: {
        region: 'MP',
        district: 'Indore',
      },
    });
    secondReq.flush({ items: [{ name: 'Indore' }] });
    await secondLoad;

    expect(config.dataSources![0].request.body).toEqual({
      activeOnly: true,
      filters: { region: 'MP' },
    });
  });

  it('creates a POST body object when none is configured and skips empty filter values', async () => {
    const config: DashboardDataSourceDefinition = {
      dataSources: [
        {
          id: 'districts',
          request: { url: '/api/districts/query', method: 'POST' },
          filterBindings: [
            { filterKey: 'district', target: 'body', paramName: 'filters.district' },
          ],
        },
      ],
    };

    const loadWithFilter = firstValueFrom(service.load(config, { district: 'Jabalpur' }));
    const filteredReq = httpTestingController.expectOne('/api/districts/query');
    expect(filteredReq.request.body).toEqual({ filters: { district: 'Jabalpur' } });
    filteredReq.flush({ items: [] });
    await loadWithFilter;

    const loadCleared = firstValueFrom(service.load(config, { district: '   ' }));
    const clearedReq = httpTestingController.expectOne('/api/districts/query');
    expect(clearedReq.request.body).toBeNull();
    clearedReq.flush({ items: [] });
    await loadCleared;

    expect(config.dataSources![0].request.body).toBeUndefined();
  });

  it('leaves sources without filterBindings unchanged when filterValues are supplied', async () => {
    const config: DashboardDataSourceDefinition = {
      dataSources: [
        {
          id: 'summary',
          request: { url: '/api/summary', method: 'GET' },
          filterBindings: [
            { filterKey: 'district', target: 'query', paramName: 'district' },
          ],
        },
        {
          id: 'reference',
          request: { url: '/api/reference', method: 'GET' },
        },
      ],
    };

    const result = firstValueFrom(service.load(config, { district: 'Bhopal' }));
    httpTestingController.expectOne('/api/summary?district=Bhopal').flush({ total: 1 });
    httpTestingController.expectOne('/api/reference').flush({ regions: ['MP'] });

    await expect(result).resolves.toEqual({
      summary: { total: 1 },
      reference: { regions: ['MP'] },
    });
  });

  it('rejects invalid filterBindings and conflicting targets before sending any requests', async () => {
    const invalidConfigs: Array<{
      config: DashboardDataSourceDefinition;
      filterValues?: Record<string, string | null | { startDate: string | null; endDate: string | null }>;
    }> = [
      {
        config: {
          dataSources: [
            {
              id: 'summary',
              request: { url: '/api/summary', method: 'GET' },
              filterBindings: [
                { filterKey: 'district', target: 'body', paramName: 'district' },
              ],
            },
          ],
        },
      },
      {
        config: {
          dataSources: [
            {
              id: 'districts',
              request: { url: '/api/districts', method: 'POST', body: ['invalid'] },
              filterBindings: [
                { filterKey: 'district', target: 'body', paramName: 'district' },
              ],
            },
          ],
        },
      },
      {
        config: {
          dataSources: [
            {
              id: 'districts',
              request: { url: '/api/districts', method: 'POST', body: { filters: 'flat' } },
              filterBindings: [
                { filterKey: 'district', target: 'body', paramName: 'filters.district' },
              ],
            },
          ],
        },
        filterValues: { district: 'Bhopal' },
      },
      {
        config: {
          dataSources: [
            {
              id: 'summary',
              request: { url: '/api/summary', method: 'GET' },
              filterBindings: [
                { filterKey: '__proto__', target: 'query', paramName: 'district' },
              ],
            },
          ],
        },
      },
      {
        config: {
          dataSources: [
            {
              id: 'districts',
              request: { url: '/api/districts', method: 'POST' },
              filterBindings: [
                { filterKey: 'district', target: 'body', paramName: 'filters.__proto__.polluted' },
              ],
            },
          ],
        },
      },
      {
        config: {
          dataSources: [
            {
              id: 'summary',
              request: { url: '/api/summary', method: 'GET' },
              filterBindings: [
                { filterKey: 'district', target: 'query', paramName: 'district' },
                { filterKey: 'city', target: 'query', paramName: 'district' },
              ],
            },
          ],
        },
      },
      {
        config: {
          dataSources: [
            {
              id: 'districts',
              request: { url: '/api/districts', method: 'POST' },
              filterBindings: [
                { filterKey: 'district', target: 'body', paramName: 'filters' },
                { filterKey: 'city', target: 'body', paramName: 'filters.city' },
              ],
            },
          ],
        },
      },
      {
        config: {
          dataSources: [
            {
              id: 'summary',
              request: { url: '/api/summary', method: 'GET' },
              filterBindings: [
                { filterKey: 'applicationDate', target: 'query', paramName: 'date' },
              ],
            },
          ],
        },
        filterValues: {
          applicationDate: { startDate: '2026-01-01', endDate: '2026-01-31' },
        },
      },
      {
        config: {
          dataSources: [
            {
              id: 'summary',
              request: { url: '/api/summary', method: 'GET' },
              filterBindings: [
                {
                  filterKey: 'district',
                  filterField: 'startDate',
                  target: 'query',
                  paramName: 'from',
                },
              ],
            },
          ],
        },
        filterValues: { district: 'Bhopal' },
      },
    ];

    for (const testCase of invalidConfigs) {
      await expect(
        firstValueFrom(service.load(testCase.config, testCase.filterValues)),
      ).rejects.toThrow();
    }

    httpTestingController.expectNone(() => true);
  });

  it('rejects non-object filterValues without making requests', async () => {
    await expect(
      firstValueFrom(
        service.load(
          {
            dataSources: [{ id: 'summary', request: { url: '/api/summary', method: 'GET' } }],
          },
          'bad' as unknown as Record<string, string>,
        ),
      ),
    ).rejects.toThrow('Dashboard filterValues must be an object.');

    httpTestingController.expectNone(() => true);
  });
});
