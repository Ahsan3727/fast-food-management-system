import { describe, it, expect } from 'vitest';
import { unwrapList } from './unwrap';

describe('unwrapList', () => {
  it('returns arrays as-is', () => {
    expect(unwrapList([{ id: 1 }, { id: 2 }])).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('unwraps common API envelope keys (.items, .data, .orders, .users, .categories)', () => {
    expect(unwrapList({ items: ['a'], total: 1 })).toEqual(['a']);
    expect(unwrapList({ data: ['b'] })).toEqual(['b']);
    expect(unwrapList({ orders: [{ _id: 'o1' }] })).toEqual([{ _id: 'o1' }]);
    expect(unwrapList({ users: [{ _id: 'u1' }] })).toEqual([{ _id: 'u1' }]);
    expect(unwrapList({ categories: [{ _id: 'c1' }] })).toEqual([{ _id: 'c1' }]);
  });

  it('falls back to empty array for nullish or unrecognized payloads', () => {
    expect(unwrapList(null)).toEqual([]);
    expect(unwrapList(undefined)).toEqual([]);
    expect(unwrapList({})).toEqual([]);
    expect(unwrapList('not-an-array')).toEqual([]);
  });
});
