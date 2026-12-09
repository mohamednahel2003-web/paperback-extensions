import { type TestLogger } from "@paperback/types";

import { ManhwaRaw } from "../ManhwaRaw/main.js";
import sourceInfo from "../ManhwaRaw/pbconfig.js";
import { registerRowLayoutCheck, registerSettingsCheck } from "./chapterChecks.js";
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

  await suite.run();
}
