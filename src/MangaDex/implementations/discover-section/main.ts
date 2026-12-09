/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Inkdex */

import {
  DiscoverSectionType,
  type DiscoverSection,
  type DiscoverSectionItem,
  type PagedResults,
} from "@paperback/types";

import { styleItems, tagRowItems, withLayouts } from "../../../shared/settings";
import { fetchJSON } from "../../services/network";
import type { MangaDexSearchMetadata } from "../search-results/forms";
import { ensureCuratedListIds, fetchCustomListMangaIds } from "../shared/curated-lists";
import type {
  ChapterAttributes,
  ChapterResponse,
  Metadata,
  SearchResponse,
} from "../shared/models";
import {
  assertDataArray,
  collectUniqueMangaIdsFromChapters,
  parseChapterTitle,
  parseMangaList,
} from "../shared/parsers";
import {
  DISCOVER_SECTIONS,
  SECTION_DEFINITIONS,
  getBlockedUploaders,
  getDiscoverSectionOrder,
  getDiscoverThumbnail,
  getLanguages,
  getLatestUpdatesEnabled,
  getPopularEnabled,
  getRatings,
  getRecentlyAddedEnabled,
  getRecommendedEnabled,
  getSeasonalEnabled,
  getSelfPublishedEnabled,
  getShowChapter,
  getShowVolume,
  getStatusCompletedEnabled,
  getStatusHiatusEnabled,
  getStatusOngoingEnabled,
} from "../shared/state";
import { getSearchTagSections } from "../shared/tags";
import {
  buildChapterBatchUrl,
  buildLatestChaptersUrl,
  buildLatestInLanguagesUrl,
  buildMangaListUrl,
} from "../shared/urls";

// Max per page of extra lookups for titles whose newest upload is in another language
// (MangaDex allows ~5 requests/s, so this keeps home rows quick).
const MAX_LANGUAGE_FALLBACKS = 20;
// Status rows load fewer titles per page so every title on a page gets a chapter label.
const STATUS_ROW_PAGE_SIZE = 30;
// mangaId -> newest chapter in the user's languages, kept for this app session.
const languageFallbackCache = new Map<string, ChapterAttributes | null>();
import {
  MANGA_PAGE_LIMIT,
  chunk,
  computeNextMetadata,
  formatCreatedAtSince,
  parseDateOrEpoch,
  reorderById,
} from "../shared/utils";

// Match the MangaDex website's "Popular New Titles" filter window.
const POPULAR_NEW_TITLES_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

// Translates the string type stored in SECTION_DEFINITIONS into the runtime
// enum. The enum is local to this module so shared/state.ts does not depend
// on @paperback/types.
const SECTION_TYPE_MAP: Record<string, DiscoverSectionType> = {
  prominentCarousel: DiscoverSectionType.prominentCarousel,
  chapterUpdates: DiscoverSectionType.chapterUpdates,
  simpleCarousel: DiscoverSectionType.simpleCarousel,
  featured: DiscoverSectionType.featured,
  genres: DiscoverSectionType.genres,
};

/**
 * Looks up each title's latest uploaded chapter in one batched request, so home rows
 * can show "Ch. 81" like search results do. Fails open: no labels rather than no row.
 */
async function fetchLatestChapterMap(
  mangaItems: SearchResponse["data"],
): Promise<Record<string, ChapterAttributes> | undefined> {
  if (!getShowChapter() && !getShowVolume()) return undefined;
  const chapterIds = mangaItems
    .map((manga) => manga?.attributes?.latestUploadedChapter)
    .filter((id): id is string => !!id);
  if (chapterIds.length === 0) return undefined;

  const map: Record<string, ChapterAttributes> = {};
  const batches = await Promise.allSettled(
    chunk(chapterIds, MANGA_PAGE_LIMIT).map((ids) =>
      fetchJSON<ChapterResponse>({
        url: buildChapterBatchUrl({
          chapterIds: ids,
          languages: getLanguages(),
          ratings: getRatings(),
        }).toString(),
        method: "GET",
      }),
    ),
  );
  for (const batch of batches) {
    if (batch.status !== "fulfilled" || !Array.isArray(batch.value.data)) continue;
    for (const chapter of batch.value.data) {
      if (chapter?.attributes) map[chapter.id] = chapter.attributes;
    }
  }

  // Titles whose newest upload is in another language: look up the newest chapter in
  // the user's languages instead, and file it under the same id so the list shows it.
  const missing = mangaItems
    .filter((m) => m?.attributes?.latestUploadedChapter && !map[m.attributes.latestUploadedChapter])
    .slice(0, MAX_LANGUAGE_FALLBACKS);
  await Promise.allSettled(
    missing.map(async (manga) => {
      let attributes = languageFallbackCache.get(manga.id);
      if (attributes === undefined) {
        const res = await fetchJSON<ChapterResponse>({
          url: buildLatestInLanguagesUrl(manga.id, getLanguages(), getRatings()).toString(),
          method: "GET",
        });
        attributes = res.data?.[0]?.attributes ?? null;
        languageFallbackCache.set(manga.id, attributes);
      }
      if (attributes) map[manga.attributes!.latestUploadedChapter!] = attributes;
    }),
  );
  return Object.keys(map).length ? map : undefined;
}

