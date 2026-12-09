/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Ported to Paperback 0.9 from TheNetsky/community-extensions (0.8, API v2 version) */

import {
  AdvancedSearchForm,
  BasicRateLimiter,
  closureSelector,
  CloudflareError,
  ContentRating,
  CookieStorageInterceptor,
  DiscoverSectionType,
  PaperbackInterceptor,
  Section,
  TriStateSelectRow,
  type Chapter,
  type ChapterDetails,
  type Cookie,
  type DiscoverSection,
  type DiscoverSectionItem,
  type ExtensionImpl,
  type Form,
  type FormSectionElement,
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

import {
  applyHomeRows,
  tagRowItems,
  type HomeRow,
  compactNumber,
  SourceSettingsForm,
  subtitleWith,
  styleItems,
  byRelevance,
  withAltTitles,
  skipFilteredUpdates,
} from "../shared/settings";
import type pbconfig from "./pbconfig";
import {
  getExtraArgs,
  getLanguage,
  getSortOrder,
  LANGUAGES,
  NHentaiSettingsForm,
  SORT_ORDERS,
} from "./settings";
import { popularTags } from "./tags.json";

const DOMAIN = "https://nhentai.net";
const API = `${DOMAIN}/api/v2`;
const IMAGE_SERVER = "https://i4.nhentai.net";
const THUMB_SERVER = "https://t3.nhentai.net";

type Metadata = { page?: number; stop?: boolean };
type NHSearchMetadata = { tags?: Record<string, "included" | "excluded"> };

interface NHTag {
  id: number;
  type: string;
  name: string;
  slug?: string;
}

interface NHGallery {
  id: number;
  media_id: string;
  title: { english: string; japanese: string | null; pretty: string };
  cover?: { path: string };
  thumbnail?: { path: string };
  upload_date: number;
  tags: NHTag[];
  num_pages: number;
  num_favorites: number;
  pages?: { number: number; path: string }[];
}

interface NHListItem {
  id: number;
  media_id: string;
  thumbnail: string;
  english_title: string;
  japanese_title: string | null;
  num_pages?: number;
  num_favorites?: number;
}

interface NHSearchResponse {
  result?: NHListItem[];
  num_pages?: number;
  error?: string;
}

class NHentaiInterceptor extends PaperbackInterceptor {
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
    if (response.headers?.["cf-mitigated"] === "challenge") {
      throw new CloudflareError({ url: `${DOMAIN}/`, method: "GET" });
    }
    return data;
  }
}

class NHentaiSearchForm extends AdvancedSearchForm {
  private tags: Record<string, "included" | "excluded">;

  constructor(metadata: NHSearchMetadata | undefined) {
    super();
    this.tags = metadata?.tags ?? {};
  }

  override getSections(): FormSectionElement<unknown>[] {
    return [
      Section("tags", [
        TriStateSelectRow("tags", {
          title: "Tags",
          layout: "flow",
          value: this.tags,
          items: popularTags.map((t) => ({ id: t.id, title: t.label })),
          allowExclusion: true,
          allowEmptySelection: true,
          onValueChange: closureSelector(this, "tags", async (value) => {
            this.tags = value;
            this.reloadForm();
          }),
        }),
      ]),
    ];
  }

  override getSearchQueryMetadata(): NHSearchMetadata {
    return { tags: this.tags };
  }
}

export class NHentaiExtension implements ExtensionImpl<typeof pbconfig> {
  // nhentai's API rate-limits aggressively; 1 req/s matches the 0.8 extension.
  globalRateLimiter = new BasicRateLimiter("ratelimiter", {
    numberOfRequests: 1,
    bufferInterval: 1,
    ignoreImages: true,
  });
  cookieStorageInterceptor = new CookieStorageInterceptor({ storage: "stateManager" });
  interceptor = new NHentaiInterceptor("main");

  async initialise(): Promise<void> {
    this.globalRateLimiter.registerInterceptor();
    this.cookieStorageInterceptor.registerInterceptor();
    this.interceptor.registerInterceptor();
  }

  async saveCloudflareBypassCookies(cookies: Cookie[]): Promise<void> {
    for (const cookie of cookies) {
      if (cookie.name.startsWith("cf") || cookie.name.startsWith("__cf")) {
        this.cookieStorageInterceptor.setCookie(cookie);
      }
    }
  }

  /** Skips library titles that match the Updates settings (no requests needed). */
  async processTitlesForUpdates(updateManager: UpdateManager): Promise<void> {
    await skipFilteredUpdates(updateManager, "galleries");
  }

  async getSettingsForm(): Promise<Form> {
    return new SourceSettingsForm({
      updates: "galleries",
      rows: this.allRows(),
      ratingLabel: "Show favourites",
      chapterLabel: "Show page count",
      extra: [{ title: "Language & search", form: new NHentaiSettingsForm() }],
    });
  }

