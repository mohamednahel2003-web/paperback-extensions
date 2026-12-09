/* SPDX-License-Identifier: GPL-3.0-or-later */

import {
  AdvancedSearchForm,
  closureSelector,
  LabelRow,
  Section,
  SelectRow,
  TriStateSelectRow,
  type FormSectionElement,
  type Tag,
} from "@paperback/types";

export type MadaraDexSearchMetadata = {
  genres?: Record<string, "included" | "excluded">;
  type?: string[];
  status?: string[];
  nsfw?: string[];
};

export const TYPES = ["Manga", "Manhwa", "Manhua", "Webtoon", "Other"].map((t) => ({
  id: t,
  title: t,
}));
const STATUSES = [
  { id: "on-going", title: "Ongoing" },
  { id: "end", title: "Completed" },
  { id: "on-hold", title: "On hold" },
  { id: "canceled", title: "Cancelled" },
];
const NSFW = [
  { id: "exclude", title: "Exclude NSFW" },
  { id: "only", title: "Only NSFW" },
  { id: "uncensored", title: "Uncensored" },
];

export class MadaraDexSearchForm extends AdvancedSearchForm {
  private genres?: Tag[] | Error;
  private state: MadaraDexSearchMetadata;

  constructor(metadata: MadaraDexSearchMetadata | undefined, genres: Promise<Tag[]>) {
    super();
    this.state = { ...metadata };
    genres
      .then((g) => (this.genres = g))
      .catch((e) => (this.genres = e instanceof Error ? e : new Error(String(e))))
      .finally(() => this.reloadForm());
  }

  override getSections(): FormSectionElement<unknown>[] {
    if (!this.genres) {
      return [Section("loading", [LabelRow("loading", { title: "Loading filters" })])];
    }
    if (this.genres instanceof Error) {
      return [
        Section("error", [
          LabelRow("error", { title: "Error loading filters", subtitle: this.genres.message }),
        ]),
      ];
    }

    const single = (
      id: "type" | "status" | "nsfw",
      title: string,
      items: { id: string; title: string }[],
    ) =>
      SelectRow(id, {
        title,
        layout: "flow",
        value: this.state[id] ?? [],
        items,
        minItemCount: 0,
        maxItemCount: 1,
        onValueChange: closureSelector(this, id, async (value) => {
          this.state[id] = value;
          this.reloadForm();
        }),
      });

    return [
      Section("filters", [
        TriStateSelectRow("genres", {
          title: "Genres",
          layout: "flow",
          value: this.state.genres ?? {},
          items: this.genres.map((t) => ({ id: t.id, title: t.title })),
          allowExclusion: true,
          allowEmptySelection: true,
          onValueChange: closureSelector(this, "genres", async (value) => {
            this.state.genres = value;
            this.reloadForm();
          }),
        }),
        single("type", "Type", TYPES),
        single("status", "Status", STATUSES),
        single("nsfw", "NSFW", NSFW),
      ]),
    ];
  }

  override getSearchQueryMetadata(): MadaraDexSearchMetadata {
    return this.state;
  }
}
