import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, defer, forkJoin, map, of, throwError, type Observable } from 'rxjs';
import type {
  DashboardApiRequestConfig,
  DashboardConfig,
  DashboardData,
  DashboardDataMapping,
  DashboardDataSourceConfig,
  DashboardFilterRequestBinding,
  DashboardJsonValue,
} from '../dashboard-config/dashboard-config';
import type { DashboardFilterValues } from '../dashboard-filters/dashboard-filters';
import { DashboardDataService } from './dashboard-data.service';

const unsafePathSegments = new Set(['__proto__', 'prototype', 'constructor']);
const arrayIndexPattern = /^(0|[1-9]\d*)$/;

export type DashboardDataSourceDefinition = Pick<
  DashboardConfig,
  'dataSources' | 'dataMappings'
>;

export class DashboardDataSourceError extends Error {
  constructor(
    readonly sourceId: string,
    message: string,
    override readonly cause?: unknown,
  ) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'DashboardDataSourceError';
  }
}

interface ValidatedFilterBinding {
  binding: DashboardFilterRequestBinding;
  bodySegments: string[] | null;
}

interface ValidatedSource {
  source: DashboardDataSourceConfig;
  filterBindings: ValidatedFilterBinding[];
}

interface ValidatedMapping {
  mapping: DashboardDataMapping;
  sourceSegments: string[] | null;
  targetSegments: string[];
}

@Injectable({ providedIn: 'root' })
export class DashboardDataOrchestratorService {
  private readonly dataService = inject(DashboardDataService);

  load(
    config: DashboardDataSourceDefinition,
    filterValues?: DashboardFilterValues,
  ): Observable<DashboardData> {
    return defer(() => {
      if (filterValues !== undefined && !this.isRecord(filterValues)) {
        throw new TypeError('Dashboard filterValues must be an object.');
      }

      const { sources, mappings } = this.validateDefinition(config);

      if (sources.length === 0) {
        return of({});
      }

      const preparedRequests = sources.map((entry) => ({
        id: entry.source.id,
        request: this.buildEffectiveRequest(entry, filterValues),
      }));

      const requests = preparedRequests.map(({ id, request }) =>
        this.dataService.load(request).pipe(
          map((data) => ({ id, data })),
          catchError((error: unknown) =>
            throwError(() => this.wrapSourceError(id, error)),
          ),
        ),
      );

      return forkJoin(requests).pipe(
        map((results) => this.normalizeResults(results, mappings)),
      );
    });
  }

