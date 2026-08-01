export type ReportPaging = {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
};

export type PaginatedResult<T> = {
  items: T[];
  meta: {
    total: number;
    page: number;
    pageSize: number;
    pages: number;
  };
};

export function resolvePaging(
  query: { page?: number; pageSize?: number },
  defaultPageSize = 25,
  maxPageSize = 200,
): ReportPaging {
  const page = Math.max(1, Math.trunc(Number(query.page) || 1));
  const pageSize = Math.min(
    maxPageSize,
    Math.max(1, Math.trunc(Number(query.pageSize) || defaultPageSize)),
  );
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function toPaginatedResult<T>(
  items: T[],
  total: number,
  paging: ReportPaging,
): PaginatedResult<T> {
  return {
    items,
    meta: {
      total,
      page: paging.page,
      pageSize: paging.pageSize,
      pages: Math.ceil(total / paging.pageSize) || 1,
    },
  };
}
