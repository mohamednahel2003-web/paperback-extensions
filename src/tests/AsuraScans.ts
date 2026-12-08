import { type TestLogger } from "@paperback/types";

import { AsuraScans } from "../AsuraScans/main.js";
import sourceInfo from "../AsuraScans/pbconfig.js";
import { registerChapterListChecks } from "./chapterChecks.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("AsuraScans tests", logger);
  registerDefaultTests(suite, AsuraScans, sourceInfo);
  registerChapterListChecks(suite, AsuraScans, "solo-leveling-ragnarok", 50);

  await suite.run();
}