  private validateDefinition(config: DashboardDataSourceDefinition): {
    sources: ValidatedSource[];
    mappings: ValidatedMapping[] | null;
  } {
    if (!this.isRecord(config)) {
      throw new TypeError('Dashboard data source configuration must be an object.');
    }

    const rawSources = config['dataSources'];
    if (rawSources !== undefined && !Array.isArray(rawSources)) {
      throw new TypeError('Dashboard dataSources must be an array.');
    }

    const sources = rawSources ?? [];
    const validatedSources: ValidatedSource[] = [];
    const seenSourceIds = new Set<string>();

    for (const source of sources) {
      if (!this.isRecord(source)) {
        throw new TypeError('Each data source entry must be an object.');
      }

      const id = source['id'];
      if (
        typeof id !== 'string' ||
        id.trim().length === 0 ||
        id.trim() !== id ||
        id.includes('.') ||
        unsafePathSegments.has(id)
      ) {
        throw new TypeError(`Data source id "${String(id)}" is invalid.`);
      }

      if (seenSourceIds.has(id)) {
        throw new Error(`Duplicate data source id "${id}" is not allowed.`);
      }

      if (!this.isRecord(source['request'])) {
        throw new DashboardDataSourceError(
          id,
          `Data source "${id}" request configuration must be an object.`,
        );
      }

      const typedSource = source as unknown as DashboardDataSourceConfig;
      const filterBindings = this.validateFilterBindings(typedSource);

      seenSourceIds.add(id);
      validatedSources.push({ source: typedSource, filterBindings });
    }

    const rawMappings = config['dataMappings'];
    if (rawMappings === undefined) {
      return { sources: validatedSources, mappings: null };
    }

    if (!Array.isArray(rawMappings)) {
      throw new TypeError('Dashboard dataMappings must be an array.');
    }

    const validatedMappings: ValidatedMapping[] = [];
    for (const mapping of rawMappings) {
      if (!this.isRecord(mapping)) {
        throw new TypeError('Each data mapping entry must be an object.');
      }

      const sourceId = mapping['sourceId'];
      if (typeof sourceId !== 'string' || !seenSourceIds.has(sourceId)) {
        throw new DashboardDataSourceError(
          typeof sourceId === 'string' ? sourceId : '',
          `Data mapping references unknown data source "${String(sourceId)}".`,
        );
      }

      const targetPath = mapping['targetPath'];
      if (typeof targetPath !== 'string') {
        throw new TypeError('Data mapping targetPath must be a non-empty dotted path.');
      }
      const targetSegments = this.parseSafePath(targetPath, 'target');

      const sourcePath = mapping['sourcePath'];
      let sourceSegments: string[] | null = null;
      if (sourcePath !== undefined) {
        if (typeof sourcePath !== 'string') {
          throw new TypeError('Data mapping sourcePath must be a non-empty dotted path.');
        }
        sourceSegments = this.parseSafePath(sourcePath, 'source');
      }

      this.assertNoPathCollision(
        validatedMappings.map((entry) => ({
          path: entry.mapping.targetPath,
          segments: entry.targetSegments,
        })),
        targetSegments,
        targetPath,
        'Data mapping target path',
      );

      validatedMappings.push({
        mapping: mapping as unknown as DashboardDataMapping,
        sourceSegments,
        targetSegments,
      });
    }

    return { sources: validatedSources, mappings: validatedMappings };
  }

  private validateFilterBindings(source: DashboardDataSourceConfig): ValidatedFilterBinding[] {
    const rawBindings = (source as unknown as Record<string, unknown>)['filterBindings'];
    if (rawBindings === undefined) {
      return [];
    }

    if (!Array.isArray(rawBindings)) {
      throw new DashboardDataSourceError(
        source.id,
        `Data source "${source.id}" filterBindings must be an array.`,
      );
    }

    const validated: ValidatedFilterBinding[] = [];
    const seenQueryParams = new Set<string>();
    const bodyPaths: Array<{ path: string; segments: string[] }> = [];

    for (const rawBinding of rawBindings) {
      if (!this.isRecord(rawBinding)) {
        throw new DashboardDataSourceError(
          source.id,
          `Data source "${source.id}" filterBindings entries must be objects.`,
        );
      }

      const filterKey = rawBinding['filterKey'];
      if (
        typeof filterKey !== 'string' ||
        filterKey.trim().length === 0 ||
        filterKey.trim() !== filterKey ||
        unsafePathSegments.has(filterKey)
      ) {
        throw new DashboardDataSourceError(
          source.id,
          `Data source "${source.id}" has invalid filterKey "${String(filterKey)}".`,
        );
      }

      const filterField = rawBinding['filterField'];
      if (
        filterField !== undefined &&
        filterField !== 'startDate' &&
        filterField !== 'endDate'
      ) {
        throw new DashboardDataSourceError(
          source.id,
          `Data source "${source.id}" filter "${filterKey}" has invalid filterField "${String(filterField)}".`,
        );
      }

      const target = rawBinding['target'];
      if (target !== 'query' && target !== 'body') {
        throw new DashboardDataSourceError(
          source.id,
          `Data source "${source.id}" filter "${filterKey}" has invalid target "${String(target)}".`,
        );
      }

      const paramName = rawBinding['paramName'];
      if (
        typeof paramName !== 'string' ||
        paramName.trim().length === 0 ||
        paramName.trim() !== paramName ||
        unsafePathSegments.has(paramName)
      ) {
        throw new DashboardDataSourceError(
          source.id,
          `Data source "${source.id}" filter "${filterKey}" has invalid paramName "${String(paramName)}".`,
        );
      }

      let bodySegments: string[] | null = null;
      if (target === 'query') {
        if (seenQueryParams.has(paramName)) {
          throw new DashboardDataSourceError(
            source.id,
            `Data source "${source.id}" has duplicate query paramName "${paramName}".`,
          );
        }
        seenQueryParams.add(paramName);
      } else {
        if (source.request.method !== 'POST') {
          throw new DashboardDataSourceError(
            source.id,
            `Data source "${source.id}" cannot bind filter "${filterKey}" to "body" for ${String(source.request.method)} requests.`,
          );
        }

        if (source.request.body !== undefined && !this.isRecord(source.request.body)) {
          throw new DashboardDataSourceError(
            source.id,
            `Data source "${source.id}" request body must be a JSON object when body filterBindings are configured.`,
          );
        }

        bodySegments = this.parseSafePath(paramName, 'filter body');
        try {
          this.assertNoPathCollision(
            bodyPaths,
            bodySegments,
            paramName,
            `Data source "${source.id}" body binding path`,
          );
        } catch (error) {
          throw new DashboardDataSourceError(
            source.id,
            error instanceof Error ? error.message : 'Conflicting body binding path.',
            error,
          );
        }
        bodyPaths.push({ path: paramName, segments: bodySegments });
      }

      validated.push({
        binding: rawBinding as unknown as DashboardFilterRequestBinding,
        bodySegments,
      });
    }

    return validated;
  }

