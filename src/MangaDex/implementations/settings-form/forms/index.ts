/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Inkdex */

import {
  ButtonRow,
  Form,
  NavigationRow,
  Section,
  type FormSectionElement,
  type ListSectionElement,
} from "@paperback/types";

import { EditableRowsForm, RowLayoutForm } from "../../../../shared/settings";
import { enabledDiscoverSections } from "../../discover-section/main";
import {
  DEFAULT_SECTION_ORDER,
  getDiscoverSectionOrder,
  SECTION_DEFINITIONS,
  setDiscoverSectionOrder,
} from "../../shared/state";
import { resetAllSettings } from "../../shared/state";
import { resetTagCache } from "../../shared/tags";
import { ContentSettingsForm } from "./content-settings";
import { GroupBlockForm } from "./group-block";
import { SearchSettingsForm } from "./search-settings";
import { UpdateFilterSettingsForm } from "./update-filter-settings";
import { UploaderBlockForm } from "./uploader-block";
import { WebsiteSettingsForm } from "./website-settings";

export class MangaDexSettingsForm extends Form {
  override getSections(): FormSectionElement<unknown>[] {
    return [this.createMainSettingsSection(), this.createResetSection()];
  }

  private createMainSettingsSection(): ListSectionElement {
    return Section("mainSettings", [
      NavigationRow("mangadex_settings", {
        title: "Account & Status",
        form: new WebsiteSettingsForm(),
      }),
      NavigationRow("discover_settings", {
        title: "Home rows",
        subtitle: "Reorder, or swipe a row to hide it",
        form: new EditableRowsForm({
          rows: () =>
            getDiscoverSectionOrder().map((id) => ({
              id,
              title: SECTION_DEFINITIONS.find((d) => d.id === id)?.title ?? id,
            })),
          isOn: (id) => SECTION_DEFINITIONS.find((d) => d.id === id)?.getEnabled() ?? false,
          setOn: (id, on) => SECTION_DEFINITIONS.find((d) => d.id === id)?.setEnabled(on),
          setOrder: setDiscoverSectionOrder,
          reset: () => {
            setDiscoverSectionOrder([...DEFAULT_SECTION_ORDER]);
            for (const d of SECTION_DEFINITIONS) Application.setState(undefined, `${d.id}_enabled`);
          },
        }),
      }),
      NavigationRow("row_layouts", {
        title: "Row layouts",
        subtitle: "Featured, large or small covers, per row",
        form: new RowLayoutForm(enabledDiscoverSections),
      }),
      NavigationRow("content_settings", {
        title: "Content",
        form: new ContentSettingsForm(),
      }),
      NavigationRow("search_settings", {
        title: "Search",
        form: new SearchSettingsForm(),
      }),
      NavigationRow("update_filter_settings", {
        title: "Updates",
        form: new UpdateFilterSettingsForm(),
      }),
      NavigationRow("group_block_settings", {
        title: "Blocked Groups",
        form: new GroupBlockForm(),
      }),
      NavigationRow("uploader_block_settings", {
        title: "Blocked Uploaders",
        form: new UploaderBlockForm(),
      }),
    ]);
  }

  private createResetSection(): ListSectionElement {
    return Section("reset_section", [
      ButtonRow("reset_settings", {
        title: "Reset All Settings",
        onSelect: Application.Selector(this as MangaDexSettingsForm, "handleResetSettings"),
      }),
    ]);
  }

  async handleResetSettings(): Promise<void> {
    // Clearing each key makes the getX() fallbacks the single source of truth.
    resetAllSettings();
    // Clearing the tag cache here prevents a user who reset because tags
    // looked broken from waiting 30 days.
    resetTagCache();
    Application.invalidateDiscoverSections();
    this.reloadForm();
  }
}
