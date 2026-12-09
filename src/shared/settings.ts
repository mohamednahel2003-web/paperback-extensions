/* SPDX-License-Identifier: GPL-3.0-or-later */
/*
 * Settings shared by every extension in this repo:
 *  - Home rows: show / hide and reorder the rows on the source's home page, and pick
 *    each row's layout (featured, large covers, small covers, chapter updates).
 *  - Display & search: show the rating (or likes / favourites) next to the latest
 *    chapter, and pick the sort order search opens with.
 *
 * Each extension has its own state, so these keys never clash between sources.
 */

import {
  ButtonRow,
  DiscoverSectionType,
  EditSection,
  Form,
  LabelRow,
  NavigationRow,
  Section,
  SelectRow,
  ToggleRow,
  type DiscoverSection,
  type DiscoverSectionItem,
  type PagedResults,
  type SourceManga,
  type UpdateManager,
  type FormItemElement,
  type FormSectionElement,
  type SortingOption,
} from "@paperback/types";

const ORDER_KEY = "home_rows_order";
const HIDDEN_KEY = "home_rows_hidden";
// Rows that start hidden (extras) and the user turned on.
const SHOWN_KEY = "home_rows_shown";
const LAYOUT_KEY = "home_rows_layout";
const RATING_KEY = "show_rating";
const SORT_KEY = "default_sort";
const CHAPTER_KEY = "show_chapter";
const ALT_TITLES_KEY = "alt_titles_in_synopsis";
const RELEVANCE_KEY = "relevance_search";
const SKIP_STATUS_KEY = "update_skip_status";
// Counts (the earlier percentage settings used other keys, so they don't carry over).
const SKIP_UNREAD_KEY = "update_skip_unread_count";
const SKIP_NEW_KEY = "update_skip_new_count";
const SKIP_TOTAL_KEY = "update_skip_total_count";
const SKIP_UNREAD_PCT_KEY = "update_skip_unread_percent";
const SKIP_READ_BELOW_KEY = "update_skip_read_below";
const SKIP_LINKED_KEY = "update_skip_linked";
const SKIP_READ_KEY = "update_skip_read";
const SKIP_UNREAD_ONE_KEY = "update_skip_unread_galleries";

function readStringArray(key: string): string[] {
  const value = Application.getState(key) as unknown;
  return Array.isArray(value) ? (value as unknown[]).filter((v) => typeof v === "string") : [];
}

// ---- Home rows ----

/** A home row; `hiddenByDefault` rows are extras the user can turn on in Home rows. */
export type HomeRow = DiscoverSection & { hiddenByDefault?: boolean };

function isHidden(row: HomeRow): boolean {
  if (readStringArray(HIDDEN_KEY).includes(row.id)) return true;
  return !!row.hiddenByDefault && !readStringArray(SHOWN_KEY).includes(row.id);
}

function setHidden(row: HomeRow, hidden: boolean): void {
  const hiddenIds = new Set(readStringArray(HIDDEN_KEY));
  const shownIds = new Set(readStringArray(SHOWN_KEY));
  if (hidden) {
    hiddenIds.add(row.id);
    shownIds.delete(row.id);
  } else {
    hiddenIds.delete(row.id);
    shownIds.add(row.id);
  }
  Application.setState([...hiddenIds], HIDDEN_KEY);
  Application.setState([...shownIds], SHOWN_KEY);
}

function plain(row: HomeRow): DiscoverSection {
  return { id: row.id, title: row.title, subtitle: row.subtitle, type: row.type };
}

/** The rows that are turned on, in the saved order (default layouts). */
export function visibleRows(rows: readonly HomeRow[]): DiscoverSection[] {
  return orderedRows(rows)
    .filter((row) => !isHidden(row))
    .map(plain);
}

