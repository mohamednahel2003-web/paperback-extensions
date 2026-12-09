/* eslint-disable @typescript-eslint/no-unused-expressions */
import type {
  Form,
  Chapter,
  ChapterProviding,
  DiscoverSectionProviding,
  SourceManga,
} from "@paperback/types";
import { expect } from "chai";

import type { TestSuite } from "./suite.js";

/**
 * Checks that a chapter list is complete, dated from the site (not "now"),
 * and has a stable, strictly ordered sortingIndex.
 */
export function registerChapterListChecks(
  suite: TestSuite,
  extension: ChapterProviding,
  mangaId: string,
  minChapters: number,
) {
  suite.test(`chapterList(${mangaId})`, (async () => {
    const sourceManga = { mangaId } as SourceManga;
    const first = await extension.getChapters(sourceManga);
    const second = await extension.getChapters(sourceManga);

    expect(first.length).to.be.at.least(minChapters);

    const now = Date.now();
    const datedNow = first.filter(
      (c: Chapter) => c.publishDate && Math.abs(now - c.publishDate.getTime()) < 60_000,
    );
    expect(datedNow.length, "chapters dated 'now'").to.be.at.most(2);

    const idx = first.map((c) => c.sortingIndex ?? 0);
    for (let i = 1; i < idx.length; i++) expect(idx[i - 1]).to.be.greaterThan(idx[i]!);

    expect(second.map((c) => `${c.chapterId}:${c.sortingIndex}`)).to.deep.equal(
      first.map((c) => `${c.chapterId}:${c.sortingIndex}`),
    );

    return {
      count: first.length,
      newest: { id: first[0]?.chapterId, num: first[0]?.chapNum, date: first[0]?.publishDate },
      oldest: {
        id: first.at(-1)?.chapterId,
        num: first.at(-1)?.chapNum,
        date: first.at(-1)?.publishDate,
      },
    };
  }) as unknown as () => Promise<void>);
}

/** Checks a discover section returns items and reports the first one. */
export function registerDiscoverCheck(
  suite: TestSuite,
  extension: DiscoverSectionProviding,
  sectionId: string,
) {
  suite.test(`discover(${sectionId})`, (async () => {
    const sections = await extension.getDiscoverSections();
    const section = sections.find((s) => s.id === sectionId);
    expect(section, "section exists").to.not.be.undefined;
    const result = await extension.getDiscoverSectionItems(section!, undefined);
    expect(result.items).to.not.be.empty;
    return result.items[0];
  }) as unknown as () => Promise<void>);
}

/**
 * Loads the first page of every home (discover) section and checks that the items
 * carry a subtitle (latest chapter, page count, ...). Returns a short report.
 */
export function registerHomeRowsCheck(suite: TestSuite, extension: DiscoverSectionProviding) {
  suite.test("homeRows", (async () => {
    const report: string[] = [];
    for (const section of await extension.getDiscoverSections()) {
      const { items } = await extension.getDiscoverSectionItems(section, undefined);
      const sample = items.slice(0, 3).map((i) => {
        const x = i as { title?: string; subtitle?: string; supertitle?: string };
        return `${x.title ?? ""} [${x.subtitle ?? x.supertitle ?? ""}]`;
      });
      const blank = items.filter((i) => {
        const x = i as { subtitle?: string; supertitle?: string };
        return !(x.subtitle ?? x.supertitle);
      }).length;
      report.push(`${section.id} (${items.length}, blank ${blank}): ${sample.join(" ; ")}`);
    }
    return report.join("\n");
  }) as unknown as () => Promise<void>);
}

/** Opens the settings page and every page it links to, so a broken form fails here. */
export function registerSettingsCheck(
  suite: TestSuite,
  extension: { getSettingsForm(): Promise<Form> },
) {
  suite.test("settingsForm", (async () => {
    const titles: string[] = [];
    const visit = (form: Form, depth: number) => {
      for (const section of form.getSections()) {
        const items = (section as { items?: unknown[] }).items ?? [];
        for (const item of items) {
          const row = item as { type?: string; title?: string; form?: Form };
          if (row.type === "navigationRow" && row.form && depth < 3) {
            titles.push(row.title ?? "?");
            visit(row.form, depth + 1);
          }
        }
      }
    };
    visit(await extension.getSettingsForm(), 0);
    return `pages: ${titles.join(", ")}`;
  }) as unknown as () => Promise<void>);
}

