import { type TestLogger } from "@paperback/types";
import { expect } from "chai";

import { AsuraScans } from "../AsuraScans/main.js";
import sourceInfo from "../AsuraScans/pbconfig.js";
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
  const suite = new TestSuite("AsuraScans tests", logger);
  registerDefaultTests(suite, AsuraScans, sourceInfo);
  registerChapterListChecks(suite, AsuraScans, "solo-leveling-ragnarok", 50);
  registerDiscoverCheck(suite, AsuraScans, "latest");
  // The API answers "data": null when nothing matches; that must be an empty list, not a crash.
  suite.test("search with no results", (async () => {
    const res = await AsuraScans.getSearchResults(
      { title: "zzqqxx no such title", metadata: {} },
      undefined,
      undefined,
    );
    expect(res.items).to.deep.equal([]);
    expect(res.metadata).to.equal(undefined);
  }) as unknown as () => Promise<void>);

  registerHomeRowsCheck(suite, AsuraScans);

  registerSettingsCheck(suite, AsuraScans);
  registerRowLayoutCheck(suite, AsuraScans);
  registerGenreRowsCheck(suite, AsuraScans as never);
  registerExtraRowsCheck(suite, AsuraScans as never);
  registerDisplayOptionsCheck(suite, AsuraScans as never);
  registerHomeRowsEditCheck(suite, AsuraScans as never);

  await suite.run();
}
