/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Ported to Paperback 0.9 from Seyden/community-extensions (0.8) */

export const DOMAIN = "https://asurascans.com";
export const API = "https://api.asurascans.com/api";
export const PAGE_SIZE = 20;

export type Metadata = { page?: number };

export type AsuraSearchMetadata = {
  genres?: Record<string, "included" | "excluded">;
  status?: string[];
  type?: string[];
  minChapters?: string[];
};

export interface ApiPaginationMeta {
  total?: number;
  per_page?: number;
  has_more?: boolean;
}

export interface ApiCollection<T> {
  data: T[];
  meta?: ApiPaginationMeta;
}

export interface ApiGenre {
  id: number;
  name: string;
  slug: string;
}

export interface ApiSeriesItem {
  id: number;
  slug: string;
  title: string;
  cover: string;
  latest_chapters?: { number: number; is_premium?: boolean; published_at?: string }[];
  rating?: number;
}

export interface ApiTrendingItem {
  id: number;
  slug: string;
  title: string;
  cover_url: string;
  latest_chapter_number?: number;
  rating?: number;
}

export interface ApiSeriesDetail {
  id: number;
  slug: string;
  title: string;
  alt_titles?: string[];
  description: string;
  cover: string;
  status: string;
  type?: string;
  author?: string;
  artist?: string;
  rating?: number;
  genres?: ApiGenre[];
  public_url?: string;
}

export interface ApiChapter {
  id: number;
  slug: string;
  number: number;
  title?: string;
  published_at: string;
  is_locked?: boolean;
  is_premium?: boolean;
  early_access_until?: string;
}

export interface ApiChapterDetails {
  data?: { chapter?: { pages?: { url: string }[] } };
}

export const STATUSES = [
  { id: "ongoing", title: "Ongoing" },
  { id: "completed", title: "Completed" },
  { id: "hiatus", title: "Hiatus" },
  { id: "dropped", title: "Dropped" },
];

export const TYPES = [
  { id: "manhwa", title: "Manhwa" },
  { id: "manhua", title: "Manhua" },
  { id: "manga", title: "Manga" },
];

export const MIN_CHAPTERS = [10, 20, 30, 50, 100, 150, 200, 250].map((n) => ({
  id: String(n),
  title: `${n}+`,
}));

export const SORTING_OPTIONS = [
  { id: "latest", label: "Latest Update" },
  { id: "popular", label: "Popular" },
  { id: "rating", label: "Rating" },
  { id: "newest", label: "Newest" },
  { id: "title", label: "A-Z" },
];
