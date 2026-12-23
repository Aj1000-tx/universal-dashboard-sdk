import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { defer, map, type Observable } from 'rxjs';
import type {
  DashboardApiRequestConfig,
  DashboardData,
} from '../dashboard-config/dashboard-config';

const unsafePathSegments = new Set(['__proto__', 'prototype', 'constructor']);

class DashboardDataResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DashboardDataResponseError';
  }
}

@Injectable({ providedIn: 'root' })
export class DashboardDataService {
  private readonly http = inject(HttpClient);

  load(config: DashboardApiRequestConfig): Observable<DashboardData> {
    return defer(() => {
      this.validateConfig(config);

      return this.http
        .request<unknown>(config.method, config.url, {
          headers: new HttpHeaders(config.headers),
          body: config.method === 'POST' ? config.body : undefined,
        })
        .pipe(map((response) => this.extractDashboardData(response, config.responsePath)));
    });
  }

  private validateConfig(config: DashboardApiRequestConfig): void {
    if (!this.isRecord(config)) {
      throw new TypeError('API request configuration must be an object.');
    }

    if (typeof config['url'] !== 'string' || config['url'].trim().length === 0) {
      throw new TypeError('API request URL must be a non-empty string.');
    }

    if (config['method'] !== 'GET' && config['method'] !== 'POST') {
      throw new TypeError('API request method must be GET or POST.');
    }

    const headers = config['headers'];
    if (
      headers !== undefined &&
      (!this.isRecord(headers) ||
        !Object.values(headers).every((value) => typeof value === 'string'))
    ) {
      throw new TypeError('API request headers must be a string-to-string object.');
    }

    if (config['method'] === 'GET' && config['body'] !== undefined) {
      throw new TypeError('GET requests cannot include a request body.');
    }

    const responsePath = config['responsePath'];
    if (responsePath !== undefined) {
      if (typeof responsePath !== 'string') {
        throw new TypeError('API responsePath must be a non-empty dotted path.');
      }
      this.getPathSegments(responsePath);
    }
  }

  private extractDashboardData(response: unknown, responsePath?: string): DashboardData {
    let value = response;
    if (responsePath !== undefined) {
      for (const segment of this.getPathSegments(responsePath)) {
        if (
          typeof value !== 'object' ||
          value === null ||
          !Object.hasOwn(value, segment)
        ) {
          throw new DashboardDataResponseError(
            `API response path "${responsePath}" was not found.`,
          );
        }

        value = Reflect.get(value, segment);
      }
    }

    if (!this.isRecord(value)) {
      throw new DashboardDataResponseError(
        'API response data must resolve to a JSON object for DashboardData.',
      );
    }

    return value;
  }

  private getPathSegments(path: string): string[] {
    const segments = path.split('.');
    if (
      path.trim().length === 0 ||
      segments.some(
        (segment) => segment.length === 0 || unsafePathSegments.has(segment),
      )
    ) {
      throw new TypeError(`API response path "${path}" is invalid.`);
    }

    return segments;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
