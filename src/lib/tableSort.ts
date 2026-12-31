import { useCallback, useMemo, useState } from "react";

export type SortDirection = "NONE" | "ASC" | "DESC";
export type SortValue = string | number | boolean | null | undefined;

export interface SortState<K extends string> {
  key: K | null;
  direction: SortDirection;
}

export function compareSortValues(a: SortValue, b: SortValue): number {
  const emptyA = a === null || a === undefined || a === "";
  const emptyB = b === null || b === undefined || b === "";
  if (emptyA && emptyB) return 0;
  if (emptyA) return 1;
  if (emptyB) return -1;

  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (typeof a === "boolean" && typeof b === "boolean") {
    return Number(a) - Number(b);
  }
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

export function timestampSortValue(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

export function sortByAccessor<T>(
  items: readonly T[],
  accessor: (item: T) => SortValue,
  direction: SortDirection,
): T[] {
  if (direction === "NONE") return [...items];
  const factor = direction === "ASC" ? 1 : -1;
  return items
    .map((item, idx) => ({ item, idx, val: accessor(item) }))
    .sort((x, y) => {
      const emptyX = x.val === null || x.val === undefined || x.val === "";
      const emptyY = y.val === null || y.val === undefined || y.val === "";
      if (emptyX && emptyY) return x.idx - y.idx;
      if (emptyX) return 1;
      if (emptyY) return -1;
      const cmp = compareSortValues(x.val, y.val);
      if (cmp !== 0) return cmp * factor;
      return x.idx - y.idx;
    })
    .map((entry) => entry.item);
}

export function nextSortState<K extends string>(prev: SortState<K>, key: K): SortState<K> {
  if (prev.key !== key || prev.direction === "NONE") {
    return { key, direction: "ASC" };
  }
  if (prev.direction === "ASC") {
    return { key, direction: "DESC" };
  }
  return { key: null, direction: "NONE" };
}

export function useTableSort<T, K extends string>(
  items: readonly T[],
  accessors: Partial<Record<K, (item: T) => SortValue>>,
  initial: SortState<K> = { key: null, direction: "NONE" },
) {
  const [sort, setSort] = useState<SortState<K>>(initial);

  const toggleSort = useCallback((key: K) => {
    setSort((prev) => nextSortState(prev, key));
  }, []);

  const sorted = useMemo(() => {
    if (!sort.key || sort.direction === "NONE") return [...items];
    const accessor = accessors[sort.key];
    if (!accessor) return [...items];
    return sortByAccessor(items, accessor, sort.direction);
  }, [items, accessors, sort]);

  const headerSortProps = useCallback(
    (key: string) => {
      const typedKey = key as K;
      const sortable = !!accessors[typedKey];
      if (!sortable) {
        return {
          isSortable: false as const,
          isSortHeader: false as const,
          sortDirection: "NONE" as SortDirection,
          onClick: undefined,
        };
      }
      const active = sort.key === typedKey && sort.direction !== "NONE";
      return {
        isSortable: true as const,
        isSortHeader: active,
        sortDirection: active ? sort.direction : ("NONE" as SortDirection),
        onClick: () => toggleSort(typedKey),
      };
    },
    [accessors, sort, toggleSort],
  );

  return { sorted, sort, toggleSort, headerSortProps };
}

export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): { pageItems: T[]; page: number; totalPages: number } {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeSize;
  return {
    pageItems: items.slice(start, start + safeSize),
    page: safePage,
    totalPages,
  };
}

export function useTablePagination<T>(items: readonly T[], defaultPageSize = 50) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const { pageItems, page: clampedPage } = useMemo(
    () => paginateItems(items, page, pageSize),
    [items, page, pageSize],
  );

  const onPaginationChange = useCallback(
    ({ page: nextPage, pageSize: nextSize }: { page: number; pageSize: number }) => {
      setPageSize(nextSize);
      setPage(nextSize !== pageSize ? 1 : nextPage);
    },
    [pageSize],
  );

  return {
    pageItems,
    page: clampedPage,
    pageSize,
    totalItems: items.length,
    onPaginationChange,
  };
}
