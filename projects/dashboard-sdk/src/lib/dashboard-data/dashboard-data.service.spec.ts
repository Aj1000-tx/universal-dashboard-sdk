import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DashboardDataService } from './dashboard-data.service';

describe('DashboardDataService', () => {
  let service: DashboardDataService;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(DashboardDataService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('sends GET requests and returns the JSON object response', async () => {
    const result = firstValueFrom(
      service.load({ url: '/api/dashboard', method: 'GET' }),
    );
    const request = httpTestingController.expectOne('/api/dashboard');

    expect(request.request.method).toBe('GET');
    request.flush({ totals: { licenses: 42 } });

    await expect(result).resolves.toEqual({ totals: { licenses: 42 } });
  });

  it('sends POST requests with the configured JSON body', async () => {
    const body = { district: 'Bhopal', includeArchived: false };
    const result = firstValueFrom(
      service.load({ url: '/api/dashboard/query', method: 'POST', body }),
    );
    const request = httpTestingController.expectOne('/api/dashboard/query');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(body);
    request.flush({ totals: { licenses: 12 } });

    await expect(result).resolves.toEqual({ totals: { licenses: 12 } });
  });

  it('passes configured request headers through to HttpClient', async () => {
    const result = firstValueFrom(
      service.load({
        url: '/api/dashboard',
        method: 'GET',
        headers: { 'X-Department': 'licensing' },
      }),
    );
    const request = httpTestingController.expectOne('/api/dashboard');

    expect(request.request.headers.get('X-Department')).toBe('licensing');
    request.flush({});

    await expect(result).resolves.toEqual({});
  });

  it('extracts DashboardData from the configured response path', async () => {
    const result = firstValueFrom(
      service.load({
        url: '/api/dashboard',
        method: 'GET',
        responsePath: 'result.dashboard',
      }),
    );
    const request = httpTestingController.expectOne('/api/dashboard');

    request.flush({ result: { dashboard: { totals: { licenses: 8 } } } });

    await expect(result).resolves.toEqual({ totals: { licenses: 8 } });
  });

  it('rejects missing response paths and non-object dashboard data', async () => {
    const missingPathResult = firstValueFrom(
      service.load({
        url: '/api/missing',
        method: 'GET',
        responsePath: 'result.dashboard',
      }),
    );
    httpTestingController.expectOne('/api/missing').flush({ result: {} });
    await expect(missingPathResult).rejects.toThrow(
      'API response path "result.dashboard" was not found.',
    );

    const nonObjectResult = firstValueFrom(
      service.load({ url: '/api/array', method: 'GET' }),
    );
    httpTestingController.expectOne('/api/array').flush([{ licenses: 8 }]);
    await expect(nonObjectResult).rejects.toThrow(
      'API response data must resolve to a JSON object for DashboardData.',
    );
  });

  it('rejects unsafe response paths without making a request', async () => {
    const result = firstValueFrom(
      service.load({
        url: '/api/dashboard',
        method: 'GET',
        responsePath: 'result.__proto__.dashboard',
      }),
    );

    await expect(result).rejects.toThrow('API response path "result.__proto__.dashboard" is invalid.');
    httpTestingController.expectNone('/api/dashboard');
  });

  it('propagates HTTP errors without replacing their status', async () => {
    const result = firstValueFrom(
      service.load({ url: '/api/dashboard', method: 'GET' }),
    );
    httpTestingController.expectOne('/api/dashboard').flush(
      { message: 'Unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    await expect(result).rejects.toMatchObject({ status: 503 });
  });
});