// Prominent and simple carousels share one item shape and differ only by type.
// Generic over the literal so each item still narrows to its DiscoverSectionItem
// member. Featured items carry a different shape and are built inline.
function toCarouselItems<T extends "prominentCarouselItem" | "simpleCarouselItem">(
  items: ReturnType<typeof parseMangaList>,
  type: T,
) {
  return items.map((x) => ({
    type,
    mangaId: x.mangaId,
    imageUrl: x.imageUrl,
    title: x.title,
    subtitle: x.subtitle,
    contentRating: x.contentRating,
  }));
}

export async function getDiscoverSections(): Promise<DiscoverSection[]> {
  return withLayouts(enabledDiscoverSections());
}

/** The rows that are turned on, in the saved order (default layouts). */
export function enabledDiscoverSections(): DiscoverSection[] {
  const sectionOrder = getDiscoverSectionOrder();
  const definitionsById = new Map(SECTION_DEFINITIONS.map((s) => [s.id, s]));
  const sections: DiscoverSection[] = [];
  for (const sectionId of sectionOrder) {
    const definition = definitionsById.get(sectionId);
    if (definition && definition.getEnabled()) {
      sections.push({
        id: definition.id,
        title: definition.title,
        type: SECTION_TYPE_MAP[definition.type]!,
      });
    }
  }
  return sections;
}

export async function getDiscoverSectionItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  return styleItems(section, await loadSectionItems(section, metadata));
}

async function loadSectionItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  const sectionId = section.id;

  if (sectionId === DISCOVER_SECTIONS.POPULAR) {
    if (!getPopularEnabled()) return { items: [], metadata: undefined };
    return getPopularNewTitlesItems(section, metadata);
  }

  if (sectionId === DISCOVER_SECTIONS.LATEST_UPDATES) {
    if (!getLatestUpdatesEnabled()) return { items: [], metadata: undefined };
    return getLatestUpdatesItems(section, metadata);
  }

  if (sectionId === DISCOVER_SECTIONS.RECOMMENDED) {
    if (!getRecommendedEnabled()) return { items: [], metadata: undefined };
    const ids = await ensureCuratedListIds();
    return getCuratedListItems(section, ids.recommended, "simpleCarouselItem");
  }

  if (sectionId === DISCOVER_SECTIONS.SELF_PUBLISHED) {
    if (!getSelfPublishedEnabled()) return { items: [], metadata: undefined };
    const ids = await ensureCuratedListIds();
    return getCuratedListItems(section, ids.selfPublished, "simpleCarouselItem");
  }

  if (sectionId === DISCOVER_SECTIONS.SEASONAL) {
    if (!getSeasonalEnabled()) return { items: [], metadata: undefined };
    const ids = await ensureCuratedListIds();
    return getCuratedListItems(section, ids.seasonal, "featuredCarouselItem");
  }

  if (sectionId === DISCOVER_SECTIONS.RECENTLY_ADDED) {
    if (!getRecentlyAddedEnabled()) return { items: [], metadata: undefined };
    return getRecentlyAddedItems(section, metadata);
  }

  // Genre / theme / format rows: one bubble per MangaDex tag, opening a search for it.
  if (sectionId.startsWith("tags_")) {
    const group = sectionId.slice("tags_".length);
    const tags = (await getSearchTagSections()).find((t) => t.id === group)?.tags ?? [];
    return tagRowItems(tags, (id): MangaDexSearchMetadata => ({
      tagsByGroup: { [group]: { [id]: "included" } },
    }));
  }
  if (sectionId === DISCOVER_SECTIONS.DEMOGRAPHICS) {
    return tagRowItems(
      [
        { id: "shounen", title: "Shounen" },
        { id: "shoujo", title: "Shoujo" },
        { id: "seinen", title: "Seinen" },
        { id: "josei", title: "Josei" },
      ],
      (id): MangaDexSearchMetadata => ({ demographics: [id] }),
    );
  }

  // Status rows: titles with that publication status, most recently updated first.
  const statusRows: Record<string, [() => boolean, string]> = {
    [DISCOVER_SECTIONS.STATUS_ONGOING]: [getStatusOngoingEnabled, "ongoing"],
    [DISCOVER_SECTIONS.STATUS_COMPLETED]: [getStatusCompletedEnabled, "completed"],
    [DISCOVER_SECTIONS.STATUS_HIATUS]: [getStatusHiatusEnabled, "hiatus"],
  };
  const statusRow = statusRows[sectionId];
  if (statusRow) {
    const [enabled, status] = statusRow;
    if (!enabled()) return { items: [], metadata: undefined };
    // Most-followed first: popular titles almost always have chapters in your languages.
    return getOrderedMangaCarousel(
      section,
      metadata,
      "order[followedCount]",
      "simpleCarouselItem",
      undefined,
      [status],
      STATUS_ROW_PAGE_SIZE,
    );
  }

  return { items: [], metadata: undefined };
}

