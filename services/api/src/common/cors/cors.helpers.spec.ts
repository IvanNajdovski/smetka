import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA } from '@nestjs/common/constants.js';
import { describe, expect, it } from 'vitest';

import { PublicModule } from '../../public.module.js';
import { corsOrigins, DEFAULT_CORS_ORIGINS, PUBLIC_CORS_METHODS } from './cors.helpers.js';

describe('corsOrigins', () => {
  it('defaults to the site when unset or blank', () => {
    expect(corsOrigins(undefined)).toEqual(DEFAULT_CORS_ORIGINS);
    expect(corsOrigins(' , ')).toEqual(DEFAULT_CORS_ORIGINS);
  });

  it('reads a comma-separated list, trimmed, without trailing slashes', () => {
    expect(corsOrigins(' https://smetka.mk/ ,http://localhost:3000')).toEqual([
      'https://smetka.mk',
      'http://localhost:3000',
    ]);
  });
});

// www.smetka.mk calls the API cross-origin, so a method missing from the list
// fails there only: saved-list edits (PATCH) were lost that way
describe('PUBLIC_CORS_METHODS', () => {
  it('allows every method the public API has a route for', () => {
    const modules: unknown[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, PublicModule);
    const used = new Set<string>();
    for (const module of modules) {
      if (typeof module !== 'function') continue;
      for (const controller of Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) ?? []) {
        for (const name of Object.getOwnPropertyNames(controller.prototype)) {
          const method = Reflect.getMetadata(METHOD_METADATA, controller.prototype[name]);
          if (method !== undefined) used.add(RequestMethod[method]);
        }
      }
    }
    expect([...used]).toEqual(expect.arrayContaining(['GET', 'POST', 'PATCH', 'DELETE']));
    expect([...used].filter((method) => !PUBLIC_CORS_METHODS.includes(method))).toEqual([]);
  });
});
