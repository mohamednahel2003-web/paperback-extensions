/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Based on inkdex/madara-extensions (MadaraDex), rewritten for the madaradex-reader theme */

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
  type SortingOption,
  type SourceManga,
  type UpdateManager,
  type Tag,
} from "@paperback/types";
import * as cheerio from "cheerio";

import {
  applyHomeRows,
  tagRowItems,
  type HomeRow,
  SourceSettingsForm,
  subtitleWith,
  withDefaultSort,
  styleItems,
  byRelevance,
  withAltTitles,
  skipFilteredUpdates,
} from "../shared/settings";
import { MadaraDexSearchForm, TYPES, type MadaraDexSearchMetadata } from "./forms";
import {
  DOMAIN,
  hasNextPage,
  parseCards,
  parseChapterPage,
  parseGenres,
  parseMangaDetails,
  toChapters,
  type RawChapter,
} from "./parsers";
import type pbconfig from "./pbconfig";

type Metadata = { page?: number };

const MAX_CHAPTER_PAGES = 100; // 80 chapters per page -> up to 8000 chapters

class MadaraDexInterceptor extends PaperbackInterceptor {
  override async interceptRequest(request: Request): Promise<Request> {
    return {
      ...request,
      headers: {
        ...request.headers,
        referer: `${DOMAIN}/`,
        // The site has historically allowed this UA for Paperback (see inkdex/madara-extensions).
        "user-agent": "Paperback-iOS",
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

const SORTING_OPTIONS: SortingOption[] = [
  { id: "latest", label: "Latest update" },
  { id: "new", label: "Newest titles" },
  { id: "popular_day", label: "Popular today" },
  { id: "popular", label: "Popular this week" },
  { id: "popular_month", label: "Popular this month" },
  { id: "views", label: "Most viewed" },
  { id: "rating", label: "Highest rated" },
  { id: "az", label: "Title A to Z" },
  { id: "za", label: "Title Z to A" },
];

export class MadaraDexExtension implements ExtensionImpl<typeof pbconfig> {
  globalRateLimiter = new BasicRateLimiter("ratelimiter", {
    numberOfRequests: 3,
    bufferInterval: 1,
    ignoreImages: true,
  });
  cookieStorageInterceptor = new CookieStorageInterceptor({ storage: "stateManager" });
  interceptor = new MadaraDexInterceptor("main");

  async initialise(): Promise<void> {
    this.cookieStorageInterceptor.registerInterceptor();
    this.globalRateLimiter.registerInterceptor();
    this.interceptor.registerInterceptor();
  }

  async saveCloudflareBypassCookies(cookies: Cookie[]): Promise<void> {
    for (const cookie of cookies) {
      if (cookie.name.startsWith("cf") || cookie.name.startsWith("__cf")) {
        this.cookieStorageInterceptor.setCookie(cookie);
      }
    }
  }

  // ---- Discover ----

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
      ratingLabel: "Show rating / views",
      sorting: SORTING_OPTIONS,
    });
  }

  private allRows(): HomeRow[] {
    const extra = { type: DiscoverSectionType.simpleCarousel, hiddenByDefault: true };
    return [
      { id: "popular_day", title: "Popular Today", type: DiscoverSectionType.featured },
      { id: "latest", title: "Latest Updates", type: DiscoverSectionType.chapterUpdates },
      { id: "popular", title: "Popular This Week", type: DiscoverSectionType.prominentCarousel },
      { id: "new", title: "New Series", type: DiscoverSectionType.simpleCarousel },
      { id: "rating", title: "Highest Rated", type: DiscoverSectionType.simpleCarousel },
      { id: "status_on-going", title: "Ongoing", type: DiscoverSectionType.simpleCarousel },
      { id: "status_end", title: "Completed", type: DiscoverSectionType.simpleCarousel },
      { id: "status_on-hold", title: "On Hiatus", type: DiscoverSectionType.simpleCarousel },
      { id: "genres", title: "Genres", type: DiscoverSectionType.genres },
      { id: "types", title: "Manga, Manhwa & Manhua", type: DiscoverSectionType.genres },
      { id: "popular_month", title: "Popular This Month", ...extra },
      { id: "views", title: "Most Viewed", ...extra },
      { id: "nsfw_uncensored", title: "Uncensored", ...extra },
      { id: "status_canceled", title: "Cancelled", ...extra },
    ];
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
    if (section.id === "genres") {
      return tagRowItems(await this.fetchGenres(), (id): MadaraDexSearchMetadata => ({
        genres: { [id]: "included" },
      }));
    }
    if (section.id === "types") {
      return tagRowItems(TYPES, (id): MadaraDexSearchMetadata => ({ type: [id] }));
    }

    const page = metadata?.page ?? 1;
    // "status_end" -> the index filtered by status, newest updates first;
    // "nsfw_uncensored" -> uncensored titles only.
    const params: Record<string, string> = section.id.startsWith("status_")
      ? { order: "latest", status: section.id.slice("status_".length) }
      : section.id.startsWith("nsfw_")
        ? { order: "latest", nsfw: section.id.slice("nsfw_".length) }
        : { order: section.id };
    const $ = await this.load(this.indexUrl(page, params));
    const cards = parseCards($).map((c) => ({
      ...c,
      subtitle: subtitleWith(c.subtitle, c.rating),
    }));

    const items: DiscoverSectionItem[] = cards.map((c) => {
      if (section.type === DiscoverSectionType.chapterUpdates && c.latestChapterId) {
        return {
          type: "chapterUpdatesCarouselItem",
          mangaId: c.mangaId,
          chapterId: c.latestChapterId,
          imageUrl: c.imageUrl,
          title: c.title,
          subtitle: c.subtitle,
          publishDate: c.latestChapterDate,
        };
      }
      if (section.type === DiscoverSectionType.featured) {
        return {
          type: "featuredCarouselItem",
          mangaId: c.mangaId,
          imageUrl: c.imageUrl,
          title: c.title,
          supertitle: c.subtitle,
        };
      }
      return {
        type:
          section.type === DiscoverSectionType.prominentCarousel
            ? "prominentCarouselItem"
            : "simpleCarouselItem",
        mangaId: c.mangaId,
        imageUrl: c.imageUrl,
        title: c.title,
        subtitle: c.subtitle,
      };
    });

    return { items, metadata: hasNextPage($) ? { page: page + 1 } : undefined };
  }

  // ---- Search ----

  async getSortingOptions(): Promise<SortingOption[]> {
    return withDefaultSort(SORTING_OPTIONS);
  }

  async getAdvancedSearchForm(
    query: SearchQuery<MadaraDexSearchMetadata>,
  ): Promise<MadaraDexSearchForm> {
    return new MadaraDexSearchForm(query.metadata, this.fetchGenres());
  }

  async getSearchResults(
    query: SearchQuery<MadaraDexSearchMetadata>,
    metadata: Metadata | undefined,
    sortingOption: SortingOption | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const results = await this.searchPage(query, metadata, sortingOption);
    return { ...results, items: byRelevance(query.title, results.items) };
  }

  private async searchPage(
    query: SearchQuery<MadaraDexSearchMetadata>,
    metadata: Metadata | undefined,
    sortingOption: SortingOption | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const page = metadata?.page ?? 1;
    const f = query.metadata;
    const params: Record<string, string> = {
      q: (query.title ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim(),
      order: sortingOption?.id ?? "latest",
    };
    if (f?.type?.[0]) params.type = f.type[0];
    if (f?.status?.[0]) params.status = f.status[0];
    if (f?.nsfw?.[0]) params.nsfw = f.nsfw[0];
    for (const [id, state] of Object.entries(f?.genres ?? {})) {
      params[`genre_state[${id}]`] = state === "excluded" ? "exclude" : "include";
    }

    const $ = await this.load(this.indexUrl(page, params));
    return {
      items: parseCards($).map((c) => ({
        mangaId: c.mangaId,
        imageUrl: c.imageUrl,
        title: c.title,
        subtitle: subtitleWith(c.subtitle, c.rating),
      })),
      metadata: hasNextPage($) ? { page: page + 1 } : undefined,
    };
  }

  // ---- Manga ----

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    return withAltTitles(await this.loadMangaDetails(mangaId));
  }

  private async loadMangaDetails(mangaId: string): Promise<SourceManga> {
    const $ = await this.load(`${DOMAIN}/title/${mangaId}/`);
    return parseMangaDetails($, mangaId);
  }

  /**
   * The site paginates chapters 80 at a time. The old extension only read the first
   * page, so long series lost chapters and their order shifted between refreshes.
   * This walks every page (sorted by number) and builds one stable list.
   */
  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    const raw: RawChapter[] = [];

    for (let page = 1; page <= MAX_CHAPTER_PAGES; page++) {
      const url =
        `${DOMAIN}/title/${sourceManga.mangaId}/?mdxr_chapter_order=number-desc` +
        (page > 1 ? `&mdxr_chapter_page=${page}` : "");
      const $ = await this.load(url);
      const chapters = parseChapterPage($);
      raw.push(...chapters);

      const more = $(`a[rel="next"][href*="mdxr_chapter_page="]`).length > 0;
      if (!more || chapters.length === 0) break;
    }

    if (raw.length === 0) {
      throw new Error(`MadaraDex: no chapters found for ${sourceManga.mangaId}`);
    }
    return toChapters(raw, sourceManga);
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const $ = await this.load(
      `${DOMAIN}/title/${chapter.sourceManga.mangaId}/${chapter.chapterId}/`,
    );

    // Plain (unprotected) pages, in case the site serves them for some titles.
    const pages = $("div.page-break img, .reading-content img")
      .toArray()
      .map((img) => ($(img).attr("data-src") ?? $(img).attr("src") ?? "").trim())
      .filter((src) => /^https?:\/\//.test(src) && !src.startsWith("data:"));

    if (pages.length > 0) {
      return { id: chapter.chapterId, mangaId: chapter.sourceManga.mangaId, pages };
    }

    if ($("[data-mdx-chapter-claim]").length > 0) {
      throw new Error(
        "MadaraDex now protects chapter images (browser verification + encrypted images), " +
          `so they can't be loaded in Paperback. Read it here: ${DOMAIN}/title/${chapter.sourceManga.mangaId}/${chapter.chapterId}/`,
      );
    }
    throw new Error(`MadaraDex: no pages found for ${chapter.chapterId}`);
  }

  // ---- Helpers ----

  private indexUrl(page: number, params: Record<string, string>): string {
    const query = Object.entries({ mdxr_index: "1", ...params })
      .filter(([, v]) => v !== "")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");
    return `${DOMAIN}/all/?${query}${page > 1 ? `&mdxr_page=${page}` : ""}`;
  }

  private async fetchGenres(): Promise<Tag[]> {
    return parseGenres(await this.load(`${DOMAIN}/all/?mdxr_index=1`));
  }

  private async load(url: string): Promise<cheerio.CheerioAPI> {
    const [response, buffer] = await Application.scheduleRequest({ url, method: "GET" });
    if (response.status === 403 || response.status === 503) {
      throw new CloudflareError({ url: `${DOMAIN}/`, method: "GET" });
    }
    if (response.status >= 400) {
      throw new Error(`MadaraDex: request failed with status ${response.status}`);
    }
    return cheerio.load(Application.arrayBufferToUTF8String(buffer));
  }
}

export const MadaraDex = new MadaraDexExtension();