/** Genre-style row items: each opens search with the given search metadata. */
export function tagRowItems<M extends Record<string, unknown>>(
  tags: readonly { id: string; title: string }[],
  toMetadata: (id: string) => M,
): PagedResults<DiscoverSectionItem> {
  return {
    items: tags.map((tag): DiscoverSectionItem => ({
      type: "genresCarouselItem",
      name: tag.title,
      searchQuery: { title: "", metadata: toMetadata(tag.id) as never },
    })),
    metadata: undefined,
  };
}

/** Every row in the saved order (rows added later go after, in their default order). */
function orderedRows<T extends DiscoverSection>(rows: readonly T[]): T[] {
  const order = readStringArray(ORDER_KEY);
  const position = (id: string, fallback: number) => {
    const i = order.indexOf(id);
    return i >= 0 ? i : order.length + fallback;
  };
  return rows
    .map((row, i) => ({ row, pos: position(row.id, i) }))
    .sort((a, b) => a.pos - b.pos)
    .map((x) => x.row);
}

/** The rows to show on the home page: saved order and layouts, hidden rows removed. */
export function applyHomeRows(rows: readonly HomeRow[]): DiscoverSection[] {
  return withLayouts(visibleRows(rows));
}

// ---- Row layouts ----

const LAYOUT_NAMES: Partial<Record<DiscoverSectionType, string>> = {
  [DiscoverSectionType.featured]: "Featured (wide cards)",
  [DiscoverSectionType.prominentCarousel]: "Large covers",
  [DiscoverSectionType.simpleCarousel]: "Small covers",
  [DiscoverSectionType.chapterUpdates]: "Chapter updates (list)",
};

function savedLayouts(): Record<string, number> {
  const value = Application.getState(LAYOUT_KEY) as unknown;
  return value && typeof value === "object" ? (value as Record<string, number>) : {};
}

/** The layouts a row can use. Genre rows keep theirs; only chapter rows can be a chapter list. */
function layoutChoices(row: DiscoverSection): DiscoverSectionType[] {
  if (row.type === DiscoverSectionType.genres) return [];
  const choices = [
    DiscoverSectionType.featured,
    DiscoverSectionType.prominentCarousel,
    DiscoverSectionType.simpleCarousel,
  ];
  if (row.type === DiscoverSectionType.chapterUpdates) {
    choices.push(DiscoverSectionType.chapterUpdates);
  }
  return choices;
}

/** The rows with the user's chosen layouts. */
export function withLayouts(rows: readonly DiscoverSection[]): DiscoverSection[] {
  const layouts = savedLayouts();
  return rows.map((row) => {
    const chosen = layouts[row.id];
    return chosen !== undefined && layoutChoices(row).includes(chosen)
      ? { ...row, type: chosen }
      : row;
  });
}

const LONG_TITLE = 40;

/**
 * Converts a row's items to the row's (possibly user-chosen) layout. Featured cards with a
 * long title also get the full title as their summary, so the card isn't cut at two lines.
 */
export function styleItems(
  section: DiscoverSection,
  result: PagedResults<DiscoverSectionItem>,
): PagedResults<DiscoverSectionItem> {
  return { ...result, items: result.items.map((item) => styleItem(section.type, item)) };
}

function styleItem(type: DiscoverSectionType, item: DiscoverSectionItem): DiscoverSectionItem {
  if (item.type === "genresCarouselItem") return item;
  const base = {
    mangaId: item.mangaId,
    imageUrl: item.imageUrl,
    title: item.title,
    metadata: item.metadata,
    contentRating: item.contentRating,
  };
  const label = item.type === "featuredCarouselItem" ? item.supertitle : item.subtitle;
  switch (type) {
    case DiscoverSectionType.featured: {
      const featured =
        item.type === "featuredCarouselItem"
          ? item
          : { ...base, type: "featuredCarouselItem" as const, supertitle: label };
      return !featured.summary && featured.title.length > LONG_TITLE
        ? { ...featured, summary: featured.title }
        : featured;
    }
    case DiscoverSectionType.prominentCarousel:
      return { ...base, type: "prominentCarouselItem", subtitle: label };
    case DiscoverSectionType.simpleCarousel:
      return { ...base, type: "simpleCarouselItem", subtitle: label };
    default:
      return item;
  }
}

