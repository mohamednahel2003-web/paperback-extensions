import { type TestLogger } from "@paperback/types";

import { Webtoon } from "../Webtoon/main.js";
import sourceInfo from "../Webtoon/pbconfig.js";
import {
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
  const suite = new TestSuite("Webtoon tests", logger);
  // Webtoon returns nothing for an empty query, so search for a real title.
  registerDefaultTests(suite, Webtoon, sourceInfo, {
    searchResultsProviding: {
      getSearchResults: [{ title: "tower of god", metadata: undefined }, undefined, undefined],
    },
  });

  registerHomeRowsCheck(suite, Webtoon);

  registerSettingsCheck(suite, Webtoon);
  registerRowLayoutCheck(suite, Webtoon);
  registerGenreRowsCheck(suite, Webtoon as never);
  registerExtraRowsCheck(suite, Webtoon as never);
  registerDisplayOptionsCheck(suite, Webtoon as never);
  registerHomeRowsEditCheck(suite, Webtoon as never);

  await suite.run();
}