/** Switches the first row to each layout and checks the items come back in that layout. */
export function registerRowLayoutCheck(suite: TestSuite, extension: DiscoverSectionProviding) {
  suite.test("rowLayouts", (async () => {
    const report: string[] = [];
    const first = (await extension.getDiscoverSections()).find((s) => s.type !== 4);
    if (!first) return "no rows";
    const wanted = {
      0: "featuredCarouselItem",
      1: "simpleCarouselItem",
      2: "prominentCarouselItem",
    };
    try {
      for (const [type, itemType] of Object.entries(wanted)) {
        Application.setState({ [first.id]: Number(type) }, "home_rows_layout");
        const row = (await extension.getDiscoverSections()).find((s) => s.id === first.id)!;
        expect(row.type, "row type").to.equal(Number(type));
        const items = (await extension.getDiscoverSectionItems(row, undefined)).items;
        expect(
          items.every((i) => i.type === itemType),
          `${first.id} as ${itemType}`,
        ).to.be.true;
        const sample = items[0] as { title?: string; summary?: string };
        report.push(`${itemType}: ${items.length}${sample.summary ? " (summary)" : ""}`);
      }
    } finally {
      Application.setState(undefined, "home_rows_layout");
    }
    return `${first.id} -> ${report.join(", ")}`;
  }) as unknown as () => Promise<void>);
}

/** Taps the first bubble of every genre row and checks its search finds titles. */
export function registerGenreRowsCheck(
  suite: TestSuite,
  extension: DiscoverSectionProviding & {
    getSearchResults(
      query: unknown,
      metadata: unknown,
      sort: unknown,
    ): Promise<{ items: unknown[] }>;
  },
) {
  suite.test("genreRows", (async () => {
    const report: string[] = [];
    for (const section of await extension.getDiscoverSections()) {
      if (section.type !== 4) continue;
      const items = (await extension.getDiscoverSectionItems(section, undefined)).items;
      const first = items[0] as { name?: string; searchQuery?: unknown } | undefined;
      expect(first?.searchQuery, `${section.id} has bubbles`).to.exist;
      // The app sends the first sorting option, so do the same.
      const sort = (await extension.getSortingOptions?.(first!.searchQuery))?.[0];
      const results = await extension.getSearchResults(first!.searchQuery, undefined, sort);
      expect(results.items.length, `${section.id}: ${first!.name}`).to.be.greaterThan(0);
      report.push(
        `${section.id}: ${items.length} bubbles, "${first!.name}" -> ${results.items.length}`,
      );
    }
    return report.join(" | ") || "no genre rows";
  }) as unknown as () => Promise<void>);
}

/** Turns on every extra row (hidden by default) and loads each one. */
export function registerExtraRowsCheck(
  suite: TestSuite,
  extension: DiscoverSectionProviding & { getSettingsForm(): Promise<Form> },
) {
  suite.test("extraRows", (async () => {
    const ids: string[] = [];
    const visit = (form: Form, depth: number) => {
      for (const section of form.getSections()) {
        for (const item of (section as { items?: unknown[] }).items ?? []) {
          const row = item as { id?: string; type?: string; form?: Form };
          const m = row.id?.match(/^(?:row|hidden)_(.+)$/);
          if (m) ids.push(m[1]!);
          if (row.type === "navigationRow" && row.form && depth < 2) visit(row.form, depth + 1);
        }
      }
    };
    visit(await extension.getSettingsForm(), 0);
    const before = new Set((await extension.getDiscoverSections()).map((s) => s.id));
    Application.setState(ids, "home_rows_shown");
    for (const key of ["tags_theme", "tags_format", "demographics"]) {
      Application.setState(true, `${key}_enabled`);
    }
    const report: string[] = [];
    try {
      for (const section of await extension.getDiscoverSections()) {
        if (before.has(section.id)) continue;
        const items = (await extension.getDiscoverSectionItems(section, undefined)).items;
        expect(items.length, section.id).to.be.greaterThan(0);
        const first = items[0] as { title?: string; name?: string; subtitle?: string };
        report.push(
          `${section.title} (${items.length}): ${first.title ?? first.name} [${first.subtitle ?? ""}]`,
        );
      }
    } finally {
      Application.setState(undefined, "home_rows_shown");
    }
    return report.join(" | ") || "no extra rows";
  }) as unknown as () => Promise<void>);
}

type EditableRows = Form & {
  rowDidDelete(i: number): Promise<void>;
  rowDidReorder(from: number, to: number): Promise<void>;
  restore(id: string): Promise<void>;
  reset(): Promise<void>;
};

