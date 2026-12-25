import { describe, expect, it } from 'vitest';
import { copyHostValue } from '../../src/copy-host-value.js';

describe('copyHostValue', () => {
  it('copies objects and arrays at every depth, and changes nothing in them', () => {
    const value = { a: [{ x: 1 }, null, undefined], b: { c: { d: 'text' } } };
    const copy = copyHostValue(value);
    expect(copy).toEqual(value);
    expect(copy).not.toBe(value);
    expect(copy.a).not.toBe(value.a);
    expect(copy.a[0]).not.toBe(value.a[0]);
    expect(copy.b.c).not.toBe(value.b.c);
  });

  it('gives a mutable copy of a frozen value', () => {
    const copy = copyHostValue(Object.freeze({ list: Object.freeze([Object.freeze({ x: 1 })]) }));
    expect(Object.isFrozen(copy)).toBe(false);
    expect(Object.isFrozen(copy.list)).toBe(false);
    expect(Object.isFrozen(copy.list[0])).toBe(false);
  });

  it('copies Maps and Sets, which Immer would freeze', () => {
    const value = { map: new Map([['k', { x: 1 }]]), set: new Set([{ y: 2 }]) };
    const copy = copyHostValue(value);
    expect(copy).toEqual(value);
    expect(copy.map).not.toBe(value.map);
    expect(copy.map.get('k')).not.toBe(value.map.get('k'));
    expect(copy.set).not.toBe(value.set);
  });

  it('passes on what no store writes into: dates and class instances', () => {
    class Host {
      readonly x = 1;
    }
    const value = { date: new Date(0), host: new Host() };
    const copy = copyHostValue(value);
    expect(copy.date).toBe(value.date);
    expect(copy.host).toBe(value.host);
  });

  it('keeps an own `__proto__` key as data', () => {
    const value = JSON.parse('{"__proto__": {"polluted": true}}') as object;
    const copy = copyHostValue(value);
    expect(Object.keys(copy)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
  });
});
