export interface FetchResult<T> {
  data: T | null;
  error: string | null;
}

export async function fetchDataFile<T>(filename: string): Promise<FetchResult<T>> {
  const base = import.meta.env.BASE_URL ?? "/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  const url = `${normalizedBase}data/${filename}`;

  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return {
        data: null,
        error: `HTTP ${response.status} loading ${filename}`,
      };
    }
    const payload = (await response.json()) as T;
    return { data: payload, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown fetch error";
    return {
      data: null,
      error: `Failed to load ${filename}: ${message}`,
    };
  }
}