/**
 * Settings page: one layout picker per row. `rows` is read each time the page opens, so it
 * follows Home rows (only rows that are on, in their order).
 */
export class RowLayoutForm extends Form {
  constructor(private readonly rows: () => readonly DiscoverSection[]) {
    super();
  }

  private bindHandlers(rows: readonly DiscoverSection[]): void {
    const self = this as unknown as Record<string, unknown>;
    rows.forEach((row, i) => {
      self[`layout_${i}`] = async (value: string[]): Promise<void> => {
        const layouts = savedLayouts();
        const chosen = Number(value[0]);
        if (value[0] === undefined || chosen === row.type) delete layouts[row.id];
        else layouts[row.id] = chosen;
        Application.setState(layouts, LAYOUT_KEY);
        Application.invalidateDiscoverSections();
      };
    });
  }

  async reset(): Promise<void> {
    Application.setState(undefined, LAYOUT_KEY);
    Application.invalidateDiscoverSections();
    this.reloadForm();
  }

  override getSections(): FormSectionElement<unknown>[] {
    const layouts = savedLayouts();
    const rows = this.rows();
    this.bindHandlers(rows);
    const selector = (name: string) => Application.Selector(this as never, name as never) as never;
    const pickers: FormItemElement<unknown>[] = [];
    rows.forEach((row, i) => {
      const choices = layoutChoices(row);
      if (!choices.length) return;
      const current = choices.includes(layouts[row.id]!) ? layouts[row.id]! : row.type;
      pickers.push(
        SelectRow(`layout_${row.id}`, {
          title: row.title,
          layout: "list",
          value: [String(current)],
          items: choices.map((t) => ({
            id: String(t),
            title: `${LAYOUT_NAMES[t]}${t === row.type ? " (default)" : ""}`,
          })),
          minItemCount: 1,
          maxItemCount: 1,
          onValueChange: selector(`layout_${i}`),
        }),
      );
    });
    return [
      Section(
        {
          id: "layouts",
          header: "Row layouts",
          footer:
            "Only rows turned on in Home rows are listed, in the same order. Small covers also make the row's full list (the arrow) a cover grid. Genre rows keep their layout.",
        },
        pickers,
      ),
      Section("reset_layouts", [
        ButtonRow("reset", { title: "Reset layouts to default", onSelect: selector("reset") }),
      ]),
    ];
  }
}

/** Where a Home rows page reads and saves its rows. */
export type RowListStore = {
  /** Every row, in the saved order. */
  rows(): { id: string; title: string }[];
  isOn(id: string): boolean;
  setOn(id: string, on: boolean): void;
  /** Saves the full order (every row id). */
  setOrder(ids: string[]): void;
  reset(): void;
};

/**
 * Home rows page in the app's editable-list style (as on MangaDot): hold and drag to
 * reorder, swipe to hide, tap a hidden row to bring it back.
 */
export class EditableRowsForm extends Form {
  constructor(private readonly store: RowListStore) {
    super();
  }

  private shown() {
    return this.store.rows().filter((r) => this.store.isOn(r.id));
  }

  private hiddenRows() {
    return this.store.rows().filter((r) => !this.store.isOn(r.id));
  }

  private changed(): void {
    Application.invalidateDiscoverSections();
    this.reloadForm();
  }

  async rowDidReorder(from: number, to: number): Promise<void> {
    const shown = this.shown().map((r) => r.id);
    const [moved] = shown.splice(from, 1);
    if (moved === undefined) return;
    shown.splice(to, 0, moved);
    this.store.setOrder([...shown, ...this.hiddenRows().map((r) => r.id)]);
    this.changed();
  }

  async rowDidDelete(index: number): Promise<void> {
    const row = this.shown()[index];
    if (row) this.store.setOn(row.id, false);
    this.changed();
  }

