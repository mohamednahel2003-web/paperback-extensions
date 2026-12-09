/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Inkdex */

import {
  Form,
  NavigationRow,
  Section,
  SelectRow,
  ToggleRow,
  type FormSectionElement,
} from "@paperback/types";

import { UpdatesForm } from "../../../../shared/settings";
import { migrateOldSkipSettings } from "../../shared/migrate-skip";
import {
  getMetadataUpdater,
  getOptimizeUpdates,
  getUpdateBatchSize,
  setMetadataUpdater,
  setOptimizeUpdates,
  setUpdateBatchSize,
} from "../../shared/state";

const parseSelectInt = (value: string[], fallback: number): number => {
  const parsed = value.length ? parseInt(value[0]!, 10) : NaN;
  return isNaN(parsed) ? fallback : parsed;
};

export class UpdateFilterSettingsForm extends Form {
  override getSections(): FormSectionElement<unknown>[] {
    migrateOldSkipSettings();
    const updateBatchSize = getUpdateBatchSize();

    return [
      Section(
        {
          id: "skip_titles",
          footer:
            "Same options as the other sources: status, chapter counts, and settings linked to match together.",
        },
        [
          NavigationRow("skip_titles", {
            title: "Skip titles",
            subtitle: "Status, total, unread, new or read chapters",
            form: new UpdatesForm("chapters"),
          }),
        ],
      ),
      Section(
        {
          id: "update_settings",
          footer: "Affects how Paperback's library updates behave",
        },
        [
          ToggleRow("optimize_updates", {
            title: "Optimized Updates",
            subtitle: "Batch check, only fetch manga with new chapters",
            value: getOptimizeUpdates(),
            onValueChange: Application.Selector(
              this as UpdateFilterSettingsForm,
              "handleOptimizeUpdatesChange",
            ),
          }),
          ToggleRow("metadata_updater", {
            title: "Auto-Update Metadata",
            subtitle: "Refresh details on open but adds API calls",
            value: getMetadataUpdater(),
            onValueChange: Application.Selector(
              this as UpdateFilterSettingsForm,
              "handleMetadataUpdaterChange",
            ),
          }),
          SelectRow("update_batch_size", {
            title: "Batch Size",
            subtitle: `${updateBatchSize} per batch`,
            layout: "list",
            value: [updateBatchSize.toString()],
            items: [
              { id: "25", title: "25" },
              { id: "50", title: "50" },
              { id: "75", title: "75" },
              { id: "100", title: "100" },
            ],
            minItemCount: 1,
            maxItemCount: 1,
            onValueChange: Application.Selector(
              this as UpdateFilterSettingsForm,
              "handleUpdateBatchSizeChange",
            ),
          }),
        ],
      ),
    ];
  }

  async handleOptimizeUpdatesChange(value: boolean): Promise<void> {
    setOptimizeUpdates(value);
  }

  async handleMetadataUpdaterChange(value: boolean): Promise<void> {
    setMetadataUpdater(value);
  }

  async handleUpdateBatchSizeChange(value: string[]): Promise<void> {
    const parsed = parseSelectInt(value, 100);
    setUpdateBatchSize(parsed > 0 ? parsed : 100);
    this.reloadForm();
  }
}