async function getCustomListManga(
  listId: string,
  ratings: string[],
  languages: string[],
): Promise<{ ids: string[]; urls: string[] } | null> {
  // The /manga response is sorted by latest chapter, so the
  // caller restores the curator's order from this array.
  const ids = await fetchCustomListMangaIds(listId);
  if (ids === null) {
    throw new Error(`MangaDex returned no list data for ${listId}`);
  }

  // An empty ids[] would drop the filter and return 100 unrelated manga.
  if (ids.length === 0) return null;

  // /manga?ids[] caps at MANGA_PAGE_LIMIT, so chunk to avoid truncating curators with longer lists.
  const urls = chunk(ids, MANGA_PAGE_LIMIT).map((batch) =>
    buildMangaListUrl({
      limit: batch.length,
      ratings,
      languages,
      ids: batch,
    }).toString(),
  );

  return { ids, urls };
}

async function getCuratedListItems(
  section: DiscoverSection,
  listId: string,
  carouselType: "featuredCarouselItem" | "simpleCarouselItem",
): Promise<PagedResults<DiscoverSectionItem>> {
  const ratings: string[] = getRatings();
  const languages: string[] = getLanguages();

  const listData = await getCustomListManga(listId, ratings, languages);
  if (!listData) return { items: [], metadata: undefined };

  // allSettled keeps the carousel populated when one batch fails.
  const responses = await Promise.allSettled(
    listData.urls.map((url) => fetchJSON<SearchResponse>({ url, method: "GET" })),
  );
  const allData: SearchResponse["data"] = responses.flatMap((result) => {
    if (result.status === "rejected") return [];
    return Array.isArray(result.value.data) ? result.value.data : [];
  });
  if (allData.length === 0) {
    // Show an empty section if user's filters hid all results
    if (responses.some((r) => r.status === "fulfilled")) {
      return { items: [], metadata: undefined };
    }
    throw new Error(`Failed to create results for ${section.title}, check MangaDex status`);
  }

  // Items missing from allData (filtered out per batch) are dropped.
  const ordered = reorderById(allData, listData.ids);
  const items = parseMangaList(
    ordered,
    getDiscoverThumbnail,
    undefined,
    undefined,
    await fetchLatestChapterMap(ordered),
  );

  if (carouselType === "featuredCarouselItem") {
    return {
      items: items.map((x) => ({
        type: "featuredCarouselItem",
        imageUrl: x.imageUrl,
        mangaId: x.mangaId,
        title: x.title,
        supertitle: x.subtitle || undefined,
        metadata: undefined,
        contentRating: x.contentRating,
      })),
      metadata: undefined,
    };
  }

  return {
    items: toCarouselItems(items, "simpleCarouselItem"),
    metadata: undefined,
  };
}

