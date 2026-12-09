/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Ported to Paperback 0.9 from TheNetsky/community-extensions (0.8) */

import { ContentRating, SourceIntents, type ExtensionInfo } from "@paperback/types";

export default {
  name: "nhentai",
  description: "Extension that pulls content from nhentai.net.",
  version: "1.10.0",
  icon: "icon.png",
  language: "multi",
  contentRating: ContentRating.ADULT,
  capabilities: [
    SourceIntents.CHAPTER_PROVIDING,
    SourceIntents.CLOUDFLARE_BYPASS_PROVIDING,
    SourceIntents.DISCOVER_SECTION_PROVIDING,
    SourceIntents.SEARCH_RESULT_PROVIDING,
    SourceIntents.SETTINGS_UI,
  ],
  badges: [],
  developers: [
    { name: "NotMarek & Netsky", github: "https://github.com/TheNetsky" },
    { name: "mohamednahel2003-web", github: "https://github.com/mohamednahel2003-web" },
  ],
} satisfies ExtensionInfo;