/** Hides, restores and drags a row on the Home rows page; the home page must follow. */
export function registerHomeRowsEditCheck(
  suite: TestSuite,
  extension: DiscoverSectionProviding & { getSettingsForm(): Promise<Form> },
) {
  suite.test("homeRowsEditing", (async () => {
    let page: EditableRows | undefined;
    const find = (form: Form, depth: number) => {
      for (const section of form.getSections()) {
        for (const item of (section as { items?: unknown[] }).items ?? []) {
          const row = item as { type?: string; form?: Form };
          if (row.type !== "navigationRow" || !row.form) continue;
          if ("rowDidReorder" in row.form && "restore" in row.form) page = row.form as EditableRows;
          else if (depth < 2) find(row.form, depth + 1);
        }
      }
    };
    find(await extension.getSettingsForm(), 0);
    if (!page) return "no editable Home rows page";
    const ids = async () => (await extension.getDiscoverSections()).map((s) => s.id);
    const start = await ids();
    const first = start[0]!;
    try {
      await page.rowDidDelete(0);
      expect(await ids(), "hidden").to.not.include(first);
      await page.restore(first);
      expect((await ids()).at(-1), "restored at end").to.equal(first);
      await page.rowDidReorder(start.length - 1, 0);
      expect(await ids(), "dragged back").to.deep.equal(start);
    } finally {
      await page.reset();
    }
    return `${start.length} rows: hide, restore and drag of "${first}" ok`;
  }) as unknown as () => Promise<void>);
}

type FullExtension = DiscoverSectionProviding & {
  getSearchResults(
    query: unknown,
    metadata: unknown,
    sort: unknown,
  ): Promise<{
    items: { mangaId: string; title: string; subtitle?: string }[];
  }>;
  getSortingOptions?(query?: unknown): Promise<unknown[]>;
  getMangaDetails(id: string): Promise<SourceManga>;
  processTitlesForUpdates?(manager: unknown): Promise<void>;
};

/** Best-match search, alt titles, the chapter toggle and update skipping. */
export function registerDisplayOptionsCheck(
  suite: TestSuite,
  extension: FullExtension,
  mode: "chapters" | "galleries" = "chapters",
) {
  suite.test("displayOptions", (async () => {
    const report: string[] = [];
    const row = (await extension.getDiscoverSections()).find((s) => s.type !== 4)!;
    const firstItems = async () =>
      (await extension.getDiscoverSectionItems(row, undefined)).items as {
        mangaId: string;
        title: string;
        subtitle?: string;
        supertitle?: string;
      }[];
    const items = await firstItems();
    const target = items[0]!;

    // Best matches first: searching a title's first words puts that title near the top.
    const query = target.title.split(/\s+/).slice(0, 3).join(" ");
    const sort = (await extension.getSortingOptions?.({ title: query }))?.[0];
    const found = await extension.getSearchResults({ title: query }, undefined, sort);
    const rank = found.items.findIndex((i) => i.title === target.title);
    report.push(`search "${query}": match #${rank + 1} of ${found.items.length}`);

    // Alt titles in description.
    Application.setState(true, "alt_titles_in_synopsis");
    try {
      const details = await extension.getMangaDetails(target.mangaId);
      const alts = details.mangaInfo.secondaryTitles?.length ?? 0;
      const has = details.mangaInfo.synopsis.startsWith("Also known as");
      if (alts) expect(has, "alt titles added").to.be.true;
      report.push(`alt titles: ${alts ? (has ? "added" : "MISSING") : "none on this title"}`);
    } finally {
      Application.setState(undefined, "alt_titles_in_synopsis");
    }

    // Show latest chapter off: subtitles lose the chapter part.
    Application.setState(false, "show_chapter");
    try {
      const after = (await firstItems())[0] as { subtitle?: string; supertitle?: string };
      const label = (i: { subtitle?: string; supertitle?: string }) =>
        i.subtitle ?? i.supertitle ?? "";
      report.push(`chapter off: "${label(target)}" -> "${label(after)}"`);
    } finally {
      Application.setState(undefined, "show_chapter");
    }

    // Update skipping with a fake library.
    if (extension.processTitlesForUpdates) {
      const fake = (id: string, status: string, total: number, unread: number, fresh = 0) => ({
        mangaId: id,
        mangaInfo: {
          status,
          primaryTitle: id,
          secondaryTitles: [],
          synopsis: "",
          thumbnailUrl: "",
        },
        chapterCount: total,
        unreadChapterCount: unread,
        newChapterCount: fresh,
      });
      const run = async (state: Record<string, unknown>, queue: ReturnType<typeof fake>[]) => {
        const skipped: string[] = [];
        for (const [k, v] of Object.entries(state)) Application.setState(v, k);
        try {
          await extension.processTitlesForUpdates!({
            getQueuedItems: () => queue,
            setUpdatePriority: async (id: string, p: string) => {
              if (p === "skip") skipped.push(id);
            },
          });
        } finally {
          for (const k of Object.keys(state)) Application.setState(undefined, k);
        }
        return skipped;
      };

      if (mode === "galleries") {
        const queue = [fake("read", "Completed", 1, 0), fake("unread", "Completed", 1, 1)];
        expect(await run({ update_skip_read: true }, queue), "skip read").to.deep.equal(["read"]);
        expect(
          await run({ update_skip_unread_galleries: true }, queue),
          "skip unread",
        ).to.deep.equal(["unread"]);
        expect(await run({}, queue), "nothing on").to.deep.equal([]);
        report.push("updates: read / unread galleries ok");
      } else {
        const queue = [
          fake("big-behind", "Ongoing", 150, 60), // 150 ch, 90 read, 60 unread
          fake("big-caught-up", "Ongoing", 150, 2), // 148 read
          fake("small-behind", "Ongoing", 40, 30), // 10 read, 75% unread
          fake("done", "Completed", 20, 0),
          fake("hold", "On Hold", 20, 0, 55),
          fake("unstarted", "Ongoing", 30, 30), // nothing read
        ];
        // 100+ chapters AND 50+ unread linked; status Completed stays on its own.
        const linked = await run(
          {
            update_skip_total_count: "100",
            update_skip_unread_count: "50",
            update_skip_linked: ["total", "unread"],
            update_skip_status: ["completed"],
          },
          queue,
        );
        expect(linked, "linked pair + status").to.deep.equal(["big-behind", "done"]);
        // Same two, not linked: each skips on its own.
        const separate = await run(
          { update_skip_total_count: "100", update_skip_unread_count: "50" },
          queue,
        );
        expect(separate, "independent").to.deep.equal(["big-behind", "big-caught-up"]);
        // Linked pair plus an independent rule (50+ new).
        const mixed = await run(
          {
            update_skip_total_count: "100",
            update_skip_unread_count: "50",
            update_skip_new_count: "50",
            update_skip_linked: ["total", "unread"],
          },
          queue,
        );
        expect(mixed, "linked + independent").to.deep.equal(["big-behind", "hold"]);
        // Read fewer than 70, and 75%+ unread.
        const readBelow = await run({ update_skip_read_below: "70" }, queue);
        expect(readBelow, "under 70 read").to.deep.equal(["small-behind", "done", "hold"]);
        const pct = await run({ update_skip_unread_percent: "75" }, queue);
        expect(pct, "75%+ unread").to.deep.equal(["small-behind", "unstarted"]);
        // 1-19 read only; unstarted titles need "None read".
        const under20 = await run({ update_skip_read_below: "20" }, queue);
        expect(under20, "1-19 read").to.deep.equal(["small-behind"]);
        const none = await run({ update_skip_read_below: "1" }, queue);
        expect(none, "none read").to.deep.equal(["unstarted"]);
        report.push(
          `updates: linked=${linked.join(",")} separate=${separate.join(",")} mixed=${mixed.join(",")} under70=${readBelow.join(",")} 75%=${pct.join(",")} 1-19=${under20.join(",")} none=${none.join(",")}`,
        );
      }
    }
    return report.join(" | ");
  }) as unknown as () => Promise<void>);
}

