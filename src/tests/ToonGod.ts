import { type TestLogger } from "@paperback/types";

import { ToonGod } from "../ToonGod/main.js";
import sourceInfo from "../ToonGod/pbconfig.js";
import {
  registerDisplayOptionsCheck,
  registerExtraRowsCheck,
  registerHomeRowsEditCheck,
  registerGenreRowsCheck,
  registerRowLayoutCheck,
  registerSettingsCheck,
} from "./chapterChecks.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("ToonGod tests", logger);
  // Cloudflare challenges automated clients (CI), so only offline checks run here.
  registerDefaultTests(suite, ToonGod, sourceInfo, {
    searchResultsProviding: false,
    mangaProviding: false,
    chapterProviding: false,
  });

  registerSettingsCheck(suite, ToonGod);
  registerRowLayoutCheck(suite, ToonGod);
  registerGenreRowsCheck(suite, ToonGod as never);
  registerExtraRowsCheck(suite, ToonGod as never);
  registerDisplayOptionsCheck(suite, ToonGod as never);
  registerHomeRowsEditCheck(suite, ToonGod as never);

  await suite.run();
}
