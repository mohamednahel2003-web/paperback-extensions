/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Ported to Paperback 0.9 from Seyden/community-extensions (0.8) */

import {
  BasicRateLimiter,
  CookieStorageInterceptor,
  DiscoverSectionType,
  type Chapter,
  type ChapterDetails,
  type Cookie,
  type DiscoverSection,
  type DiscoverSectionItem,
  type ExtensionImpl,
  type Form,
  type PagedResults,
  type Request,
  type SearchQuery,
  type SearchResultItem,
  type SortingOption,
  type SourceManga,
  type UpdateManager,
  type Tag,
} from "@paperback/types";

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
import { AsuraSearchForm } from "./forms";
import {
  API,
  DOMAIN,
  PAGE_SIZE,
  SORTING_OPTIONS,
  type ApiChapter,
  type ApiChapterDetails,
  type ApiCollection,
  type ApiGenre,
  type ApiPaginationMeta,
  type ApiSeriesDetail,
  type ApiSeriesItem,
  type ApiTrendingItem,
  type AsuraSearchMetadata,
  type Metadata,
  TYPES,
} from "./models";
import { AsuraInterceptor, buildUrl, fetchCollection, fetchJSON } from "./network";
import pbconfig from "./pbconfig";

/** Home rows filtered by series status (section id -> API status). */
const STATUS_SECTIONS: Record<string, { status: string; title: string }> = {
  status_ongoing: { status: "ongoing", title: "Ongoing" },
  status_completed: { status: "completed", title: "Completed" },
  status_hiatus: { status: "hiatus", title: "On Hiatus" },
  status_dropped: { status: "dropped", title: "Dropped" },
};

/** Extra rows from the series list's sort orders (section id -> API sort). */
const SORT_SECTIONS: Record<string, { sort: string; title: string }> = {
  sort_rating: { sort: "rating", title: "Top Rated" },
  sort_newest: { sort: "newest", title: "Newly Added" },
  sort_popular: { sort: "popular", title: "Most Popular" },
};

const TRENDING_SECTIONS: Record<string, string> = {
  trending: "trending",
  weekly: "week",
  monthly: "month",
  all_time: "all",
};

export class AsuraScansExtension implements ExtensionImpl<typeof pbconfig> {
  globalRateLimiter = new BasicRateLimiter("ratelimiter", {
    numberOfRequests: 5,
    bufferInterval: 1,
    ignoreImages: true,
  });

  cookieStorageInterceptor = new CookieStorageInterceptor({ storage: "stateManager" });
  interceptor = new AsuraInterceptor("main");

  async initialise(): Promise<void> {
    this.globalRateLimiter.registerInterceptor();
    this.cookieStorageInterceptor.registerInterceptor();
    this.interceptor.registerInterceptor();
  }