// Popular and Recently Added differ only by order key, carousel type, and the
// optional createdAtSince window, so they share one fetch/parse/page helper.
async function getOrderedMangaCarousel(
  section: DiscoverSection,
  metadata: Metadata | undefined,
  orderKey: string,
  carouselType: "prominentCarouselItem" | "simpleCarouselItem",
  createdAtSince?: string,
  statuses?: string[],
  pageSize: number = MANGA_PAGE_LIMIT,
): Promise<PagedResults<DiscoverSectionItem>> {
  const offset: number = metadata?.offset ?? 0;

  const ratings: string[] = getRatings();
  const languages: string[] = getLanguages();

  const url = buildMangaListUrl({
    limit: pageSize,
    offset,
    ratings,
    languages,
    hasAvailableChapters: true,
    orderKey,
    orderValue: "desc",
    ...(statuses ? { statuses } : {}),
  });
  if (createdAtSince) {
    url.setQueryItem("createdAtSince", createdAtSince);
  }

  const json = await fetchJSON<SearchResponse>({ url: url.toString(), method: "GET" });
  assertDataArray(json, section.title);

  const items = parseMangaList(
    json.data,
    getDiscoverThumbnail,
    undefined,
    undefined,
    await fetchLatestChapterMap(json.data),
  );
  const nextMetadata = computeNextMetadata(offset, json.data.length, json.total, pageSize);
  return {
    items: toCarouselItems(items, carouselType),
    metadata: nextMetadata,
  };
}

function getPopularNewTitlesItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  // Match the website's Popular New Titles carousel: only manga
  // created in the last 30 days.
  return getOrderedMangaCarousel(
    section,
    metadata,
    "order[followedCount]",
    "prominentCarouselItem",
    formatCreatedAtSince(Date.now() - POPULAR_NEW_TITLES_WINDOW_MS),
  );
}

async function getLatestUpdatesItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  const offset: number = metadata?.offset ?? 0;

  const ratings: string[] = getRatings();
  const languages: string[] = getLanguages();
  const excludedUploaders = getBlockedUploaders();

  // Chapter first. Query the latest chapters in the user's language
  const chaptersResponse = await fetchJSON<ChapterResponse>({
    url: buildLatestChaptersUrl({
      limit: MANGA_PAGE_LIMIT,
      offset,
      languages,
      ratings,
      excludedUploaders,
    }).toString(),
    method: "GET",
  });
  assertDataArray(chaptersResponse, section.title);

  const nextMetadata = computeNextMetadata(
    offset,
    chaptersResponse.data.length,
    chaptersResponse.total,
    MANGA_PAGE_LIMIT,
  );

  const { ids: orderedMangaIds, chapterByMangaId } = collectUniqueMangaIdsFromChapters(
    chaptersResponse.data,
  );

  if (orderedMangaIds.length === 0) {
    return { items: [], metadata: nextMetadata };
  }

  const mangaResponse = await fetchJSON<SearchResponse>({
    url: buildMangaListUrl({
      limit: orderedMangaIds.length,
      ratings,
      languages,
      ids: orderedMangaIds,
    }).toString(),
    method: "GET",
  });
  assertDataArray(mangaResponse, section.title);

  // Restore chapter order, dropping any manga that came back missing.
  const items = parseMangaList(
    reorderById(mangaResponse.data, orderedMangaIds),
    getDiscoverThumbnail,
  );
  const showVolume = getShowVolume();
  const showChapter = getShowChapter();

  const carouselItems = items.flatMap((x) => {
    const chapter = chapterByMangaId.get(x.mangaId);
    if (!chapter) return [];
    const publishDate = parseDateOrEpoch(chapter.attributes?.readableAt);
    return [
      {
        chapterId: chapter.id,
        imageUrl: x.imageUrl,
        mangaId: x.mangaId,
        title: x.title,
        // No number and no title = a oneshot; show its page count like nhentai.
        subtitle:
          parseChapterTitle(chapter.attributes ?? {}, {
            compact: false,
            showVolume,
            showChapter,
          }) ||
          (showChapter
            ? chapter.attributes?.pages
              ? `${chapter.attributes.pages} pages`
              : "Oneshot"
            : ""),
        publishDate,
        contentRating: x.contentRating,
        type: "chapterUpdatesCarouselItem" as const,
      },
    ];
  });

  return {
    items: carouselItems,
    metadata: nextMetadata,
  };
}

function getRecentlyAddedItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  return getOrderedMangaCarousel(section, metadata, "order[createdAt]", "simpleCarouselItem");
}