  private buildEffectiveRequest(
    entry: ValidatedSource,
    filterValues?: DashboardFilterValues,
  ): DashboardApiRequestConfig {
    const { source, filterBindings } = entry;
    if (filterBindings.length === 0 || filterValues === undefined) {
      return source.request;
    }

    const queryEntries: Array<[string, string]> = [];
    const bodyEntries: Array<{ segments: string[]; paramName: string; value: string }> = [];

    for (const { binding, bodySegments } of filterBindings) {
      const resolvedValue = this.resolveFilterBindingValue(source.id, binding, filterValues);
      if (resolvedValue === null) {
        continue;
      }

      if (binding.target === 'query') {
        queryEntries.push([binding.paramName, resolvedValue]);
      } else if (bodySegments !== null) {
        bodyEntries.push({
          segments: bodySegments,
          paramName: binding.paramName,
          value: resolvedValue,
        });
      }
    }

    if (queryEntries.length === 0 && bodyEntries.length === 0) {
      return source.request;
    }

    const nextUrl =
      typeof source.request.url === 'string' && queryEntries.length > 0
        ? this.applyQueryParams(source.request.url, queryEntries)
        : source.request.url;

    if (bodyEntries.length === 0) {
      return { ...source.request, url: nextUrl };
    }

    const baseBody: Record<string, unknown> =
      source.request.body === undefined
        ? {}
        : (this.cloneJsonValue(source.request.body) as Record<string, unknown>);

    for (const bodyEntry of bodyEntries) {
      this.assignBodyPath(
        baseBody,
        bodyEntry.segments,
        bodyEntry.value,
        source.id,
        bodyEntry.paramName,
      );
    }

    return {
      ...source.request,
      url: nextUrl,
      body: baseBody as DashboardJsonValue,
    };
  }

  private resolveFilterBindingValue(
    sourceId: string,
    binding: DashboardFilterRequestBinding,
    filterValues: DashboardFilterValues,
  ): string | null {
    if (!Object.hasOwn(filterValues, binding.filterKey)) {
      return null;
    }

    const rawValue = filterValues[binding.filterKey];
    if (rawValue === null || rawValue === undefined) {
      return null;
    }

    if (binding.filterField !== undefined) {
      if (!this.isRecord(rawValue)) {
        throw new DashboardDataSourceError(
          sourceId,
          `Data source "${sourceId}" filter "${binding.filterKey}" must be a date-range object when filterField "${binding.filterField}" is set.`,
        );
      }

      if (!Object.hasOwn(rawValue, binding.filterField)) {
        return null;
      }

      const fieldValue = rawValue[binding.filterField];
      if (fieldValue === null || fieldValue === undefined) {
        return null;
      }

      if (typeof fieldValue !== 'string') {
        throw new DashboardDataSourceError(
          sourceId,
          `Data source "${sourceId}" filter "${binding.filterKey}.${binding.filterField}" must be a string or null.`,
        );
      }

      return fieldValue.trim().length === 0 ? null : fieldValue;
    }

    if (this.isRecord(rawValue)) {
      throw new DashboardDataSourceError(
        sourceId,
        `Data source "${sourceId}" filter "${binding.filterKey}" is an object; specify filterField ("startDate" or "endDate").`,
      );
    }

    if (typeof rawValue !== 'string') {
      throw new DashboardDataSourceError(
        sourceId,
        `Data source "${sourceId}" filter "${binding.filterKey}" must be a string or null.`,
      );
    }

    return rawValue.trim().length === 0 ? null : rawValue;
  }

