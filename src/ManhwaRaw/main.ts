/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Based on inkdex/madara-extensions (ManhwaRaw), rewritten for manhwa-raw.com's current theme */

import {
  BasicRateLimiter,
  CloudflareError,
  CookieStorageInterceptor,
  DiscoverSectionType,
  PaperbackInterceptor,
  type Chapter,
  type ChapterDetails,
  type Cookie,
  type DiscoverSection,
  type DiscoverSectionItem,
  type ExtensionImpl,
  type Form,
  type PagedResults,
  type Request,
  type Response,
  type SearchQuery,
  type SearchResultItem,
  type SourceManga,
  type UpdateManager,
} from "@paperback/types";
import * as cheerio from "cheerio";

import {
  applyHomeRows,
  SourceSettingsForm,
  styleItems,
  tagRowItems,
  type HomeRow,
  byRelevance,
  withAltTitles,
  skipFilteredUpdates,
} from "../shared/settings";

type ManhwaRawSearchMetadata = { genre?: string };

/** The site's main genres (it has no genre list page; slugs from its /manga-genre/ links). */
const GENRES = [
  ["action", "Action"],
  ["adventure", "Adventure"],
  ["comedy", "Comedy"],
  ["drama", "Drama"],
  ["ecchi", "Ecchi"],
  ["fantasy", "Fantasy"],
  ["magic", "Magic"],
  ["martial-arts", "Martial Arts"],
  ["mature", "Mature"],
  ["regression", "Regression"],
  ["romance", "Romance"],
  ["seinen", "Seinen"],
  ["shounen", "Shounen"],
  ["slice-of-life", "Slice of Life"],
  ["supernatural", "Supernatural"],
  ["another-world", "Another World"],
].map(([id, title]) => ({ id: id!, title: title! }));
import { DOMAIN, hasNextPage, parseCards, parseChapters, parseMangaDetails } from "./parsers";
import type pbconfig from "./pbconfig";

type Metadata = { page?: number };

/**
 * Cloudflare ties its clearance cookie to the browser's user agent. Requests must send
 * the same UA as the in-app verification window, or every request is challenged again
 * and the app keeps asking to verify (the loop seen in 2.0.0).
 */
async function bypassRequest(): Promise<Request> {
  return {
    url: `${DOMAIN}/`,
    method: "GET",
    headers: {
      referer: `${DOMAIN}/`,
      "user-agent": await Application.getDefaultUserAgent(),
    },
  };
}

function isChallenge(response: Response, data: ArrayBuffer): boolean {
  if (response.headers?.["cf-mitigated"] === "challenge") return true;
  if (response.headers?.["Cf-Mitigated"] === "challenge") return true;
  if (response.status !== 403 && response.status !== 503) return false;
  const body = Application.arrayBufferToUTF8String(data);
  return body.includes("challenge-platform") || body.includes("<title>Just a moment");
}

class ManhwaRawInterceptor extends PaperbackInterceptor {
  override async interceptRequest(request: Request): Promise<Request> {
    return {
      ...request,
      headers: {
        ...request.headers,
        referer: `${DOMAIN}/`,
        "user-agent": await Application.getDefaultUserAgent(),
      },
    };
  }

  override async interceptResponse(
    _request: Request,
    response: Response,
    data: ArrayBuffer,
  ): Promise<ArrayBuffer> {
    if (isChallenge(response, data)) {
      throw new CloudflareError(await bypassRequest(), "Verify you are human to continue.");
    }
    return data;
  }
}

export class ManhwaRawExtension implements ExtensionImpl<typeof pbconfig> {
  // Gentle rate: the site sits behind Cloudflare and challenges bursts of requests.
  globalRateLimiter = new BasicRateLimiter("ratelimiter", {
    numberOfRequests: 3,
    bufferInterval: 1,
    ignoreImages: true,
  });
  cookieStorageInterceptor = new CookieStorageInterceptor({ storage: "stateManager" });
  interceptor = new ManhwaRawInterceptor("main");

  /** The search form's anti-spam token (a plain hidden field on every page). */
  private searchToken?: string;

  async initialise(): Promise<void> {
    this.cookieStorageInterceptor.registerInterceptor();
    this.globalRateLimiter.registerInterceptor();
    this.interceptor.registerInterceptor();
  }

