/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Inkdex */

import { ContentRating } from "@paperback/types";

import { basePbConfig } from "../MadaraGeneric/config";

let pbConfig = basePbConfig;

pbConfig.name = "ToonGod";
pbConfig.description = "Extension that pulls content from toongod.com.";
pbConfig.contentRating = ContentRating.ADULT;

export default pbConfig;