  /** "107 pages | ♥ 21.9K" (favourites only if enabled in settings). */
  private listSubtitle(g: { num_pages?: number; num_favorites?: number }): string | undefined {
    return (
      subtitleWith(
        g.num_pages ? `${g.num_pages} pages` : undefined,
        g.num_favorites ? `♥ ${compactNumber(g.num_favorites)}` : undefined,
      ) || undefined
    );
  }

  // ---- Discover ----

  async getDiscoverSections(): Promise<DiscoverSection[]> {
    return applyHomeRows(this.allRows());
  }

  private allRows(): HomeRow[] {
    return [
      { id: "popular-today", title: "Popular Today", type: DiscoverSectionType.featured },
      { id: "date", title: "New Uploads", type: DiscoverSectionType.simpleCarousel },
      { id: "popular-week", title: "Popular This Week", type: DiscoverSectionType.simpleCarousel },
      {
        id: "popular-month",
        title: "Popular This Month",
        type: DiscoverSectionType.simpleCarousel,
      },
      { id: "popular", title: "Popular All-Time", type: DiscoverSectionType.simpleCarousel },
      { id: "tags", title: "Popular Tags", type: DiscoverSectionType.genres },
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
    if (section.id === "tags") {
      return tagRowItems(
        popularTags.map((t) => ({ id: t.id, title: t.label })),
        (id): NHSearchMetadata => ({ tags: { [id]: "included" } }),
      );
    }
    const page = metadata?.page ?? 1;
    const data = await this.search("", page, section.id);
    const items = (data.result ?? []).map((g): DiscoverSectionItem => {
      const base = {
        mangaId: String(g.id),
        imageUrl: `${THUMB_SERVER}/${g.thumbnail.replace(/^\/+/, "")}`,
        title: this.listTitle(g),
        contentRating: ContentRating.ADULT,
      };
      // Galleries are always a single chapter, so show the page count instead.
      const pages = this.listSubtitle(g);
      return section.type === DiscoverSectionType.featured
        ? { ...base, type: "featuredCarouselItem", supertitle: pages }
        : { ...base, type: "simpleCarouselItem", subtitle: pages };
    });
    return { items, metadata: this.next(page, data) };
  }

  // ---- Search ----

  async getSortingOptions(): Promise<SortingOption[]> {
    const preferred = getSortOrder();
    const options = SORT_ORDERS.map((s) => ({ id: s.id, label: s.title }));
    // Put the user's default sort order first so the app pre-selects it.
    return options.sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred));
  }

  async getAdvancedSearchForm(query: SearchQuery<NHSearchMetadata>): Promise<NHentaiSearchForm> {
    return new NHentaiSearchForm(query.metadata);
  }

  async getSearchResults(
    query: SearchQuery<NHSearchMetadata>,
    metadata: Metadata | undefined,
    sortingOption: SortingOption | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const results = await this.searchPage(query, metadata, sortingOption);
    return { ...results, items: byRelevance(query.title, results.items) };
  }

  private async searchPage(
    query: SearchQuery<NHSearchMetadata>,
    metadata: Metadata | undefined,
    sortingOption: SortingOption | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    if (metadata?.stop) return { items: [], metadata: undefined };

    const page = metadata?.page ?? 1;
    const title = (query.title ?? "").trim();

    // A bare number is a gallery id (e.g. "177013").
    if (/^\d+$/.test(title)) {
      const [response, buffer] = await Application.scheduleRequest({
        url: `${API}/galleries/${title}`,
        method: "GET",
      });
      if (response.status === 404) return { items: [], metadata: undefined };
      const g = this.parse<NHGallery>(response, buffer);
      return {
        items: [
          {
            mangaId: String(g.id),
            imageUrl: this.coverUrl(g),
            title: g.title.pretty || g.title.english,
            subtitle: this.listSubtitle(g),
            contentRating: ContentRating.ADULT,
          },
        ],
        metadata: undefined,
      };
    }

    const tagTerms = Object.entries(query.metadata?.tags ?? {}).map(([id, state]) =>
      state === "excluded" ? `-${id}` : `+${id}`,
    );
    const terms = [title, ...tagTerms].filter(Boolean).join(" ");

    const data = await this.search(terms, page, sortingOption?.id ?? getSortOrder());
    return {
      items: (data.result ?? []).map((g) => ({
        mangaId: String(g.id),
        imageUrl: `${THUMB_SERVER}/${g.thumbnail.replace(/^\/+/, "")}`,
        title: this.listTitle(g),
        subtitle: this.listSubtitle(g),
        contentRating: ContentRating.ADULT,
      })),
      metadata: this.next(page, data),
    };
  }

  // ---- Manga ----

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    return withAltTitles(await this.loadMangaDetails(mangaId));
  }

  private async loadMangaDetails(mangaId: string): Promise<SourceManga> {
    const g = await this.gallery(mangaId);
    const artist = g.tags.find((t) => t.type === "artist")?.name;
    const groupTag = (type: string, title: string) => {
      const tags: Tag[] = g.tags
        .filter((t) => t.type === type)
        .map((t) => ({ id: t.slug ?? t.name.replace(/\s+/g, "-"), title: capitalize(t.name) }));
      return tags.length ? [{ id: type, title, tags }] : [];
    };

    return {
      mangaId,
      mangaInfo: {
        primaryTitle: g.title.pretty || g.title.english,
        secondaryTitles: [g.title.english, g.title.japanese ?? ""].filter(
          (t) => t && t !== g.title.pretty,
        ),
        thumbnailUrl: this.coverUrl(g),
        synopsis: `Pages: ${g.num_pages} | Favorites: ${g.num_favorites}`,
        author: artist,
        artist,
        status: "Completed",
        contentRating: ContentRating.ADULT,
        tagGroups: [
          ...groupTag("tag", "Tags"),
          ...groupTag("parody", "Parodies"),
          ...groupTag("character", "Characters"),
          ...groupTag("group", "Groups"),
          ...groupTag("category", "Categories"),
          ...groupTag("language", "Languages"),
        ],
        shareUrl: `${DOMAIN}/g/${mangaId}/`,
      },
    };
  }

  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    const g = await this.gallery(sourceManga.mangaId);
    const language = g.tags.find((t) => t.type === "language" && t.name !== "translated")?.name;
    return [
      {
        chapterId: sourceManga.mangaId,
        sourceManga,
        langCode: LANGUAGES.find((l) => l.id === language)?.langCode ?? "ja",
        chapNum: 1,
        title: g.title.pretty || g.title.english,
        publishDate: new Date(g.upload_date * 1000),
        sortingIndex: 1,
        volume: 0,
      },
    ];
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const g = await this.gallery(chapter.sourceManga.mangaId);
    const pages = (g.pages ?? [])
      .slice()
      .sort((a, b) => a.number - b.number)
      .map((p) => `${IMAGE_SERVER}/${p.path.replace(/^\/+/, "")}`);
    if (pages.length === 0) throw new Error("nhentai: this gallery has no pages.");
    return { id: chapter.chapterId, mangaId: chapter.sourceManga.mangaId, pages };
  }

  // ---- Helpers ----

  private async gallery(id: string): Promise<NHGallery> {
    const [response, buffer] = await Application.scheduleRequest({
      url: `${API}/galleries/${id}`,
      method: "GET",
    });
    return this.parse<NHGallery>(response, buffer);
  }

  private async search(terms: string, page: number, sort: string): Promise<NHSearchResponse> {
    const language = getLanguage();
    const query = [terms, language ? `language:${language}` : "", getExtraArgs()]
      .filter(Boolean)
      .join(" ")
      .trim();
    const [response, buffer] = await Application.scheduleRequest({
      url: `${API}/search?query=${encodeURIComponent(query || '""')}&sort=${encodeURIComponent(sort)}&page=${page}`,
      method: "GET",
    });
    return this.parse<NHSearchResponse>(response, buffer);
  }

  private parse<T>(response: Response, buffer: ArrayBuffer): T {
    if (response.status === 403 || response.status === 503) {
      throw new CloudflareError({ url: `${DOMAIN}/`, method: "GET" });
    }
    if (response.status === 429) {
      throw new Error("nhentai: API rate limit reached. Please wait about a minute and try again.");
    }

    let json: T & { error?: string };
    try {
      json = JSON.parse(Application.arrayBufferToUTF8String(buffer)) as T & { error?: string };
    } catch {
      throw new Error("nhentai: the API returned an unexpected response. Please try again.");
    }
    if (response.status >= 400 || json.error) {
      throw new Error(`nhentai: ${json.error ?? `request failed with status ${response.status}`}`);
    }
    return json;
  }

  private next(page: number, data: NHSearchResponse): Metadata | undefined {
    const count = data.result?.length ?? 0;
    if (count === 0) return undefined;
    if (data.num_pages !== undefined && page >= data.num_pages) return undefined;
    return { page: page + 1 };
  }

  private coverUrl(g: NHGallery): string {
    const path = g.cover?.path ?? g.thumbnail?.path ?? "";
    return path ? `${THUMB_SERVER}/${path.replace(/^\/+/, "")}` : "";
  }

  private listTitle(g: NHListItem): string {
    return g.english_title || g.japanese_title || `Gallery ${g.id}`;
  }
}

function capitalize(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export const NHentai = new NHentaiExtension();
