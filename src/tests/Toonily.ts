import { type TestLogger } from "@paperback/types";

import { Toonily } from "../Toonily/main.js";
import sourceInfo from "../Toonily/pbconfig.js";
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
  const suite = new TestSuite("Toonily tests", logger);
  // Cloudflare challenges automated clients (CI), so only offline checks run here.
  registerDefaultTests(suite, Toonily, sourceInfo, {
    searchResultsProviding: false,
    mangaProviding: false,
    chapterProviding: false,
  });

  registerSettingsCheck(suite, Toonily);
  registerRowLayoutCheck(suite, Toonily);
  registerGenreRowsCheck(suite, Toonily as never);
  registerExtraRowsCheck(suite, Toonily as never);
  registerDisplayOptionsCheck(suite, Toonily as never);
  registerHomeRowsEditCheck(suite, Toonily as never);

  await suite.run();
}
