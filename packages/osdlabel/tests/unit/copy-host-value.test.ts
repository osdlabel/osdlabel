import { describe, expect, it } from 'vitest';
import { copyAnnotation, copyHostValue } from '../../src/copy-host-value.js';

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

  it('leaves an object without a prototype without one, at every depth', () => {
    const inner = Object.assign(Object.create(null) as object, { constructor: 1 });
    const value = Object.assign(Object.create(null) as { inner: object }, { inner });
    const copy = copyHostValue(value);
    expect(Object.getPrototypeOf(copy)).toBeNull();
    expect(Object.getPrototypeOf(copy.inner)).toBeNull();
    expect(copy.inner).not.toBe(inner);
    expect(Object.keys(copy.inner)).toEqual(['constructor']);
  });

  it('copies what is held twice once', () => {
    const shared = { x: 1 };
    const copy = copyHostValue({ a: shared, b: [shared], c: new Map([['k', shared]]) });
    expect(copy.a).not.toBe(shared);
    expect(copy.b[0]).toBe(copy.a);
    expect(copy.c.get('k')).toBe(copy.a);
  });

  it.each<[string, (self: Record<string, unknown>) => unknown]>([
    ['directly', (self) => self],
    ['in an array', (self) => [self]],
    ['in a Map', (self) => new Map([['k', self]])],
    ['in a Set', (self) => new Set([self])],
    ['further down', (self) => ({ a: { b: self } })],
  ])('refuses what holds itself: %s', (_name, hold) => {
    const value: Record<string, unknown> = {};
    value['held'] = hold(value);
    expect(() => copyHostValue(value)).toThrow(/reference to itself/);
    expect(() => copyAnnotation(value)).toThrow(/reference to itself/);
  });
});
