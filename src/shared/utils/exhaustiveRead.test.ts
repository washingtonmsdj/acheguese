import { describe, expect, it, vi } from 'vitest';
import {
  chunkIds,
  EXHAUSTIVE_READ_PAGE_SIZE,
  fetchAllQueryRows,
  fetchAllRows,
  fetchAllRowsInChunks,
} from './exhaustiveRead';

describe('exhaustiveRead', () => {
  it('pagina ate esgotar, incluindo pagina cheia seguida de vazia', async () => {
    const total = EXHAUSTIVE_READ_PAGE_SIZE * 2;
    const buildPage = vi.fn(async (from: number, to: number) => ({
      data: Array.from({ length: Math.max(0, Math.min(to + 1, total) - from) }, (_, i) => from + i),
      error: null,
    }));

    const { data, error } = await fetchAllRows(buildPage);

    expect(error).toBeNull();
    expect(data).toHaveLength(total);
    expect(buildPage).toHaveBeenCalledTimes(3);
    expect(buildPage).toHaveBeenLastCalledWith(total, total + EXHAUSTIVE_READ_PAGE_SIZE - 1);
  });

  it('erro em pagina posterior nao devolve lista parcial', async () => {
    const buildPage = vi.fn(async (from: number) =>
      from === 0
        ? { data: Array.from({ length: EXHAUSTIVE_READ_PAGE_SIZE }, (_, i) => i), error: null }
        : { data: null, error: { message: 'boom' } },
    );

    const { data, error } = await fetchAllRows(buildPage);

    expect(data).toBeNull();
    expect(error?.message).toBe('boom');
  });

  it('fatia ids em lotes e pagina cada lote', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`);
    const buildPage = vi.fn(async (chunk: string[], from: number, to: number) => ({
      data: chunk.slice(from, to + 1),
      error: null,
    }));

    const { data, error } = await fetchAllRowsInChunks(ids, buildPage);

    expect(error).toBeNull();
    expect(data).toEqual(ids);
    expect(buildPage.mock.calls.map(([chunk]) => chunk.length)).toEqual([100, 100, 50]);
  });

  it('fetchAllQueryRows remonta o builder a cada pagina', async () => {
    const total = EXHAUSTIVE_READ_PAGE_SIZE + 5;
    const buildQuery = vi.fn(() => ({
      range: async (from: number, to: number) => ({
        data: Array.from(
          { length: Math.max(0, Math.min(to + 1, total) - from) },
          (_, i) => from + i,
        ),
        error: null,
      }),
    }));

    const { data, error } = await fetchAllQueryRows(buildQuery);

    expect(error).toBeNull();
    expect(data).toHaveLength(total);
    expect(buildQuery).toHaveBeenCalledTimes(2);
  });

  it('fetchAllQueryRows nao devolve parcial em erro posterior', async () => {
    let calls = 0;
    const buildQuery = () => ({
      range: async () => {
        calls += 1;
        return calls === 1
          ? {
              data: Array.from({ length: EXHAUSTIVE_READ_PAGE_SIZE }, (_, i) => i),
              error: null,
            }
          : { data: null, error: { message: 'boom' } };
      },
    });

    const { data, error } = await fetchAllQueryRows(buildQuery);

    expect(data).toBeNull();
    expect(error?.message).toBe('boom');
  });

  it('chunkIds nao perde nem duplica', () => {
    expect(chunkIds([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(chunkIds([], 2)).toEqual([]);
  });
});
