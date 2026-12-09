/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Based on inkdex/madara-extensions (MadaraDex), rewritten for the madaradex-reader theme */

import { ContentRating, SourceIntents, type ExtensionInfo } from "@paperback/types";

export default {
  name: "MadaraDex",
  description: "Extension that pulls content from madaradex.org.",
  version: "2.10.0",
  icon: "icon.png",
  language: "en",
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
