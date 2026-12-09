import { type TestLogger } from "@paperback/types";

import { ManhwaRaw } from "../ManhwaRaw/main.js";
import sourceInfo from "../ManhwaRaw/pbconfig.js";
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
  const suite = new TestSuite("ManhwaRaw tests", logger);
  // Cloudflare challenges automated clients (CI), so only offline checks run here.
  registerDefaultTests(suite, ManhwaRaw, sourceInfo, {
    searchResultsProviding: false,
    mangaProviding: false,
    chapterProviding: false,
  });

  registerSettingsCheck(suite, ManhwaRaw);
  registerRowLayoutCheck(suite, ManhwaRaw);
  registerGenreRowsCheck(suite, ManhwaRaw as never);
  registerExtraRowsCheck(suite, ManhwaRaw as never);
  registerDisplayOptionsCheck(suite, ManhwaRaw as never);
  registerHomeRowsEditCheck(suite, ManhwaRaw as never);

  await suite.run();
}
