'use strict';

const { strict: assert } = require('assert');
const parser = require('../src/aux/parser');

function normalizeNullPrototypeObjects(value) {
  if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      normalizeNullPrototypeObjects(nestedValue),
    ])
  );
}

describe('parser.pathIntoObject', () => {

  it('builds a nested object from a multi-segment path', () => {
    const result = parser.pathIntoObject('a/b/c', 42);
    assert.deepEqual(normalizeNullPrototypeObjects(result), { a: { b: { c: 42 } } });
  });

  it('builds a single-level object from a one-segment path', () => {
    const result = parser.pathIntoObject('key', 'value');
    assert.deepEqual(normalizeNullPrototypeObjects(result), { key: 'value' });
  });

  it('ignores leading and trailing slashes', () => {
    const result = parser.pathIntoObject('/a/b/', true);
    assert.deepEqual(normalizeNullPrototypeObjects(result), { a: { b: true } });
  });

  it('handles data that is an object', () => {
    const data = { x: 1 };
    const result = parser.pathIntoObject('level1/level2', data);
    assert.deepEqual(normalizeNullPrototypeObjects(result), { level1: { level2: { x: 1 } } });
  });

  it('handles data that is null', () => {
    const result = parser.pathIntoObject('a/b', null);
    assert.deepEqual(normalizeNullPrototypeObjects(result), { a: { b: null } });
  });

  it('handles a path with many segments', () => {
    const result = parser.pathIntoObject('a/b/c/d', 'end');
    assert.deepEqual(normalizeNullPrototypeObjects(result), { a: { b: { c: { d: 'end' } } } });
  });

  it('uses null-prototype objects and rejects prototype-polluting path segments', () => {
    const result = parser.pathIntoObject('safe/nested', 'value');

    assert.equal(Object.getPrototypeOf(result), null);
    assert.equal(Object.getPrototypeOf(result.safe), null);
    assert.throws(() => parser.pathIntoObject('__proto__/polluted', true), /Invalid path segment/);
    assert.equal({}.polluted, undefined);
  });
});
