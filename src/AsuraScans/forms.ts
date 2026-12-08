/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Ported to Paperback 0.9 from Seyden/community-extensions (0.8) */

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

import { MIN_CHAPTERS, STATUSES, TYPES, type AsuraSearchMetadata } from "./models";

export class AsuraSearchForm extends AdvancedSearchForm {
  private genres?: Tag[] | Error;
  private state: AsuraSearchMetadata;

  constructor(metadata: AsuraSearchMetadata | undefined, genres: Promise<Tag[]>) {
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

    return [
      Section("filters", [
        TriStateSelectRow("genres", {
          title: "Genres",
          layout: "flow",
          value: this.state.genres ?? {},
          items: this.genres.map((t) => ({ id: t.id, title: t.title })),
          allowExclusion: false,
          allowEmptySelection: true,
          onValueChange: closureSelector(this, "genres", async (value) => {
            this.state.genres = value;
            this.reloadForm();
          }),
        }),
        SelectRow("status", {
          title: "Status",
          layout: "flow",
          value: this.state.status ?? [],
          items: STATUSES,
          minItemCount: 0,
          maxItemCount: 1,
          onValueChange: closureSelector(this, "status", async (value) => {
            this.state.status = value;
            this.reloadForm();
          }),
        }),
        SelectRow("type", {
          title: "Type",
          layout: "flow",
          value: this.state.type ?? [],
          items: TYPES,
          minItemCount: 0,
          maxItemCount: 1,
          onValueChange: closureSelector(this, "type", async (value) => {
            this.state.type = value;
            this.reloadForm();
          }),
        }),
        SelectRow("minChapters", {
          title: "Minimum chapters",
          layout: "flow",
          value: this.state.minChapters ?? [],
          items: MIN_CHAPTERS,
          minItemCount: 0,
          maxItemCount: 1,
          onValueChange: closureSelector(this, "minChapters", async (value) => {
            this.state.minChapters = value;
            this.reloadForm();
          }),
        }),
      ]),
    ];
  }

  override getSearchQueryMetadata(): AsuraSearchMetadata {
    return this.state;
  }
}
