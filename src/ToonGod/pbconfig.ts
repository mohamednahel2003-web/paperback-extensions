/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Inkdex */

import { ContentRating } from "@paperback/types";

import { basePbConfig } from "../MadaraGeneric/config";

// Own copy, so extensions don't share (and overwrite) one config object.
export default {
  ...basePbConfig,
  name: "ToonGod",
  description: "Extension that pulls content from toongod.org.",
  // Above upstream's 1.0.0-alpha.x so Paperback offers it as an update.
  version: "1.11.0",
  contentRating: ContentRating.ADULT,
  developers: [
    ...basePbConfig.developers,
    { name: "mohamednahel2003-web", github: "https://github.com/mohamednahel2003-web" },
  ],
};