  async saveCloudflareBypassCookies(cookies: Cookie[]): Promise<void> {
    // Keep every cookie from the verification window (cf_clearance, __cf_bm and the
    // site's own challenge cookie), so the pass carries over to the extension's requests.
    for (const cookie of cookies) {
      this.cookieStorageInterceptor.setCookie(cookie);
    }
  }

  // ---- Discover ----

  private allRows(): HomeRow[] {
    return [
      { id: "latest", title: "Latest Updates", type: DiscoverSectionType.chapterUpdates },
      { id: "completed", title: "Completed", type: DiscoverSectionType.simpleCarousel },
      { id: "genres", title: "Genres", type: DiscoverSectionType.genres },
    ];
  }

  /** A genre or tag listing page: /manga-genre/<slug>/ or /manga-tag/<slug>/. */
  private async listing(path: string, page: number): Promise<PagedResults<SearchResultItem>> {
    const $ = await this.load(`${DOMAIN}/${path}/${page > 1 ? `page/${page}/` : ""}`, [404]);
    if (!$) return { items: [] };
    return {
      items: parseCards($).map(({ mangaId, imageUrl, title, subtitle }) => ({
        mangaId,
        imageUrl,
        title,
        subtitle,
      })),
      metadata: hasNextPage($, page) ? { page: page + 1 } : undefined,
    };
  }

  async getDiscoverSections(): Promise<DiscoverSection[]> {
    return applyHomeRows(this.allRows());
  }

  /** Skips library titles that match the Updates settings (no requests needed). */
  async processTitlesForUpdates(updateManager: UpdateManager): Promise<void> {
    await skipFilteredUpdates(updateManager);
  }

  async getSettingsForm(): Promise<Form> {
    return new SourceSettingsForm({
      updates: "chapters",
      rows: this.allRows(),
      ratingLabel: "Show rating",
    });
  }

  async getDiscoverSectionItems(
    section: DiscoverSection,
    metadata: Metadata | undefined,
  ): Promise<PagedResults<DiscoverSectionItem>> {
    return styleItems(section, await this.loadSectionItems(section, metadata));
  }

  private async loadSectionItems(
    section: DiscoverSection,
    metadata: Metadata | undefined,
  ): Promise<PagedResults<DiscoverSectionItem>> {
    const page = metadata?.page ?? 1;
    if (section.id === "genres") {
      return tagRowItems(GENRES, (genre): ManhwaRawSearchMetadata => ({ genre }));
    }
    if (section.id === "completed") {
      const res = await this.listing("manga-tag/fin", page);
      return {
        items: res.items.map((i): DiscoverSectionItem => ({
          type: "simpleCarouselItem",
          mangaId: i.mangaId,
          imageUrl: i.imageUrl,
          title: i.title,
          subtitle: i.subtitle,
        })),
        metadata: res.metadata,
      };
    }
    const $ = await this.load(page > 1 ? `${DOMAIN}/page/${page}/` : `${DOMAIN}/`);
    this.rememberToken($);

    const items: DiscoverSectionItem[] = parseCards($).map((c) =>
      c.latestChapterId
        ? {
            type: "chapterUpdatesCarouselItem",
            mangaId: c.mangaId,
            chapterId: c.latestChapterId,
            imageUrl: c.imageUrl,
            title: c.title,
            subtitle: c.subtitle,
          }
        : {
            type: "simpleCarouselItem",
            mangaId: c.mangaId,
            imageUrl: c.imageUrl,
            title: c.title,
            subtitle: c.subtitle,
          },
    );
    return { items, metadata: hasNextPage($, page) ? { page: page + 1 } : undefined };
  }

  // ---- Search ----

  async getSearchResults(
    query: SearchQuery<ManhwaRawSearchMetadata>,
    metadata: Metadata | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const results = await this.searchPage(query, metadata);
    return { ...results, items: byRelevance(query.title, results.items) };
  }

