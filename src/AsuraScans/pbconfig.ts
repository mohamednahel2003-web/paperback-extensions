/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Ported to Paperback 0.9 from Seyden/community-extensions (0.8) */

import { ContentRating, SourceIntents, type ExtensionInfo } from "@paperback/types";

export default {
  name: "AsuraScans",
  description: "Extension that pulls content from asurascans.com.",
  version: "1.10.0",
  icon: "icon.png",
  language: "en",
  contentRating: ContentRating.MATURE,
  capabilities: [
    SourceIntents.CHAPTER_PROVIDING,
    SourceIntents.CLOUDFLARE_BYPASS_PROVIDING,
    SourceIntents.DISCOVER_SECTION_PROVIDING,
    SourceIntents.SEARCH_RESULT_PROVIDING,
    SourceIntents.SETTINGS_FORM_PROVIDING,
  ],
  badges: [],
  developers: [
    { name: "Seyden", github: "https://github.com/Seyden" },
    { name: "mohamednahel2003-web", github: "https://github.com/mohamednahel2003-web" },
  ],
} satisfies ExtensionInfo;
