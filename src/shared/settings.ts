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
  return [chapter, showRating() ? rating : undefined].filter(Boolean).join(" | ");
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

  override getSections(): FormSectionElement<unknown>[] {
    const rows: FormItemElement<unknown>[] = [];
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
    return [Section("display", rows)];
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
    const hasDisplay = !!this.opts.ratingLabel || !!this.opts.sorting?.length;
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
        ...(hasDisplay
          ? [
              NavigationRow("display", {
                title: "Display & search",
                form: new DisplayForm(this.opts),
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
