import { describe, expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import type { AnySchemaObject } from 'ajv/dist/2020.js';
import schema from './dashboard-config.schema.json';
import fixtures from './dashboard-config.fixtures.json';
import {
  migrateDashboardConfig,
  validateDashboardConfig,
  type DashboardConfigIssueCode,
} from './dashboard-config.validation';

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateSchema = ajv.compile(schema as AnySchemaObject);

interface BaseFixture {
  readonly name: string;
  readonly config: unknown;
  readonly schemaOutcome?: 'accept' | 'reject';
  readonly runtimeOutcome?: 'accept' | 'reject';
  readonly expectedCodes?: string[];
  readonly expectedRuntimeCodes?: DashboardConfigIssueCode[];
  readonly expectedRuntimeWarnings?: DashboardConfigIssueCode[];
}

const vectors = fixtures as unknown as {
  valid: BaseFixture[];
  invalid: BaseFixture[];
  runtimeOnly: BaseFixture[];
  warningOnly: BaseFixture[];
};

function schemaKeywordsOf(value: unknown): Set<string> {
  const valid = validateSchema(value);
  return valid ? new Set() : new Set((validateSchema.errors ?? []).map((error) => error.keyword));
}

describe('DashboardConfig shared fixture parity', () => {
  it('accepts every valid vector in both JSON Schema and runtime validator', () => {
    for (const fixture of vectors.valid) {
      expect(validateSchema(fixture.config), `${fixture.name}: schema`).toBe(true);
      const runtime = validateDashboardConfig(fixture.config);
      expect(runtime.valid, `${fixture.name}: runtime`).toBe(true);
      expect(runtime.issues, `${fixture.name}: issues`).toEqual([]);
    }
  });

  it('rejects every invalid vector with both schema keywords and runtime error codes', () => {
    for (const fixture of vectors.invalid) {
      const keywords = schemaKeywordsOf(fixture.config);
      expect(keywords.size, `${fixture.name}: schema`).toBeGreaterThan(0);
      for (const expected of fixture.expectedCodes ?? []) {
        if (expected === 'if/then') {
          expect(keywords.has('if'), `${fixture.name}: expected if/then`).toBe(true);
        } else {
          expect(keywords.has(expected), `${fixture.name}: expected ${expected}`).toBe(true);
        }
      }

      const runtime = validateDashboardConfig(fixture.config);
      expect(runtime.valid, `${fixture.name}: runtime`).toBe(false);
      const codes = new Set(
        runtime.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.code),
      );
      for (const expected of fixture.expectedRuntimeCodes ?? []) {
        expect(codes.has(expected), `${fixture.name}: expected runtime ${expected}`).toBe(true);
      }
    }
  });

  it('accepts runtimeOnly vectors in JSON Schema but rejects them at runtime', () => {
    for (const fixture of vectors.runtimeOnly) {
      expect(fixture.schemaOutcome, `${fixture.name}: declared schema outcome`).toBe('accept');
      expect(fixture.runtimeOutcome, `${fixture.name}: declared runtime outcome`).toBe('reject');
      expect(validateSchema(fixture.config), `${fixture.name}: schema`).toBe(true);

      const runtime = validateDashboardConfig(fixture.config);
      expect(runtime.valid, `${fixture.name}: runtime`).toBe(false);
      const codes = new Set(
        runtime.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.code),
      );
      for (const expected of fixture.expectedRuntimeCodes ?? []) {
        expect(codes.has(expected), `${fixture.name}: expected runtime ${expected}`).toBe(true);
      }
      expect(
        runtime.issues.every((issue) => issue.path.length > 0),
        `${fixture.name}: every issue has a path`,
      ).toBe(true);
    }
  });

  it('accepts warningOnly vectors with warnings that do not make valid false', () => {
    for (const fixture of vectors.warningOnly) {
      expect(fixture.schemaOutcome).toBe('accept');
      expect(fixture.runtimeOutcome).toBe('accept');
      expect(validateSchema(fixture.config), `${fixture.name}: schema`).toBe(true);

      const runtime = validateDashboardConfig(fixture.config);
      expect(runtime.valid, `${fixture.name}: runtime`).toBe(true);
      expect(runtime.issues.length, `${fixture.name}: warning present`).toBeGreaterThan(0);
      expect(runtime.issues.every((issue) => issue.severity === 'warning')).toBe(true);
      const codes = new Set(runtime.issues.map((issue) => issue.code));
      for (const expected of fixture.expectedRuntimeWarnings ?? []) {
        expect(codes.has(expected), `${fixture.name}: expected warning ${expected}`).toBe(true);
      }
    }
  });

  it('keeps valid and warningOnly vectors valid after default migration', () => {
    for (const fixture of [...vectors.valid, ...vectors.warningOnly]) {
      const migrated = migrateDashboardConfig(fixture.config);
      expect(migrated.config, `${fixture.name}: migration result`).not.toBeNull();
      expect(migrated.valid, `${fixture.name}: migration valid`).toBe(true);
      expect(validateSchema(migrated.config), `${fixture.name}: migrated schema`).toBe(true);
      expect(validateDashboardConfig(migrated.config).valid, `${fixture.name}: migrated runtime`).toBe(true);
      expect(migrated.issues.filter((issue) => issue.severity === 'warning')).toEqual(
        validateDashboardConfig(fixture.config).issues.filter((issue) => issue.severity === 'warning'),
      );
    }
  });
});
