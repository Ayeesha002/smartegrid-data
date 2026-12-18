export interface BoundedPage<T> {
  data: T[];
  limit: number;
  count?: number;
}

export interface HistoricalPaginationOptions {
  pageSize?: number;
  maxPages?: number;
  maxReadings?: number;
}

export const DEFAULT_HISTORICAL_PAGE_SIZE = 1000;
export const DEFAULT_HISTORICAL_MAX_PAGES = 16;
export const DEFAULT_HISTORICAL_MAX_READINGS = DEFAULT_HISTORICAL_PAGE_SIZE * DEFAULT_HISTORICAL_MAX_PAGES;

/**
 * Collect pages without treating a safety-limit hit as a complete response.
 * The caller remains responsible for choosing a bounded query window.
 */
export async function collectBoundedPages<T>(
  fetchPage: (offset: number, limit: number) => Promise<BoundedPage<T>>,
  options: HistoricalPaginationOptions = {},
): Promise<T[]> {
  const readings: T[] = [];
  const limit = options.pageSize ?? DEFAULT_HISTORICAL_PAGE_SIZE;
  const maxPages = options.maxPages ?? DEFAULT_HISTORICAL_MAX_PAGES;
  const maxReadings = options.maxReadings ?? DEFAULT_HISTORICAL_MAX_READINGS;
  let offset = 0;

  for (let pageNumber = 0; pageNumber < maxPages; pageNumber += 1) {
    const page = await fetchPage(offset, limit);
    readings.push(...page.data);

    if (readings.length > maxReadings) {
      throw new Error("Historical reading pagination exceeded the configured reading limit");
    }
    if (page.count !== undefined && page.count !== page.data.length) {
      throw new Error("Historical reading pagination has an inconsistent response count");
    }
    if (page.data.length < page.limit) {
      return readings;
    }
    offset += page.limit;
  }

  throw new Error("Historical reading pagination is incomplete at the configured page limit");
}
