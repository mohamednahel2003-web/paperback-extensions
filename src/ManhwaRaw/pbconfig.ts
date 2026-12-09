/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Based on inkdex/madara-extensions (ManhwaRaw), rewritten for manhwa-raw.com's current theme */

import { ContentRating, SourceIntents, type ExtensionInfo } from "@paperback/types";

export default {
  name: "ManhwaRaw",
  description: "Extension that pulls content from manhwa-raw.com.",
  version: "2.8.0",
  icon: "icon.png",
  language: "ko",
  contentRating: ContentRating.ADULT,
  capabilities: [
    SourceIntents.CHAPTER_PROVIDING,
    SourceIntents.CLOUDFLARE_BYPASS_PROVIDING,
    SourceIntents.DISCOVER_SECTION_PROVIDING,
    SourceIntents.SEARCH_RESULT_PROVIDING,
    SourceIntents.SETTINGS_FORM_PROVIDING,
  ],
  badges: [],
  developers: [
    { name: "Inkdex", github: "https://github.com/inkdex" },
    { name: "mohamednahel2003-web", github: "https://github.com/mohamednahel2003-web" },
  ],
} satisfies ExtensionInfo;
