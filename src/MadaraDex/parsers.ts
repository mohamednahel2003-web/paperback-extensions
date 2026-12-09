/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Parsers for madaradex.org's custom "madaradex-reader" theme */

import { ContentRating, type Chapter, type SourceManga, type Tag } from "@paperback/types";
import type { CheerioAPI } from "cheerio";

export const DOMAIN = "https://madaradex.org";

export type CardItem = {
  mangaId: string;
  title: string;
  imageUrl: string;
  subtitle: string;
  latestChapterId?: string;
  latestChapterDate?: Date;
  /** "★ 4.5" if rated, else "👁 150K" views. */
  rating?: string;
};

type LocalContext = {
  id?: number;
  title?: string;
  author?: string;
  artist?: string;
  cover?: string;
  type?: string;
  status?: string;
  nsfw?: boolean;
  aliases?: string[];
};

/** "https://madaradex.org/title/eleceed/" -> "eleceed" */
export function slugFromUrl(url: string | undefined, segment = "title"): string {
  const match = (url ?? "").match(new RegExp(`/${segment}/([^/?#]+)`));
  return match?.[1] ?? "";
}

/** "https://madaradex.org/title/eleceed/chapter430/" -> "chapter430" */
export function chapterSlugFromUrl(url: string | undefined): string {
  const match = (url ?? "").match(/\/title\/[^/]+\/([^/?#]+)/);
  return match?.[1] ?? "";
}

function absolute(url: string | undefined): string {
  if (!url) return "";
  if (url.startsWith("//")) return `https:${url}`;
  if (url.startsWith("/")) return `${DOMAIN}${url}`;
  return url;
}

export function parseCards($: CheerioAPI): CardItem[] {
  const items: CardItem[] = [];
  const seen = new Set<string>();

  for (const card of $("article.mdxr-card").toArray()) {
    const link = $("h3 a", card).first();
    const mangaId = slugFromUrl(link.attr("href"));
    if (!mangaId || seen.has(mangaId)) continue;
    seen.add(mangaId);

    const img = $("img.mdxr-cover, .mdxr-card-art img", card).first();
    const latest = $(".mdxr-chapter-shortcut-name", card).first().text().trim();
    const count = $(".mdxr-card-count", card).first().text().trim();
    const latestLink = $("a.mdxr-chapter-button", card).first();
    const releaseAt = Number($("time[data-release-at]", latestLink).attr("data-release-at"));
    const score = $(".mdxr-card-rating", card).first().text().trim();
    const views = $(".mdxr-card-views span:not(.screen-reader-text)", card).first().text().trim();

    items.push({
      mangaId,
      title: Application.decodeHTMLEntities(link.attr("title") ?? link.text().trim()),
      imageUrl: absolute(img.attr("src") ?? img.attr("data-src")),
      subtitle: latest || count,
      latestChapterId: chapterSlugFromUrl(latestLink.attr("href")) || undefined,
      latestChapterDate: releaseAt > 0 ? new Date(releaseAt * 1000) : undefined,
      rating: /\d/.test(score) ? `★ ${score}` : views ? `👁 ${views}` : undefined,
    });
  }
  return items;
}

export function hasNextPage($: CheerioAPI): boolean {
  return $('a[rel="next"]').length > 0;
}

export function parseMangaDetails($: CheerioAPI, mangaId: string): SourceManga {
  let ctx: LocalContext = {};
  try {
    ctx = JSON.parse($(".mdxr-local-controls").attr("data-local-context") ?? "{}") as LocalContext;
  } catch {
    ctx = {};
  }

  const title = ctx.title ?? $("#mdxr-series-title").text().trim();
  const fact = (name: string) =>
    $(`[data-detail-row="${name}"] dd`).first().text().trim() || undefined;

  const synopsis = $("#mdxr-summary-text, .description-summary")
    .first()
    .find("br")
    .replaceWith("\n")
    .end()
    .text()
    .trim();

  const tags: Tag[] = [];
  for (const a of $('[data-term-group="genres"] a.mdxr-detail-term').toArray()) {
    const id = slugFromUrl($(a).attr("href"), "genre");
    const label = $(a).text().trim();
    if (id && label && !tags.some((t) => t.id === id)) tags.push({ id, title: label });
  }

  const ratingText = $("[data-rating-average]").first().text().trim();
  const rating = Number(ratingText);

  const nsfw =
    ctx.nsfw === true ||
    tags.some((t) => ["adult", "mature", "smut", "hentai"].includes(t.title.toLowerCase()));

  const status = (ctx.status ?? fact("status") ?? "").toLowerCase();

  return {
    mangaId,
    mangaInfo: {
      primaryTitle: Application.decodeHTMLEntities(title),
      secondaryTitles: (ctx.aliases ?? []).map((a) => Application.decodeHTMLEntities(a)),
      thumbnailUrl: absolute(ctx.cover ?? $(".mdxr-series-cover img").attr("src")),
      // Chapters can only be read on the site, so lead with a direct link to the title.
      synopsis: `Read on site: ${DOMAIN}/title/${mangaId}/\n\n${Application.decodeHTMLEntities(synopsis)}`,
      author: ctx.author ?? fact("author"),
      artist: ctx.artist ?? fact("artist"),
      status: status.includes("complete") || status === "end" ? "Completed" : "Ongoing",
      rating: Number.isFinite(rating) && rating > 0 ? rating / 5 : undefined,
      contentRating: nsfw ? ContentRating.ADULT : ContentRating.MATURE,
      tagGroups: tags.length ? [{ id: "genres", title: "Genres", tags }] : [],
      shareUrl: `${DOMAIN}/title/${mangaId}/`,
    },
  };
}

export type RawChapter = {
  chapterId: string;
  title: string;
  chapNum: number;
  publishDate: Date;
};

/**
 * Parses one page of the chapter list.
 * Dates come from the unix `data-chapter-release` attribute (falls back to the
 * <time datetime>), so they no longer default to "now" on every refresh.
 */
export function parseChapterPage($: CheerioAPI): RawChapter[] {
  const chapters: RawChapter[] = [];

  for (const li of $("li.wp-manga-chapter").toArray()) {
    const link = $("a[href]", li).first();
    const chapterId = chapterSlugFromUrl(link.attr("href"));
    if (!chapterId) continue;

    const nameEl = $(".mdxr-chapter-name", li).first();
    const name = (nameEl.attr("data-original-chapter-name") ?? nameEl.text()).trim();

    let chapNum = Number(nameEl.attr("data-chapter-number"));
    if (!Number.isFinite(chapNum)) {
      const m = (name + " " + chapterId).match(/(\d+(?:[.-]\d+)?)/);
      chapNum = m?.[1] ? Number(m[1].replace("-", ".")) : 0;
    }

    let publishDate: Date | undefined;
    const release = Number(nameEl.attr("data-chapter-release"));
    if (Number.isFinite(release) && release > 0) {
      publishDate = new Date(release * 1000);
    } else {
      const dt = $("time.chapter-release-date", li).attr("datetime");
      if (dt) publishDate = new Date(dt.replace(" ", "T"));
    }

    chapters.push({
      chapterId,
      title: Application.decodeHTMLEntities(name),
      chapNum,
      // An unknown date is left in the past rather than "now", so updates aren't faked.
      publishDate: publishDate && !isNaN(publishDate.getTime()) ? publishDate : new Date(0),
    });
  }
  return chapters;
}

export function toChapters(raw: RawChapter[], sourceManga: SourceManga): Chapter[] {
  // De-duplicate, then order strictly by chapter number (ties: newest release first)
  // so sortingIndex is stable between refreshes.
  const unique = [...new Map(raw.map((c) => [c.chapterId, c])).values()];
  unique.sort((a, b) => b.chapNum - a.chapNum || b.publishDate.getTime() - a.publishDate.getTime());

  return unique.map((c, i) => ({
    chapterId: c.chapterId,
    sourceManga,
    langCode: "en",
    chapNum: c.chapNum,
    title: c.title,
    publishDate: c.publishDate,
    sortingIndex: unique.length - i,
    volume: 0,
  }));
}

export function parseGenres($: CheerioAPI): Tag[] {
  const tags: Tag[] = [];
  for (const label of $("label[data-genre-fallback]").toArray()) {
    const name = $(label).find("select").attr("name") ?? "";
    const id = name.match(/genre_state\[(\d+)\]/)?.[1];
    const title = $(label).clone().children().remove().end().text().trim();
    if (id && title) tags.push({ id, title });
  }
  return tags;
}
