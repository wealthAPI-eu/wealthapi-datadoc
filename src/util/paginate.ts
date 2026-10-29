export const DEFAULT_PAGE_SIZE = 500;

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function pageOf<T>(items: T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function pageFooter(total: number, page: number, pageSize: number): string {
  const pages = pageCount(total, pageSize);
  const first = Math.min((page - 1) * pageSize + 1, total);
  const last = Math.min(page * pageSize, total);
  const range = `Rows ${first}-${last} of ${total} (page ${page} of ${pages}).`;
  if (page >= pages) return range;
  return `${range} Call again with page=${page + 1} for the next rows.`;
}