  async cloudflareBypassCompleted(
    _request: Request,
    cookies: Cookie[],
    _localStorage: Record<string, string>,
  ): Promise<void> {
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
      ratingLabel: "Show rating",
      sorting: SORTING_OPTIONS,
    });
  }

  private allRows(): HomeRow[] {
    return [
      { id: "trending", title: "Trending", type: DiscoverSectionType.featured },
      { id: "latest", title: "Latest Updates", type: DiscoverSectionType.chapterUpdates },
      { id: "weekly", title: "Popular This Week", type: DiscoverSectionType.prominentCarousel },
      { id: "monthly", title: "Popular This Month", type: DiscoverSectionType.simpleCarousel },
      { id: "all_time", title: "Popular All Time", type: DiscoverSectionType.simpleCarousel },
      ...Object.entries(STATUS_SECTIONS).map(([id, s]) => ({
        id,
        title: s.title,
        type: DiscoverSectionType.simpleCarousel,
        hiddenByDefault: id === "status_dropped",
      })),
      ...Object.entries(SORT_SECTIONS).map(([id, s]) => ({
        id,
        title: s.title,
        type: DiscoverSectionType.simpleCarousel,
        hiddenByDefault: true,
      })),
      { id: "genres", title: "Genres", type: DiscoverSectionType.genres },
      { id: "types", title: "Manhwa, Manhua & Manga", type: DiscoverSectionType.genres },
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
    const period = TRENDING_SECTIONS[section.id];
    if (period) {
      const res = await fetchCollection<ApiTrendingItem>(
        buildUrl(`${API}/trending/${period}`, { limit: 20 }),
      );
      const type =
        section.type === DiscoverSectionType.featured
          ? "featuredCarouselItem"
          : section.type === DiscoverSectionType.prominentCarousel
            ? "prominentCarouselItem"
            : "simpleCarouselItem";
      return {
        items: res.data.map((item) => {
          const chapter = subtitleWith(
            item.latest_chapter_number != null ? `Chapter ${item.latest_chapter_number}` : "",
            this.ratingLabel(item.rating),
          );
          const base = {
            mangaId: item.slug,
            imageUrl: item.cover_url,
            title: Application.decodeHTMLEntities(item.title),
          };
          return type === "featuredCarouselItem"
            ? { ...base, type, supertitle: chapter }
            : { ...base, type, subtitle: chapter };
        }),
        metadata: undefined,
      };
    }

    if (section.id === "genres") {
      return tagRowItems(await this.fetchGenres(), (id): AsuraSearchMetadata => ({
        genres: { [id]: "included" },
      }));
    }
    if (section.id === "types") {
      return tagRowItems(TYPES, (id): AsuraSearchMetadata => ({ type: [id] }));
    }

    const page = metadata?.page ?? 1;

    const statusSection = STATUS_SECTIONS[section.id];
    const sortSection = SORT_SECTIONS[section.id];
    if (statusSection || sortSection) {
      const res = await this.fetchSeriesPage(page, {
        status: statusSection?.status,
        sort: sortSection?.sort ?? "latest",
        order: "desc",
      });
      return {
        items: res.data.map((item) => ({
          type: "simpleCarouselItem",
          mangaId: item.slug,
          imageUrl: item.cover,
          title: Application.decodeHTMLEntities(item.title),
          subtitle: this.latestChapterLabel(item),
        })),
        metadata: this.nextPage(page, res.data.length, res.meta),
      };
    }

    const res = await this.fetchSeriesPage(page, { sort: "latest", order: "desc" });
    return {
      items: res.data.map((item) => {
        // Point at the newest chapter you can actually read (premium ones have no pages).
        const chapter =
          item.latest_chapters?.find((c) => !c.is_premium) ?? item.latest_chapters?.[0];
        return {
          type: "chapterUpdatesCarouselItem",
          mangaId: item.slug,
          chapterId: String(chapter?.number ?? ""),
          imageUrl: item.cover,
          title: Application.decodeHTMLEntities(item.title),
          subtitle: subtitleWith(
            chapter ? `Chapter ${chapter.number}` : "",
            this.ratingLabel(item.rating),
          ),
          publishDate: chapter?.published_at ? new Date(chapter.published_at) : undefined,
        };
      }),
      metadata: this.nextPage(page, res.data.length, res.meta),
    };
  }

  // ---- Search ----

  async getSortingOptions(): Promise<SortingOption[]> {
    return withDefaultSort(SORTING_OPTIONS);
  }

  async getAdvancedSearchForm(query: SearchQuery<AsuraSearchMetadata>): Promise<AsuraSearchForm> {
    return new AsuraSearchForm(query.metadata, this.fetchGenres());
  }

  async getSearchResults(
    query: SearchQuery<AsuraSearchMetadata>,
    metadata: Metadata | undefined,
    sortingOption: SortingOption | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const results = await this.searchPage(query, metadata, sortingOption);
    return { ...results, items: byRelevance(query.title, results.items) };
  }

  private async searchPage(
    query: SearchQuery<AsuraSearchMetadata>,
    metadata: Metadata | undefined,
    sortingOption: SortingOption | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const page = metadata?.page ?? 1;
    const filters = query.metadata;
    const title = (query.title ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();

    const res = await this.fetchSeriesPage(page, {
      search: title || undefined,
      genres: Object.entries(filters?.genres ?? {})
        .filter(([, v]) => v === "included")
        .map(([k]) => k),
      status: filters?.status?.[0],
      type: filters?.type?.[0],
      min_chapters: filters?.minChapters?.[0],
      sort: sortingOption?.id ?? "latest",
      order: sortingOption?.id === "title" ? "asc" : "desc",
    });

    return {
      items: res.data.map((item) => ({
        mangaId: item.slug,
        imageUrl: item.cover,
        title: Application.decodeHTMLEntities(item.title),
        subtitle: this.latestChapterLabel(item),
      })),
      metadata: this.nextPage(page, res.data.length, res.meta),
    };
  }

  // ---- Manga ----

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    return withAltTitles(await this.loadMangaDetails(mangaId));
  }

  private async loadMangaDetails(mangaId: string): Promise<SourceManga> {
    // The API answers either { series } or { data: { series } } depending on the title.
    const res = await fetchJSON<{ series?: ApiSeriesDetail; data?: { series?: ApiSeriesDetail } }>(
      `${API}/series/${mangaId}`,
    );
    const s = res.series ?? res.data?.series;
    if (!s) throw new Error(`AsuraScans: could not load details for ${mangaId}`);

    const titles = [...new Set((s.alt_titles ?? []).map((t) => t.trim()).filter(Boolean))].filter(
      (t) => t !== s.title,
    );

    const synopsis = Application.decodeHTMLEntities(
      (s.description ?? "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>\s*<p>/gi, "\n\n")
        .replace(/<[^>]+>/g, ""),
    ).trim();

    const tags: Tag[] = (s.genres ?? []).map((g) => ({ id: g.slug, title: g.name }));
    if (s.type)
      tags.unshift({
        id: `type-${s.type}`,
        title: s.type.charAt(0).toUpperCase() + s.type.slice(1),
      });

    return {
      mangaId,
      mangaInfo: {
        primaryTitle: Application.decodeHTMLEntities(s.title),
        secondaryTitles: titles,
        thumbnailUrl: s.cover,
        synopsis,
        author: s.author?.trim() || undefined,
        artist: s.artist?.trim() || undefined,
        rating: s.rating ? s.rating / 10 : undefined,
        status: this.parseStatus(s.status),
        contentRating: pbconfig.contentRating,
        tagGroups: tags.length ? [{ id: "genres", title: "Genres", tags }] : [],
        shareUrl: s.public_url ? `${DOMAIN}${s.public_url}` : `${DOMAIN}/comics/${mangaId}`,
      },
    };
  }

  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    const res = await fetchCollection<ApiChapter>(`${API}/series/${sourceManga.mangaId}/chapters`);

    // Premium / early-access chapters return no pages, so hide them until they become free.
    const free = res.data.filter((c) => !c.is_locked && !c.is_premium);

    // Sort newest-first by number so sortingIndex is stable no matter how the API orders them.
    free.sort((a, b) => b.number - a.number);

    const chapters: Chapter[] = free.map((c, i) => ({
      chapterId: String(c.number),
      sourceManga,
      langCode: "en",
      chapNum: c.number,
      title: c.title?.trim() || undefined,
      publishDate: new Date(c.published_at),
      sortingIndex: free.length - i,
      volume: 0,
    }));

    if (chapters.length === 0 && res.data.length === 0) {
      // Throwing keeps the app from wiping reading progress on a bad response.
      throw new Error(`AsuraScans: no chapters returned for ${sourceManga.mangaId}`);
    }
    return chapters;
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const res = await fetchJSON<ApiChapterDetails>(
      `${API}/series/${chapter.sourceManga.mangaId}/chapters/${encodeURIComponent(chapter.chapterId)}`,
    );
    const pages = (res.data?.chapter?.pages ?? []).map((p) => p.url).filter(Boolean);
    if (pages.length === 0) {
      throw new Error("AsuraScans: this chapter has no pages (it may be premium / early access).");
    }
    return { id: chapter.chapterId, mangaId: chapter.sourceManga.mangaId, pages };
  }

  // ---- Helpers ----

  private async fetchGenres(): Promise<Tag[]> {
    const res = await fetchCollection<ApiGenre>(`${API}/genres`);
    return res.data.map((g) => ({ id: g.slug, title: g.name }));
  }

  private fetchSeriesPage(
    page: number,
    params: Record<string, string | string[] | undefined>,
  ): Promise<ApiCollection<ApiSeriesItem>> {
    return fetchCollection<ApiSeriesItem>(
      buildUrl(`${API}/series`, {
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        ...params,
      }),
    );
  }

  private nextPage(
    page: number,
    count: number,
    meta: ApiPaginationMeta | undefined,
  ): Metadata | undefined {
    let hasMore: boolean;
    if (typeof meta?.has_more === "boolean") hasMore = meta.has_more;
    else if (typeof meta?.total === "number") hasMore = (page - 1) * PAGE_SIZE + count < meta.total;
    else hasMore = count >= PAGE_SIZE;
    return hasMore ? { page: page + 1 } : undefined;
  }

  private latestChapterLabel(item: ApiSeriesItem): string {
    const latest = item.latest_chapters?.[0];
    return subtitleWith(
      latest ? `Chapter ${latest.number}${latest.is_premium ? " 🔒" : ""}` : "",
      this.ratingLabel(item.rating),
    );
  }

  private ratingLabel(rating: number | undefined): string | undefined {
    return rating ? `★ ${rating.toFixed(1)}` : undefined;
  }

  private parseStatus(status: string | undefined): string {
    switch ((status ?? "").toLowerCase()) {
      case "completed":
        return "Completed";
      case "hiatus":
        return "Hiatus";
      case "dropped":
        return "Dropped";
      case "season end":
      case "season_end":
        return "Season End";
      case "coming soon":
      case "coming_soon":
        return "Coming Soon";
      default:
        return "Ongoing";
    }
  }
}

export const AsuraScans = new AsuraScansExtension();
