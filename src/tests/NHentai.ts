import { type TestLogger } from "@paperback/types";

import { NHentai } from "../NHentai/main.js";
import sourceInfo from "../NHentai/pbconfig.js";
import { registerRowLayoutCheck, registerSettingsCheck } from "./chapterChecks.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("NHentai tests", logger);
  registerDefaultTests(suite, NHentai, sourceInfo);

  registerSettingsCheck(suite, NHentai);
  registerRowLayoutCheck(suite, NHentai);

  await suite.run();
}
