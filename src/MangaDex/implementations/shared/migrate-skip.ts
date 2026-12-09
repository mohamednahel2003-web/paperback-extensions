/* SPDX-License-Identifier: GPL-3.0-or-later */

import { getSkipPublicationStatus, getSkipUnreadChapters, getSkipNewChapters } from "./state";

/**
 * MangaDex used to have its own skip options (status, and unread/new as 1+ or a percent).
 * Copies them once into the shared Updates settings so nothing is lost.
 */
export function migrateOldSkipSettings(): void {
  if (Application.getState("mangadex_skip_migrated") === true) return;
  Application.setState(true, "mangadex_skip_migrated");

  // MangaDex statuses: ongoing, completed, hiatus, cancelled (same groups as the shared page).
  const statuses = getSkipPublicationStatus();
  if (statuses.length && Application.getState("update_skip_status") === undefined) {
    Application.setState(statuses, "update_skip_status");
  }
  const unread = getSkipUnreadChapters();
  if (unread === 1) Application.setState("1", "update_skip_unread_count");
  else if (unread > 1) Application.setState(String(unread), "update_skip_unread_percent");
  // The shared page has no "new %" option; 1+ new carries over.
  if (getSkipNewChapters() === 1) Application.setState("1", "update_skip_new_count");
}
