/* SPDX-License-Identifier: GPL-3.0-or-later */
/*
 * Settings shared by every extension in this repo:
 *  - Home rows: show / hide and reorder the rows on the source's home page.
 *  - Display & search: show the rating (or likes / favourites) next to the latest
 *    chapter, and pick the sort order search opens with.
 *
 * Each extension has its own state, so these keys never clash between sources.
 */

import {
  ButtonRow,
  Form,
  LabelRow,
  NavigationRow,
  Section,
  SelectRow,
  ToggleRow,
  type DiscoverSection,
  type FormItemElement,
  type FormSectionElement,
  type SortingOption,
} from "@paperback/types";

const ORDER_KEY = "home_rows_order";
const HIDDEN_KEY = "home_rows_hidden";
const RATING_KEY = "show_rating";
const SORT_KEY = "default_sort";

function readStringArray(key: string): string[] {
  const value = Application.getState(key) as unknown;
  return Array.isArray(value) ? (value as unknown[]).filter((v) => typeof v === "string") : [];
}

// ---- Home rows ----

/** Every row in the saved order (rows added later go after, in their default order). */
function orderedRows(rows: readonly DiscoverSection[]): DiscoverSection[] {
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

/** The rows to show on the home page: saved order, hidden rows removed. */
export function applyHomeRows(rows: readonly DiscoverSection[]): DiscoverSection[] {
  const hidden = new Set(readStringArray(HIDDEN_KEY));
  return orderedRows(rows).filter((row) => !hidden.has(row.id));
}

class HomeRowsForm extends Form {
  constructor(private readonly rows: readonly DiscoverSection[]) {
    super();
    this.bindHandlers();
  }

  // Application.Selector needs a named method per row, so handlers are attached
  // dynamically (and re-attached after a reorder).
  private bindHandlers(): void {
    const self = this as unknown as Record<string, unknown>;
    const current = orderedRows(this.rows);
    current.forEach((row, i) => {
      self[`toggle_${i}`] = async (visible: boolean): Promise<void> => {
        const hidden = new Set(readStringArray(HIDDEN_KEY));
        if (visible) hidden.delete(row.id);
        else hidden.add(row.id);
        Application.setState([...hidden], HIDDEN_KEY);
        Application.invalidateDiscoverSections();
      };
      self[`up_${i}`] = async (): Promise<void> => this.move(i, i - 1);
      self[`down_${i}`] = async (): Promise<void> => this.move(i, i + 1);
    });
  }

  private async move(from: number, to: number): Promise<void> {
    const ids = orderedRows(this.rows).map((r) => r.id);
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    Application.setState(ids, ORDER_KEY);
    Application.invalidateDiscoverSections();
    this.bindHandlers();
    this.reloadForm();
  }

  async reset(): Promise<void> {
    Application.setState(undefined, ORDER_KEY);
    Application.setState(undefined, HIDDEN_KEY);
    Application.invalidateDiscoverSections();
    this.bindHandlers();
    this.reloadForm();
  }

  override getSections(): FormSectionElement<unknown>[] {
    const hidden = new Set(readStringArray(HIDDEN_KEY));
    const current = orderedRows(this.rows);
    const selector = (name: string) => Application.Selector(this as never, name as never) as never;

    const orderRows: FormItemElement<unknown>[] = [];
    current.forEach((row, i) => {
      orderRows.push(LabelRow(`label_${i}`, { title: `${i + 1}. ${row.title}` }));
      if (i > 0) {
        orderRows.push(ButtonRow(`up_${i}`, { title: `↑ Move up`, onSelect: selector(`up_${i}`) }));
      }
      if (i < current.length - 1) {
        orderRows.push(
          ButtonRow(`down_${i}`, { title: `↓ Move down`, onSelect: selector(`down_${i}`) }),
        );
      }
    });

    return [
      Section(
        { id: "visible", header: "Show on home", footer: "Turn a row off to hide it." },
        current.map((row, i) =>
          ToggleRow(`visible_${row.id}`, {
            title: row.title,
            value: !hidden.has(row.id),
            onValueChange: selector(`toggle_${i}`),
          }),
        ),
      ),
      Section({ id: "order", header: "Order" }, orderRows),
      Section("reset", [
        ButtonRow("reset", { title: "Reset rows to default", onSelect: selector("reset") }),
      ]),
    ];
  }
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
  rows: readonly DiscoverSection[];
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
          form: new HomeRowsForm(this.opts.rows),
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