  async restore(id: string): Promise<void> {
    // Put it back at the end of the shown rows.
    const shown = this.shown().map((r) => r.id);
    const hidden = this.hiddenRows()
      .map((r) => r.id)
      .filter((x) => x !== id);
    this.store.setOn(id, true);
    this.store.setOrder([...shown, id, ...hidden]);
    this.changed();
  }

  async reset(): Promise<void> {
    this.store.reset();
    this.changed();
  }

  override getSections(): FormSectionElement<unknown>[] {
    const selector = (name: string) => Application.Selector(this as never, name as never) as never;
    const hidden = this.hiddenRows();
    const self = this as unknown as Record<string, unknown>;
    hidden.forEach((row, i) => {
      self[`restore_${i}`] = async (): Promise<void> => this.restore(row.id);
    });

    return [
      {
        ...EditSection("order", {
          id: "order",
          header: "Section order",
          footer: "Long press to reorder, swipe to hide",
          items: this.shown().map((row) => LabelRow(`row_${row.id}`, { title: row.title })),
        }),
        allowDeletion: true,
        allowReorder: true,
        onReorder: selector("rowDidReorder"),
        onDeletion: selector("rowDidDelete"),
      } as unknown as FormSectionElement<unknown>,
      ...(hidden.length
        ? [
            Section(
              { id: "hidden", header: "Hidden rows", footer: "Tap to add back" },
              hidden.map((row, i) =>
                ButtonRow(`hidden_${row.id}`, {
                  title: `+ ${row.title}`,
                  onSelect: selector(`restore_${i}`),
                }),
              ),
            ),
          ]
        : []),
      Section("reset", [
        ButtonRow("reset", { title: "Reset rows to default", onSelect: selector("reset") }),
      ]),
    ];
  }
}

/** The shared store: order, hidden and shown-extra rows in this extension's state. */
function homeRowsStore(rows: readonly HomeRow[]): RowListStore {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    rows: () => orderedRows(rows).map((r) => ({ id: r.id, title: r.title })),
    isOn: (id) => !isHidden(byId.get(id)!),
    setOn: (id, on) => setHidden(byId.get(id)!, !on),
    setOrder: (ids) => Application.setState(ids, ORDER_KEY),
    reset: () => {
      Application.setState(undefined, ORDER_KEY);
      Application.setState(undefined, HIDDEN_KEY);
      Application.setState(undefined, SHOWN_KEY);
    },
  };
}

// ---- Display & search ----

/** Whether to show the rating / likes / favourites next to the latest chapter. */
export function showRating(): boolean {
  return (Application.getState(RATING_KEY) as boolean | undefined) ?? true;
}

/** "Chapter 12 | ★ 9.1": joins the parts that exist; the rating only if enabled. */
export function subtitleWith(chapter: string | undefined, rating?: string): string {
  return [showChapter() ? chapter : undefined, showRating() ? rating : undefined]
    .filter(Boolean)
    .join(" | ");
}

/** Whether to show the latest chapter (nhentai: page count) under titles. */
export function showChapter(): boolean {
  return (Application.getState(CHAPTER_KEY) as boolean | undefined) ?? true;
}

// ---- Details ----

/** Adds "Also known as" to a title's description when that setting is on. */
export function withAltTitles(manga: SourceManga): SourceManga {
  if (Application.getState(ALT_TITLES_KEY) !== true) return manga;
  const info = manga.mangaInfo;
  const alts = [...new Set(info.secondaryTitles ?? [])].filter(
    (t) => t && t.trim() && t !== info.primaryTitle,
  );
  if (!alts.length) return manga;
  return {
    ...manga,
    mangaInfo: {
      ...info,
      synopsis: `Also known as: ${alts.join(" · ")}\n\n${info.synopsis ?? ""}`.trim(),
    },
  };
}