  private async searchPage(
    query: SearchQuery<ManhwaRawSearchMetadata>,
    metadata: Metadata | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const page = metadata?.page ?? 1;
    const title = (query.title ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();

    // Opened from the Genres row.
    if (!title && query.metadata?.genre) {
      return this.listing(`manga-genre/${query.metadata.genre}`, page);
    }

    // An empty search just browses the latest updates.
    if (!title) {
      const $ = await this.load(page > 1 ? `${DOMAIN}/page/${page}/` : `${DOMAIN}/`);
      this.rememberToken($);
      return {
        items: parseCards($).map(({ mangaId, imageUrl, title, subtitle }) => ({
          mangaId,
          imageUrl,
          title,
          subtitle,
        })),
        metadata: hasNextPage($, page) ? { page: page + 1 } : undefined,
      };
    }

    let $: cheerio.CheerioAPI | undefined;
    for (let attempt = 0; attempt < 2 && !$; attempt++) {
      const token = await this.getSearchToken(attempt > 0);
      const url =
        page > 1
          ? `${DOMAIN}/search/${encodeURIComponent(token)}/${encodeURIComponent(title)}/page/${page}/`
          : `${DOMAIN}/search/?mbk_q=${encodeURIComponent(title)}&mbk_token=${encodeURIComponent(token)}&mbk_hp=`;
      // 410 = stale token; refresh it once and retry.
      $ = await this.load(url, [404, 410]);
    }
    if (!$) return { items: [] };

    return {
      items: parseCards($).map(({ mangaId, imageUrl, title, subtitle }) => ({
        mangaId,
        imageUrl,
        title,
        subtitle,
      })),
      metadata: hasNextPage($, page) ? { page: page + 1 } : undefined,
    };
  }

  // ---- Manga ----

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    return withAltTitles(await this.loadMangaDetails(mangaId));
  }

  private async loadMangaDetails(mangaId: string): Promise<SourceManga> {
    return parseMangaDetails(await this.load(`${DOMAIN}/manga/${mangaId}/`), mangaId);
  }

  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    const $ = await this.load(`${DOMAIN}/manga/${sourceManga.mangaId}/`);
    return parseChapters($, sourceManga);
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const url = `${DOMAIN}/manga/${chapter.sourceManga.mangaId}/${chapter.chapterId}/`;
    const $ = await this.load(url);

    // Plain pages, in case the site ever serves unprotected images again.
    const pages = $("div.page-break img, .reading-content img")
      .toArray()
      .map((img) => ($(img).attr("data-src") ?? $(img).attr("src") ?? "").trim())
      .filter((src) => /^https?:\/\//.test(src) && !/\/(logo|ads?|banner)/i.test(src));

    if (pages.length > 1) {
      return { id: chapter.chapterId, mangaId: chapter.sourceManga.mangaId, pages };
    }
    throw new Error(
      "ManhwaRaw encrypts chapter images in the page, so they can't be loaded in Paperback. " +
        `Read it here: ${url}`,
    );
  }

  // ---- Helpers ----

  private rememberToken($: cheerio.CheerioAPI): void {
    const token = $('input[name="mbk_token"]').attr("value");
    if (token) this.searchToken = token;
  }

  private async getSearchToken(refresh: boolean): Promise<string> {
    if (!this.searchToken || refresh) this.rememberToken(await this.load(`${DOMAIN}/`));
    if (!this.searchToken) throw new Error("ManhwaRaw: search is unavailable right now");
    return this.searchToken;
  }

  private async load(url: string): Promise<cheerio.CheerioAPI>;
  private async load(url: string, softFail: number[]): Promise<cheerio.CheerioAPI | undefined>;
  private async load(
    url: string,
    softFail: number[] = [],
  ): Promise<cheerio.CheerioAPI | undefined> {
    const [response, buffer] = await Application.scheduleRequest({ url, method: "GET" });
    if (isChallenge(response, buffer)) {
      throw new CloudflareError(await bypassRequest(), "Verify you are human to continue.");
    }
    // A 403 without a challenge is a hard block on that URL; asking to verify again
    // would only loop, so report it as a normal error.
    if (softFail.includes(response.status)) return undefined;
    if (response.status >= 400) {
      throw new Error(`ManhwaRaw: request failed with status ${response.status}`);
    }
    return cheerio.load(Application.arrayBufferToUTF8String(buffer));
  }
}

export const ManhwaRaw = new ManhwaRawExtension();
