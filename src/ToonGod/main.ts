/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Inkdex */

import { MadaraGeneric } from "../MadaraGeneric/main";
import pbconfig from "./pbconfig";

const DOMAIN: string = "https://www.toongod.org";

class ToonGodExtension extends MadaraGeneric {
  constructor() {
    super({
      domain: DOMAIN,
      name: pbconfig.name,
      contentRating: pbconfig.contentRating,
      language: pbconfig.language,
      // Slugs instead of post IDs: avoids an extra lookup request per search result.
      usePostIds: false,
      // Known path, so no directory-discovery request on startup.
      directoryPath: "webtoon",
      // ToonGod challenges bursts of traffic; keep requests gentle.
      requestsPerSecond: 3,
    });
  }
}

export const ToonGod = new ToonGodExtension();
