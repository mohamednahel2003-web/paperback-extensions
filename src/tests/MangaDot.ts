import { type TestLogger } from "@paperback/types";

import { MangaDot } from "../MangaDot/main.js";
import sourceInfo from "../MangaDot/pbconfig.js";
import {
  registerHomeRowsCheck,
  registerHomeRowsEditCheck,
  registerExtraRowsCheck,
  registerGenreRowsCheck,
  registerRowLayoutCheck,
  registerSettingsCheck,
  registerUpdateSkipCheck,
} from "./chapterChecks.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("MangaDot tests", logger);
  registerDefaultTests(suite, MangaDot, sourceInfo);

  registerHomeRowsCheck(suite, MangaDot);

  registerSettingsCheck(suite, MangaDot);
  registerUpdateSkipCheck(suite, MangaDot as never);
  registerRowLayoutCheck(suite, MangaDot);
  registerGenreRowsCheck(suite, MangaDot as never);
  registerExtraRowsCheck(suite, MangaDot as never);
  registerHomeRowsEditCheck(suite, MangaDot as never);

  await suite.run();
}
