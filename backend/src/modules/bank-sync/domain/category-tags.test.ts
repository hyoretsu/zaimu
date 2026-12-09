import { expect, test } from "bun:test";
import { categoryTags, tagLanguage } from "./category-tags";

test("the most specific category wins over its family", () => {
	expect(categoryTags("ENTERTAINMENT_VIDEO_GAMES", "BR")).toEqual(["Jogos"]);
	expect(categoryTags("ENTERTAINMENT_TV_AND_MOVIES", "BR")).toEqual(["Lazer"]);
	expect(categoryTags("GENERAL_SERVICES_EDUCATION", "BR")).toEqual(["Educação"]);
	expect(categoryTags("GENERAL_SERVICES_OTHER_GENERAL_SERVICES", "BR")).toEqual([]);
});
test("a prefix only matches whole words", () => {
	expect(categoryTags("MEDICAL_PRIMARY_CARE", "US")).toEqual(["Health"]);
	expect(categoryTags("MEDICALX", "US")).toEqual([]);
});
test("transfers and unknown categories produce no tag", () => {
	expect(categoryTags("TRANSFER_IN_ACCOUNT_TRANSFER", "BR")).toEqual([]);
	expect(categoryTags("OTHER", "BR")).toEqual([]);
	expect(categoryTags(null, "BR")).toEqual([]);
});
test("Portuguese-speaking countries get Portuguese tags, everything else English", () => {
	expect(["BR", "pt", "PT"].map(tagLanguage)).toEqual(["pt", "pt", "pt"]);
	expect([null, "US", "JP"].map(tagLanguage)).toEqual(["en", "en", "en"]);
});