  private applyQueryParams(url: string, entries: Array<[string, string]>): string {
    const hashIndex = url.indexOf('#');
    const urlWithoutHash = hashIndex === -1 ? url : url.slice(0, hashIndex);
    const hash = hashIndex === -1 ? '' : url.slice(hashIndex);

    const queryIndex = urlWithoutHash.indexOf('?');
    const baseUrl = queryIndex === -1 ? urlWithoutHash : urlWithoutHash.slice(0, queryIndex);
    const existingQuery = queryIndex === -1 ? '' : urlWithoutHash.slice(queryIndex + 1);

    const searchParams = new URLSearchParams(existingQuery);
    for (const [paramName, value] of entries) {
      searchParams.set(paramName, value);
    }

    const queryString = searchParams.toString();
    return queryString.length > 0 ? `${baseUrl}?${queryString}${hash}` : `${baseUrl}${hash}`;
  }

  private assignBodyPath(
    target: Record<string, unknown>,
    segments: string[],
    value: string,
    sourceId: string,
    fullPath: string,
  ): void {
    let current = target;

    for (let index = 0; index < segments.length - 1; index += 1) {
      const segment = segments[index];
      if (!Object.hasOwn(current, segment)) {
        const container: Record<string, unknown> = {};
        this.defineProperty(current, segment, container);
        current = container;
        continue;
      }

      const next = current[segment];
      if (!this.isRecord(next)) {
        throw new DashboardDataSourceError(
          sourceId,
          `Data source "${sourceId}" body binding path "${fullPath}" conflicts with a non-object value.`,
        );
      }

      current = next;
    }

    this.defineProperty(current, segments[segments.length - 1], value);
  }

  private cloneJsonValue(value: DashboardJsonValue): DashboardJsonValue {
    if (Array.isArray(value)) {
      return value.map((item) => this.cloneJsonValue(item));
    }

    if (this.isRecord(value)) {
      const cloned: { [key: string]: DashboardJsonValue } = {};
      for (const [key, entry] of Object.entries(value)) {
        if (!unsafePathSegments.has(key)) {
          this.defineProperty(cloned, key, this.cloneJsonValue(entry as DashboardJsonValue));
        }
      }
      return cloned;
    }

    return value;
  }

  private assertNoPathCollision(
    existingPaths: Array<{ path: string; segments: string[] }>,
    candidateSegments: string[],
    candidatePath: string,
    label: string,
  ): void {
    for (const existing of existingPaths) {
      const sharedLength = Math.min(existing.segments.length, candidateSegments.length);
      let isPrefixMatch = true;

      for (let index = 0; index < sharedLength; index += 1) {
        if (existing.segments[index] !== candidateSegments[index]) {
          isPrefixMatch = false;
          break;
        }
      }

      if (isPrefixMatch) {
        throw new Error(`${label} "${candidatePath}" conflicts with "${existing.path}".`);
      }
    }
  }

