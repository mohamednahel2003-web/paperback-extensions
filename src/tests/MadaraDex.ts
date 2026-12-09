import { type TestLogger } from "@paperback/types";

import { MadaraDex } from "../MadaraDex/main.js";
import sourceInfo from "../MadaraDex/pbconfig.js";
import {
  registerChapterListChecks,
  registerDiscoverCheck,
  registerHomeRowsCheck,
  registerHomeRowsEditCheck,
  registerDisplayOptionsCheck,
  registerExtraRowsCheck,
  registerGenreRowsCheck,
  registerRowLayoutCheck,
  registerSettingsCheck,
} from "./chapterChecks.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("MadaraDex tests", logger);
  // Chapter images are protected on the site, so getChapterDetails is expected to fail.
  registerDefaultTests(suite, MadaraDex, sourceInfo, {
    chapterProviding: { getChapters: false, getChapterDetails: false },
  });
  registerChapterListChecks(suite, MadaraDex, "eleceed", 400);
  registerDiscoverCheck(suite, MadaraDex, "latest");

  registerHomeRowsCheck(suite, MadaraDex);

  registerSettingsCheck(suite, MadaraDex);
  registerRowLayoutCheck(suite, MadaraDex);
  registerGenreRowsCheck(suite, MadaraDex as never);
  registerExtraRowsCheck(suite, MadaraDex as never);
  registerDisplayOptionsCheck(suite, MadaraDex as never);
  registerHomeRowsEditCheck(suite, MadaraDex as never);

  await suite.run();
}
