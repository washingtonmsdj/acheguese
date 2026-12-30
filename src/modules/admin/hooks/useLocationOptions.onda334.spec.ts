import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, type ReactNode } from 'react';

const { findChildrenMock } = vi.hoisted(() => ({ findChildrenMock: vi.fn() }));
vi.mock('@/core/location/repositories/createLocationRepository', () => ({
  createLocationRepository: () => ({ findChildren: findChildrenMock }),
}));

import { useDistricts } from './useLocationOptions';

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(
    QueryClientProvider,
    { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
    children,
  );

const loc = (id: string) => ({ id, name: id, slug: id });

beforeEach(() => findChildrenMock.mockReset());

describe('useDistricts completo (onda 334A)', () => {
  it('busca todas as páginas, sem truncar em 500', async () => {
    findChildrenMock.mockImplementation(
      async (_city: string, opts?: { page: number; page_size: number }) => {
        if (!opts) return { locations: [], total_count: 0 };
        const total = 501;
        const start = (opts.page - 1) * opts.page_size;
        const count = Math.max(0, Math.min(opts.page_size, total - start));
        return {
          locations: Array.from({ length: count }, (_, i) => loc(`d${start + i}`)),
          total_count: total,
        };
      },
    );
    const { result } = renderHook(() => useDistricts('c1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(501);
    expect(findChildrenMock.mock.calls.length).toBeGreaterThan(1);
  });

  it('página incompleta frente ao total é erro, não lista parcial', async () => {
    findChildrenMock.mockResolvedValue({ locations: [], total_count: 10 });
    const { result } = renderHook(() => useDistricts('c1'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