  private normalizeResults(
    results: Array<{ id: string; data: DashboardData }>,
    mappings: ValidatedMapping[] | null,
  ): DashboardData {
    const normalized: DashboardData = {};

    if (mappings === null) {
      for (const result of results) {
        this.defineProperty(normalized, result.id, result.data);
      }
      return normalized;
    }

    const dataBySourceId = new Map<string, DashboardData>();
    for (const result of results) {
      dataBySourceId.set(result.id, result.data);
    }

    for (const entry of mappings) {
      const sourceData = dataBySourceId.get(entry.mapping.sourceId);
      if (sourceData === undefined) {
        throw new DashboardDataSourceError(
          entry.mapping.sourceId,
          `Data mapping references unknown data source "${entry.mapping.sourceId}".`,
        );
      }

      const value =
        entry.sourceSegments === null
          ? sourceData
          : this.resolveSourcePath(
              sourceData,
              entry.mapping.sourceId,
              entry.mapping.sourcePath ?? '',
              entry.sourceSegments,
              entry.mapping.targetPath,
            );

      this.assignTargetPath(normalized, entry.targetSegments, value, entry.mapping.targetPath);
    }

    return normalized;
  }

  private resolveSourcePath(
    sourceData: DashboardData,
    sourceId: string,
    sourcePath: string,
    segments: string[],
    targetPath: string,
  ): unknown {
    let value: unknown = sourceData;

    for (const segment of segments) {
      if (Array.isArray(value)) {
        if (arrayIndexPattern.test(segment)) {
          if (!Object.hasOwn(value, segment)) {
            throw new DashboardDataSourceError(
              sourceId,
              `Data source "${sourceId}" path "${sourcePath}" was not found for target "${targetPath}".`,
            );
          }

          value = Reflect.get(value, segment);
          continue;
        }

        const projected: unknown[] = [];
        for (const item of value) {
          if (typeof item !== 'object' || item === null || !Object.hasOwn(item, segment)) {
            throw new DashboardDataSourceError(
              sourceId,
              `Data source "${sourceId}" path "${sourcePath}" was not found for target "${targetPath}".`,
            );
          }

          projected.push(Reflect.get(item, segment));
        }
        value = projected;
        continue;
      }

      if (typeof value !== 'object' || value === null || !Object.hasOwn(value, segment)) {
        throw new DashboardDataSourceError(
          sourceId,
          `Data source "${sourceId}" path "${sourcePath}" was not found for target "${targetPath}".`,
        );
      }

      value = Reflect.get(value, segment);
    }

    return value;
  }

  private assignTargetPath(
    target: DashboardData,
    segments: string[],
    value: unknown,
    fullPath: string,
  ): void {
    let current: Record<string, unknown> = target;

    for (let index = 0; index < segments.length - 1; index += 1) {
      const segment = segments[index];
      if (!Object.hasOwn(current, segment)) {
        const container: Record<string, unknown> = {};
        this.defineProperty(current, segment, container);
        current = container;
        continue;
      }

      const next = current[segment];
      if (!this.isRecord(next)) {
        throw new Error(`Data mapping target path "${fullPath}" conflicts with a non-object value.`);
      }

      current = next;
    }

    this.defineProperty(current, segments[segments.length - 1], value);
  }

  private parseSafePath(path: string, kind: 'source' | 'target' | 'filter body'): string[] {
    const segments = path.split('.');
    if (
      path.trim().length === 0 ||
      segments.some(
        (segment) =>
          segment.length === 0 ||
          segment.trim().length === 0 ||
          segment.trim() !== segment ||
          unsafePathSegments.has(segment),
      )
    ) {
      throw new TypeError(`Data mapping ${kind} path "${path}" is invalid.`);
    }

    return segments;
  }

  private wrapSourceError(sourceId: string, error: unknown): DashboardDataSourceError {
    if (error instanceof DashboardDataSourceError) {
      return error;
    }

    if (error instanceof HttpErrorResponse) {
      const statusDetail =
        error.status === 0 ? 'network error' : `HTTP ${error.status}`;
      return new DashboardDataSourceError(
        sourceId,
        `Data source "${sourceId}" failed (${statusDetail}): ${error.message}`,
        error,
      );
    }

    const detail = error instanceof Error ? error.message : 'Request failed.';
    return new DashboardDataSourceError(
      sourceId,
      `Data source "${sourceId}" failed: ${detail}`,
      error,
    );
  }

  private defineProperty(
    target: Record<string, unknown>,
    key: string,
    value: unknown,
  ): void {
    Object.defineProperty(target, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
