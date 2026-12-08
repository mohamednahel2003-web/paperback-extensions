/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Ported to Paperback 0.9 from Seyden/community-extensions (0.8) */

import {
  CloudflareError,
  PaperbackInterceptor,
  type Request,
  type Response,
} from "@paperback/types";

import { DOMAIN, type ApiCollection } from "./models";

export class AsuraInterceptor extends PaperbackInterceptor {
  override async interceptRequest(request: Request): Promise<Request> {
    return {
      ...request,
      headers: {
        ...request.headers,
        referer: `${DOMAIN}/`,
        origin: DOMAIN,
        "user-agent": await Application.getDefaultUserAgent(),
      },
    };
  }

  override async interceptResponse(
    _request: Request,
    response: Response,
    data: ArrayBuffer,
  ): Promise<ArrayBuffer> {
    if (response.headers?.["cf-mitigated"] === "challenge") {
      throw new CloudflareError({ url: `${DOMAIN}/`, method: "GET" });
    }
    return data;
  }
}

export async function fetchJSON<T>(url: string): Promise<T> {
  const [response, buffer] = await Application.scheduleRequest({ url, method: "GET" });

  if (response.status === 403 || response.status === 503) {
    throw new CloudflareError({ url: `${DOMAIN}/`, method: "GET" });
  }
  if (response.status === 404) {
    throw new Error(`AsuraScans: not found (${url})`);
  }
  if (response.status === 429) {
    throw new Error("AsuraScans: rate limited, please wait a moment and try again.");
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`AsuraScans: request failed with status ${response.status}`);
  }

  try {
    return JSON.parse(Application.arrayBufferToUTF8String(buffer)) as T;
  } catch {
    throw new Error(`AsuraScans: unexpected (non-JSON) response from ${url}`);
  }
}

/** Small query-string builder (Paperback's runtime has no native URLSearchParams). */
export function buildUrl(
  base: string,
  params: Record<string, string | number | string[] | undefined>,
): string {
  const query = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => `${k}=${encodeURIComponent(Array.isArray(v) ? v.join(",") : String(v))}`)
    .join("&");
  return query ? `${base}?${query}` : base;
}

/**
 * Fetches a list endpoint. The API returns `"data": null` (not `[]`) when nothing
 * matches, e.g. a search with no results, so normalise that to an empty list.
 */
export async function fetchCollection<T>(url: string): Promise<ApiCollection<T>> {
  const res = await fetchJSON<Partial<ApiCollection<T>> | null>(url);
  return { ...res, data: Array.isArray(res?.data) ? res.data : [] };
}
