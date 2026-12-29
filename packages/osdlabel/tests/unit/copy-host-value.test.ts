import { describe, expect, it } from 'vitest';
import { copyAnnotation, copyHostValue, compareHostValue } from '../../src/copy-host-value.js';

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

describe('compareHostValue', () => {
  const value = () => ({
    a: [1, { b: 'text' }],
    map: new Map([['k', { x: 1 }]]),
    set: new Set([1, 2]),
    none: undefined,
  });

  it('compares by value, at every depth, whatever the order of the keys', () => {
    expect(compareHostValue(value(), value())).toBe('equal');
    expect(compareHostValue(copyHostValue(value()), value())).toBe('equal');
    expect(compareHostValue({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe('equal');
    expect(compareHostValue(NaN, NaN)).toBe('equal');
  });

  it.each<[string, (v: ReturnType<typeof value>) => void]>([
    ['a nested value', (v) => void ((v.a[1] as { b: string }).b = 'other')],
    ['a longer array', (v) => void v.a.push(2)],
    ['a hole in an array', (v) => void delete v.a[0]],
    ['a missing key', (v) => void delete (v as Partial<typeof v>).none],
    ['a value under a symbol', (v) => void Object.assign(v, { [Symbol.for('mark')]: 1 })],
    ['a value in a Map', (v) => void v.map.set('k', { x: 2 })],
    ['the order of a Set', (v) => void (v.set = new Set([2, 1]))],
    ['another kind of object', (v) => void Object.assign(v, { a: { 0: 1, 1: { b: 'text' } } })],
    ['the lack of a prototype', (v) => void Object.setPrototypeOf(v, null)],
  ])('tells apart %s', (_name, change) => {
    const other = value();
    change(other);
    expect(compareHostValue(value(), other)).toBe('different');
    expect(compareHostValue(other, value())).toBe('different');
  });

  it('tells apart two values under one symbol, which the copy takes too', () => {
    const mark = Symbol('mark');
    const source = { [mark]: { x: 1 } };
    const copy = copyHostValue(source);
    expect(copy[mark]).toEqual({ x: 1 });
    expect(copy[mark]).not.toBe(source[mark]);
    source[mark].x = 2;
    expect(compareHostValue(copy, source)).toBe('different');
  });

  it.each<[string, () => unknown]>([
    ['a Date', () => new Date(0)],
    ['a class instance', () => new (class Host {})()],
    ['a typed array', () => new Uint8Array(2)],
    ['a function', () => () => undefined],
  ])('cannot say of %s, which is not copied, whether it changed', (_name, make) => {
    const held = make();
    expect(compareHostValue({ a: [held] }, { a: [held] })).toBe('unknown');
    expect(compareHostValue({ a: [held] }, { a: [make()] })).toBe('different');
    // A difference elsewhere is one all the same.
    expect(compareHostValue({ a: held, b: 1 }, { a: held, b: 2 })).toBe('different');
  });

  it('compares what is held twice once', () => {
    // Without a memo, as many comparisons as there are ways down: 2 ** 40.
    // So the graph counts its reads, and a regression fails instead of hanging.
    let reads = 0;
    const graph = () => {
      let node: object = { end: true };
      for (let i = 0; i < 40; i++) {
        const child = node;
        node = {
          get left() {
            if (++reads > 1000) throw new Error('compared more than once');
            return child;
          },
          right: child,
        };
      }
      return node;
    };
    expect(compareHostValue(graph(), graph())).toBe('equal');
    expect(compareHostValue(copyHostValue(graph()), graph())).toBe('equal');
  });

  it('ends for a value that holds itself', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(compareHostValue({ self: { self: {} } }, cyclic)).toBe('different');
  });
});