/** Real titles in a fake library: with "skip Completed" on, only the completed one is skipped. */
export function registerUpdateSkipCheck(
  suite: TestSuite,
  extension: DiscoverSectionProviding & {
    processTitlesForUpdates(manager: unknown): Promise<void>;
  },
) {
  suite.test("updateSkipping", (async () => {
    const row = (await extension.getDiscoverSections()).find((s) => s.type !== 4)!;
    const items = (await extension.getDiscoverSectionItems(row, undefined)).items as {
      mangaId: string;
    }[];
    const [a, b] = [items[0]!.mangaId, items[1]!.mangaId];
    const fake = (id: string, status: string) => ({
      mangaId: id,
      mangaInfo: { status, primaryTitle: id, secondaryTitles: [], synopsis: "", thumbnailUrl: "" },
      chapterCount: 10,
      unreadChapterCount: 0,
      newChapterCount: 0,
    });
    const skipped: string[] = [];
    Application.setState(["completed"], "update_skip_status");
    try {
      await extension.processTitlesForUpdates({
        getQueuedItems: () => [fake(a, "Completed"), fake(b, "Ongoing")],
        setUpdatePriority: async (id: string, p: string) => {
          if (p === "skip") skipped.push(id);
        },
        setNewChapters: async () => {},
        getNumberOfChapters: async () => 10,
        getChapters: async () => [],
      });
    } finally {
      Application.setState(undefined, "update_skip_status");
    }
    expect(skipped, "skipped").to.include(a);
    expect(skipped, "kept").to.not.include(b);
    return `skipped completed ${a}, kept ongoing ${b}`;
  }) as unknown as () => Promise<void>);
}
