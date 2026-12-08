/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Ported to Paperback 0.9 from TheNetsky/community-extensions (0.8) */

import { ButtonRow, Form, InputRow, Section, SelectRow } from "@paperback/types";

export const LANGUAGES = [
  { id: "", title: "Include all", langCode: "multi" },
  { id: "english", title: "English", langCode: "en" },
  { id: "japanese", title: "Japanese", langCode: "ja" },
  { id: "chinese", title: "Chinese", langCode: "zh" },
];

export const SORT_ORDERS = [
  { id: "popular", title: "Popular all-time" },
  { id: "popular-month", title: "Popular this month" },
  { id: "popular-week", title: "Popular this week" },
  { id: "popular-today", title: "Popular today" },
  { id: "date", title: "Most recent" },
];

const DEFAULT_EXTRA_ARGS = "-lolicon -shotacon -yaoi";

export function getLanguage(): string {
  return (Application.getState("language") as string | undefined) ?? "";
}
export function getSortOrder(): string {
  return (Application.getState("sort_order") as string | undefined) ?? "popular";
}
export function getExtraArgs(): string {
  return (Application.getState("extra_args") as string | undefined) ?? DEFAULT_EXTRA_ARGS;
}

export class NHentaiSettingsForm extends Form {
  override getSections() {
    return [
      Section(
        {
          id: "content",
          footer:
            'Tags with a space or "-" must be double quoted, e.g. "love-saber" and -"big breasts".\nPrefix "-" to exclude a tag, "+" to require it.',
        },
        [
          SelectRow("language", {
            title: "Language",
            layout: "list",
            value: [getLanguage()],
            items: LANGUAGES.map(({ id, title }) => ({ id, title })),
            minItemCount: 1,
            maxItemCount: 1,
            onValueChange: Application.Selector(this as NHentaiSettingsForm, "setLanguage"),
          }),
          SelectRow("sort_order", {
            title: "Default search sort order",
            layout: "list",
            value: [getSortOrder()],
            items: SORT_ORDERS,
            minItemCount: 1,
            maxItemCount: 1,
            onValueChange: Application.Selector(this as NHentaiSettingsForm, "setSortOrder"),
          }),
          InputRow("extra_args", {
            title: "Additional arguments",
            value: getExtraArgs(),
            onValueChange: Application.Selector(this as NHentaiSettingsForm, "setExtraArgs"),
          }),
        ],
      ),
      Section("reset", [
        ButtonRow("reset", {
          title: "Reset to default",
          onSelect: Application.Selector(this as NHentaiSettingsForm, "reset"),
        }),
      ]),
    ];
  }

  async setLanguage(value: string[]): Promise<void> {
    Application.setState(value[0] ?? "", "language");
  }

  async setSortOrder(value: string[]): Promise<void> {
    Application.setState(value[0] ?? "popular", "sort_order");
  }

  async setExtraArgs(value: string): Promise<void> {
    Application.setState(value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"'), "extra_args");
  }

  async reset(): Promise<void> {
    Application.setState(undefined, "language");
    Application.setState(undefined, "sort_order");
    Application.setState(undefined, "extra_args");
    this.reloadForm();
  }
}