// ---- Search ----

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** 0 (no match) to 1 (same title): exact > starts with > contains > shared words. */
function matchScore(query: string, title: string): number {
  const q = normalize(query);
  const t = normalize(title);
  if (!q || !t) return 0;
  if (t === q) return 1;
  if (t.startsWith(q)) return 0.9;
  if (t.includes(q)) return 0.8;
  const words = q.split(" ");
  const titleWords = new Set(t.split(" "));
  return (0.7 * words.filter((w) => titleWords.has(w)).length) / words.length;
}

/**
 * Best matches first (setting on by default). Sorts within the page the site sent, keeping
 * the site's order for equal matches.
 */
export function byRelevance<T extends { title: string }>(
  query: string | undefined,
  items: T[],
): T[] {
  if (!query?.trim() || Application.getState(RELEVANCE_KEY) === false) return items;
  return items
    .map((item, i) => ({ item, i, score: matchScore(query, item.title) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.item);
}

// ---- Library updates ----

/** "Completed", "End", "Finished" -> "completed"; "On Hold" -> "hiatus"; and so on. */
function statusGroup(status: string | undefined): string {
  const s = (status ?? "").toLowerCase();
  if (/complet|finish|\bend(ed)?\b/.test(s)) return "completed";
  if (/hiatus|hold|pause/.test(s)) return "hiatus";
  if (/cancel|drop|discontinu|abandon/.test(s)) return "cancelled";
  if (s) return "ongoing";
  return "unknown";
}

const SKIP_STATUSES = [
  { id: "completed", title: "Completed" },
  { id: "hiatus", title: "On Hiatus" },
  { id: "cancelled", title: "Cancelled / Dropped" },
  { id: "ongoing", title: "Ongoing" },
];

const COUNTS = [1, 5, 10, 25, 50, 75, 100, 200];

function readCount(key: string): number {
  const value = Number(Application.getState(key) as string | undefined);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** One chapter-based skip rule (status is separate and always on its own). */
type SkipRule = {
  id: string;
  key: string;
  title: string;
  values: number[];
  /** "100+ chapters", "under 70 read", ... */
  label: (n: number) => string;
  /** Whether a title meets the rule at threshold n; false when the app doesn't know. */
  test: (m: SourceManga, n: number) => boolean;
};

const SKIP_RULES: SkipRule[] = [
  {
    id: "total",
    key: SKIP_TOTAL_KEY,
    title: "Total chapters",
    values: [50, 75, 100, 200, 300, 500, 1000],
    label: (n) => `${n}+ chapters`,
    test: (m, n) => (m.chapterCount ?? -1) >= n,
  },
  {
    id: "unread",
    key: SKIP_UNREAD_KEY,
    title: "Unread chapters",
    values: COUNTS,
    label: (n) => `${n}+ unread`,
    test: (m, n) => (m.unreadChapterCount ?? -1) >= n,
  },
  {
    id: "unread_pct",
    key: SKIP_UNREAD_PCT_KEY,
    title: "Unread share",
    values: [25, 50, 75, 100],
    label: (n) => (n === 100 ? "All unread" : `${n}%+ unread`),
    test: (m, n) =>
      !!m.chapterCount &&
      m.unreadChapterCount !== undefined &&
      (m.unreadChapterCount / m.chapterCount) * 100 >= n,
  },
  {
    id: "new",
    key: SKIP_NEW_KEY,
    title: "New chapters",
    values: COUNTS,
    label: (n) => `${n}+ new`,
    test: (m, n) => (m.newChapterCount ?? -1) >= n,
  },
  {
    id: "read_below",
    key: SKIP_READ_BELOW_KEY,
    title: "Chapters read",
    values: [1, 5, 10, 20, 25, 50, 70, 75, 100],
    // "None read" matches only unstarted titles; any other value only started ones (1 to n-1).
    label: (n) => (n === 1 ? "None read" : `1–${n - 1} read`),
    test: (m, n) => {
      if (m.chapterCount === undefined || m.unreadChapterCount === undefined) return false;
      const read = m.chapterCount - m.unreadChapterCount;
      return n === 1 ? read === 0 : read >= 1 && read < n;
    },
  },
];

/** How a source's library titles are filtered: by chapter counts, or read/unread (nhentai). */
export type UpdatesMode = "chapters" | "galleries";

/**
 * Why a library title would be skipped when checking for updates, or undefined.
 * Status and every unlinked rule skip on their own; linked rules skip only together.
 */
export function updateSkipReason(
  manga: SourceManga,
  mode: UpdatesMode = "chapters",
): string | undefined {
  if (mode === "galleries") {
    const total = manga.chapterCount ?? 1;
    const unread = manga.unreadChapterCount;
    if (unread === undefined) return undefined;
    if (Application.getState(SKIP_READ_KEY) === true && unread === 0) return "read";
    if (Application.getState(SKIP_UNREAD_ONE_KEY) === true && unread >= total) return "unread";
    return undefined;
  }

  const statuses = readStringArray(SKIP_STATUS_KEY);
  if (statuses.includes(statusGroup(manga.mangaInfo?.status))) return "status";

  const linked = new Set(readStringArray(SKIP_LINKED_KEY));
  const active = SKIP_RULES.map((rule) => ({ rule, n: readCount(rule.key) })).filter((x) => x.n);
  for (const { rule, n } of active) {
    if (!linked.has(rule.id) && rule.test(manga, n)) return rule.id;
  }
  const group = active.filter(({ rule }) => linked.has(rule.id));
  if (group.length && group.every(({ rule, n }) => rule.test(manga, n))) {
    return group.map(({ rule }) => rule.id).join("+");
  }
  return undefined;
}

/**
 * Skips library titles that match the Updates settings; the app checks the rest as usual.
 * Uses only what the app already knows, so it costs no requests.
 */
export async function skipFilteredUpdates(
  updateManager: UpdateManager,
  mode: UpdatesMode = "chapters",
): Promise<void> {
  for (const manga of updateManager.getQueuedItems()) {
    if (updateSkipReason(manga, mode)) {
      await updateManager.setUpdatePriority(manga.mangaId, "skip");
    }
  }
}

export class UpdatesForm extends Form {
  constructor(private readonly mode: UpdatesMode) {
    super();
    const self = this as unknown as Record<string, unknown>;
    for (const rule of SKIP_RULES) {
      self[`set_${rule.id}`] = async (value: string[]): Promise<void> => {
        this.save(rule.key, value[0] ?? "0");
      };
      self[`link_${rule.id}`] = async (on: boolean): Promise<void> => {
        const linked = new Set(readStringArray(SKIP_LINKED_KEY));
        if (on) linked.add(rule.id);
        else linked.delete(rule.id);
        this.save(SKIP_LINKED_KEY, [...linked]);
      };
    }
  }

  private save(key: string, value: unknown): void {
    Application.setState(value, key);
    this.reloadForm();
  }
  async setStatuses(value: string[]): Promise<void> {
    this.save(SKIP_STATUS_KEY, value);
  }
  async setSkipRead(value: boolean): Promise<void> {
    this.save(SKIP_READ_KEY, value);
  }
  async setSkipUnread(value: boolean): Promise<void> {
    this.save(SKIP_UNREAD_ONE_KEY, value);
  }

  override getSections(): FormSectionElement<unknown>[] {
    const selector = (name: string) => Application.Selector(this as never, name as never) as never;
    const footer =
      "Skipped titles aren't checked for new chapters, which makes library updates faster. Opening a title still loads its chapters.";

    if (this.mode === "galleries") {
      return [
        Section({ id: "skip", header: "Skip when checking for updates", footer }, [
          ToggleRow("skip_read", {
            title: "Skip read galleries",
            value: Application.getState(SKIP_READ_KEY) === true,
            onValueChange: Application.Selector(this as UpdatesForm, "setSkipRead"),
          }),
          ToggleRow("skip_unread", {
            title: "Skip unread galleries",
            value: Application.getState(SKIP_UNREAD_ONE_KEY) === true,
            onValueChange: Application.Selector(this as UpdatesForm, "setSkipUnread"),
          }),
        ]),
      ];
    }

    const statuses = readStringArray(SKIP_STATUS_KEY);
    const linked = new Set(readStringArray(SKIP_LINKED_KEY));
    const active = SKIP_RULES.filter((rule) => readCount(rule.key));
    const groupLabel = active
      .filter((r) => linked.has(r.id))
      .map((r) => r.label(readCount(r.key)))
      .join(" and ");

    return [
      Section({ id: "status", header: "Skip by status", footer: "Always on its own." }, [
        SelectRow("skip_status", {
          title: "Status",
          subtitle: statuses.length
            ? SKIP_STATUSES.filter((x) => statuses.includes(x.id))
                .map((x) => x.title)
                .join(", ")
            : "Off",
          layout: "list",
          value: statuses,
          items: SKIP_STATUSES,
          minItemCount: 0,
          maxItemCount: SKIP_STATUSES.length,
          onValueChange: Application.Selector(this as UpdatesForm, "setStatuses"),
        }),
      ]),
      Section(
        {
          id: "rules",
          header: "Skip by chapters",
          footer,
        },
        SKIP_RULES.map((rule) => {
          const current = readCount(rule.key);
          return SelectRow(`skip_${rule.id}`, {
            title: rule.title,
            subtitle: current ? rule.label(current) : "Off",
            layout: "list",
            value: [String(current)],
            items: [
              { id: "0", title: "Off" },
              ...rule.values.map((n) => ({ id: String(n), title: rule.label(n) })),
            ],
            minItemCount: 1,
            maxItemCount: 1,
            onValueChange: selector(`set_${rule.id}`),
          });
        }),
      ),
      ...(active.length >= 2
        ? [
            Section(
              {
                id: "linked",
                header: "Must match together",
                footer: groupLabel
                  ? `Linked settings skip a title only when all of them match: ${groupLabel}. The rest still skip on their own.`
                  : "Turn on two or more to skip only titles that match all of them, e.g. 100+ chapters and 50+ unread. Settings left off here skip on their own.",
              },
              active.map((rule) =>
                ToggleRow(`link_${rule.id}`, {
                  title: `${rule.title}: ${rule.label(readCount(rule.key))}`,
                  value: linked.has(rule.id),
                  onValueChange: selector(`link_${rule.id}`),
                }),
              ),
            ),
          ]
        : []),
    ];
  }
}

/** The sorting options with the user's default first (the app pre-selects the first). */
export function withDefaultSort(options: SortingOption[]): SortingOption[] {
  const preferred = Application.getState(SORT_KEY) as string | undefined;
  if (!preferred) return options;
  return [...options].sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred));
}

export type DisplayOptions = {
  /** Label for the rating toggle, e.g. "Show rating", "Show likes"; omit if none. */
  ratingLabel?: string;
  /** Label for the chapter toggle (default "Show latest chapter"); false if the source has none. */
  chapterLabel?: string | false;
  /** Adds the Updates page: filter by chapter counts, or read/unread for single-chapter galleries. */
  updates?: UpdatesMode;
  /** Search sort options; omit if the source has none. */
  sorting?: SortingOption[];
};

class DisplayForm extends Form {
  constructor(private readonly opts: DisplayOptions) {
    super();
  }

  async setRating(value: boolean): Promise<void> {
    Application.setState(value, RATING_KEY);
    Application.invalidateDiscoverSections();
  }

  async setSort(value: string[]): Promise<void> {
    Application.setState(value[0], SORT_KEY);
  }

  async setChapter(value: boolean): Promise<void> {
    Application.setState(value, CHAPTER_KEY);
    Application.invalidateDiscoverSections();
  }

  async setAltTitles(value: boolean): Promise<void> {
    Application.setState(value, ALT_TITLES_KEY);
  }

  async setRelevance(value: boolean): Promise<void> {
    Application.setState(value, RELEVANCE_KEY);
  }

  override getSections(): FormSectionElement<unknown>[] {
    const rows: FormItemElement<unknown>[] = [];
    if (this.opts.chapterLabel !== false) {
      rows.push(
        ToggleRow("show_chapter", {
          title: this.opts.chapterLabel ?? "Show latest chapter",
          subtitle: "Under titles on home rows and in search.",
          value: showChapter(),
          onValueChange: Application.Selector(this as DisplayForm, "setChapter"),
        }),
      );
    }
    if (this.opts.ratingLabel) {
      rows.push(
        ToggleRow("show_rating", {
          title: this.opts.ratingLabel,
          subtitle: "Shown next to the latest chapter on home rows and in search.",
          value: showRating(),
          onValueChange: Application.Selector(this as DisplayForm, "setRating"),
        }),
      );
    }
    if (this.opts.sorting?.length) {
      const preferred = (Application.getState(SORT_KEY) as string | undefined) ?? "";
      rows.push(
        SelectRow("default_sort", {
          title: "Default search sort",
          layout: "list",
          value: [this.opts.sorting.some((s) => s.id === preferred) ? preferred : ""].filter(
            Boolean,
          ),
          items: this.opts.sorting.map((s) => ({ id: s.id, title: s.label })),
          minItemCount: 0,
          maxItemCount: 1,
          onValueChange: Application.Selector(this as DisplayForm, "setSort"),
        }),
      );
    }
    return [
      Section({ id: "display", header: "Display" }, rows),
      Section({ id: "search", header: "Search & details" }, [
        ToggleRow("relevance_search", {
          title: "Best matches first",
          subtitle: "Sorts each page of search results by how well the title matches.",
          value: Application.getState(RELEVANCE_KEY) !== false,
          onValueChange: Application.Selector(this as DisplayForm, "setRelevance"),
        }),
        ToggleRow("alt_titles", {
          title: "Alt titles in description",
          subtitle: "Adds the title's other names above its description.",
          value: Application.getState(ALT_TITLES_KEY) === true,
          onValueChange: Application.Selector(this as DisplayForm, "setAltTitles"),
        }),
      ]),
    ];
  }
}

// ---- Top-level settings page ----

export type SourceSettingsOptions = DisplayOptions & {
  /** All home rows, in their default order. */
  rows: readonly HomeRow[];
  /** Source-specific pages (language, content, ...), shown after the shared ones. */
  extra?: { title: string; form: Form }[];
};

export class SourceSettingsForm extends Form {
  constructor(private readonly opts: SourceSettingsOptions) {
    super();
  }

  override getSections(): FormSectionElement<unknown>[] {
    return [
      Section("main", [
        NavigationRow("home_rows", {
          title: "Home rows",
          subtitle: "Show, hide and reorder",
          form: new EditableRowsForm(homeRowsStore(this.opts.rows)),
        }),
        NavigationRow("row_layouts", {
          title: "Row layouts",
          subtitle: "Featured, large or small covers, per row",
          form: new RowLayoutForm(() => visibleRows(this.opts.rows)),
        }),
        NavigationRow("display", {
          title: "Display & search",
          form: new DisplayForm(this.opts),
        }),
        ...(this.opts.updates
          ? [
              NavigationRow("updates", {
                title: "Updates",
                subtitle: "Skip titles when checking the library",
                form: new UpdatesForm(this.opts.updates),
              }),
            ]
          : []),
        ...(this.opts.extra ?? []).map((page, i) =>
          NavigationRow(`extra_${i}`, { title: page.title, form: page.form }),
        ),
      ]),
    ];
  }
}

/** 21895 -> "21.9K", 6815463 -> "6.8M". */
export function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}
