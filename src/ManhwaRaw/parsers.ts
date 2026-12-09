/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Parsers for manhwa-raw.com (Madara child theme with a custom search and reader) */

import { ContentRating, type Chapter, type SourceManga, type Tag } from "@paperback/types";
import type { CheerioAPI } from "cheerio";

import { subtitleWith } from "../shared/settings";

export const DOMAIN = "https://manhwa-raw.com";

export type CardItem = {
  mangaId: string;
  title: string;
  imageUrl: string;
  subtitle: string;
  latestChapterId?: string;
};

/** "https://manhwa-raw.com/manga/reincarnator/" -> "reincarnator" */
export function slugFromUrl(url: string | undefined, segment = "manga"): string {
  const match = (url ?? "").match(new RegExp(`/${segment}/([^/?#]+)`));
  return match?.[1] ?? "";
}

/** ".../manga/reincarnator/chapter-163/" -> "chapter-163" */
export function chapterSlugFromUrl(url: string | undefined): string {
  const match = (url ?? "").match(/\/manga\/[^/]+\/([^/?#]+)/);
  return match?.[1] ?? "";
}

function absolute(url: string | undefined): string {
  const u = (url ?? "").trim();
  if (!u || u.startsWith("data:")) return "";
  if (u.startsWith("//")) return `https:${u}`;
  if (u.startsWith("/")) return `${DOMAIN}${u}`;
  return u;
}

export function parseCards($: CheerioAPI): CardItem[] {
  const items: CardItem[] = [];
  const seen = new Set<string>();

  for (const card of $("div.page-item-detail").toArray()) {
    const link = $(".post-title a, h3 a", card).last();
    const mangaId = slugFromUrl(link.attr("href"));
    if (!mangaId || seen.has(mangaId)) continue;
    seen.add(mangaId);

    const img = $("img", card).first();
    const imageUrl =
      absolute(img.attr("src")) ||
      absolute(img.attr("data-src")) ||
      absolute(img.attr("data-pic")) ||
      absolute(img.attr("data-url"));

    const chapterLink = $(".chapter-item a, span.chapter a", card).first();
    const score = $("span.score, .post-total-rating .score", card).first().text().trim();

    items.push({
      mangaId,
      title: Application.decodeHTMLEntities(link.text().trim()),
      imageUrl: encodeURI(decodeURI(imageUrl)),
      subtitle: subtitleWith(
        chapterLink.text().trim(),
        /\d/.test(score) ? `⭐${score}` : undefined,
      ),
      latestChapterId: chapterSlugFromUrl(chapterLink.attr("href")) || undefined,
    });
  }
  return items;
}

export function hasNextPage($: CheerioAPI, currentPage: number): boolean {
  const next = `/page/${currentPage + 1}/`;
  return $("a[href]")
    .toArray()
    .some((a) => ($(a).attr("href") ?? "").includes(next));
}

export function parseMangaDetails($: CheerioAPI, mangaId: string): SourceManga {
  const h1 = $("div.post-title h1, h1").first().clone();
  h1.children().remove();
  const ogTitle = ($('meta[property="og:title"]').attr("content") ?? "").replace(
    /\s*[-|]\s*Manhwa-raw.*$/i,
    "",
  );
  const title = h1.text().trim() || ogTitle || mangaId;

  const fact = (heading: string): string | undefined => {
    for (const item of $(".post-content_item").toArray()) {
      const label = $(".summary-heading", item).text().trim().toLowerCase();
      if (label.startsWith(heading)) {
        return $(".summary-content", item).text().replace(/\s+/g, " ").trim() || undefined;
      }
    }
    return undefined;
  };

  const tags: Tag[] = [];
  for (const a of $(".genres-content a").toArray()) {
    const id = slugFromUrl($(a).attr("href"), "manga-genre");
    const label = $(a).text().trim();
    if (id && label && !tags.some((t) => t.id === id)) tags.push({ id, title: label });
  }

  const synopsis =
    $(".description-summary, .summary__content, .manga-excerpt").first().text().trim() ||
    ($('meta[property="og:description"]').attr("content") ?? "").trim();

  const alt = fact("alternative");
  const rating = Number($("#averagerate").first().text().trim());
  const status = (fact("status") ?? "").toLowerCase();
  const cover = $(".summary_image img").first();

  const shareUrl = `${DOMAIN}/manga/${mangaId}/`;
  return {
    mangaId,
    mangaInfo: {
      primaryTitle: Application.decodeHTMLEntities(title),
      secondaryTitles: alt
        ? alt
            .split(/[,;/]/)
            .map((s) => Application.decodeHTMLEntities(s.trim()))
            .filter((s) => s && s !== title)
        : [],
      thumbnailUrl: absolute(cover.attr("src")) || absolute(cover.attr("data-pic")),
      // Chapters are read on the site (images are encrypted), so lead with a direct link.
      synopsis: `Read on site: ${shareUrl}\n\n${Application.decodeHTMLEntities(synopsis)}`,
      author: fact("author"),
      artist: fact("artist"),
      status: status.includes("complet") || status.includes("end") ? "Completed" : "Ongoing",
      rating: Number.isFinite(rating) && rating > 0 ? rating / 5 : undefined,
      contentRating: ContentRating.ADULT,
      tagGroups: tags.length ? [{ id: "genres", title: "Genres", tags }] : [],
      shareUrl,
    },
  };
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Chapter dates are shown as "MM/DD" with no year, newest first. The year is
 * inferred by walking the list: whenever a date would be later than the newer
 * chapter above it, it belongs to the previous year.
 */
export function parseChapters(
  $: CheerioAPI,
  sourceManga: SourceManga,
  now = new Date(),
): Chapter[] {
  const raw: { chapterId: string; title: string; chapNum: number; publishDate: Date }[] = [];
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let year = now.getUTCFullYear();
  let newer = today.getTime() + DAY;

  for (const li of $("li.wp-manga-chapter").toArray()) {
    const link = $("a[href]", li).first();
    const chapterId = chapterSlugFromUrl(link.attr("href"));
    if (!chapterId || raw.some((c) => c.chapterId === chapterId)) continue;

    const name = link.text().replace(/\s+/g, " ").trim();
    const m = (name.match(/(\d+(?:\.\d+)?)/) ?? chapterId.match(/(\d+(?:[.-]\d+)?)/))?.[1];
    const chapNum = m ? Number(m.replace("-", ".")) : 0;

    const dateText = $(".chapter-release-date", li).first().text().trim();
    let publishDate: Date;
    const md = dateText.match(/^(\d{1,2})\/(\d{1,2})$/);
    const full = dateText.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (full) {
      publishDate = new Date(Date.UTC(Number(full[3]), Number(full[1]) - 1, Number(full[2])));
      year = publishDate.getUTCFullYear();
    } else if (md) {
      const month = Number(md[1]) - 1;
      const day = Number(md[2]);
      publishDate = new Date(Date.UTC(year, month, day));
      while (publishDate.getTime() > newer && year > 2000) {
        year--;
        publishDate = new Date(Date.UTC(year, month, day));
      }
    } else if ($(".c-new-tag", li).length > 0 || dateText === "") {
      // "Newly Published!" badge: use today (stable for the day, not the load time).
      publishDate = new Date(Math.min(today.getTime(), newer));
    } else {
      const parsed = new Date(dateText);
      publishDate = isNaN(parsed.getTime()) ? new Date(0) : parsed;
    }
    if (publishDate.getTime() > 0) newer = publishDate.getTime();

    raw.push({ chapterId, title: name, chapNum, publishDate });
  }

  raw.sort((a, b) => b.chapNum - a.chapNum || b.publishDate.getTime() - a.publishDate.getTime());
  return raw.map((c, i) => ({
    chapterId: c.chapterId,
    sourceManga,
    langCode: "ko",
    chapNum: c.chapNum,
    title: Application.decodeHTMLEntities(c.title),
    publishDate: c.publishDate,
    sortingIndex: raw.length - i,
    volume: 0,
  }));
}
