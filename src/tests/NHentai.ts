import { type TestLogger } from "@paperback/types";

import { NHentai } from "../NHentai/main.js";
import sourceInfo from "../NHentai/pbconfig.js";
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
  const suite = new TestSuite("NHentai tests", logger);
  registerDefaultTests(suite, NHentai, sourceInfo);

  registerSettingsCheck(suite, NHentai);
  registerRowLayoutCheck(suite, NHentai);
  registerGenreRowsCheck(suite, NHentai as never);
  registerExtraRowsCheck(suite, NHentai as never);
  registerDisplayOptionsCheck(suite, NHentai as never, "galleries");
  registerHomeRowsEditCheck(suite, NHentai as never);

  await suite.run();
}
