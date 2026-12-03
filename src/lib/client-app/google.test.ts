/**
 * What the client app says to Google Business Profile, against the shapes
 * Google's reference documents (the URLs are in google.ts): the hours as
 * regularHours and specialHours, an offer as a LocalPost, and the answer of
 * reviews.list read as somebody else's text.
 */
import { describe, expect, it } from "vitest";
import { MAX_SPECIAL_DAYS, googleAccounts, googleHours, googleLocations, googlePost, googleReviews } from "./google";
import type { ClientHours } from "./hours";
import type { ClientOffer } from "./offers";

const day = { open: "07:00", close: "15:30" };
const hours = (exceptions: ClientHours["exceptions"] = []): ClientHours => ({ week: { mon: null, tue: day, wed: day, thu: day, fri: day, sat: { open: "09:00", close: "14:00" }, sun: null }, exceptions });

describe("opening hours for a Google profile", () => {
  it("writes each open day as a period with whole times, and leaves closed days out", () => {
    const { body } = googleHours(hours(), "2026-12-07");
    expect(body.regularHours.periods).toHaveLength(5);
    expect(body.regularHours.periods[0]).toEqual({ openDay: "TUESDAY", openTime: { hours: 7, minutes: 0 }, closeDay: "TUESDAY", closeTime: { hours: 15, minutes: 30 } });
    expect(body.regularHours.periods[4]).toEqual({ openDay: "SATURDAY", openTime: { hours: 9, minutes: 0 }, closeDay: "SATURDAY", closeTime: { hours: 14, minutes: 0 } });
    expect(body.specialHours).toEqual({ specialHourPeriods: [] });
  });

  it("writes an exception of several days as one special period per day, since a period may not be longer", () => {
    const { body, left } = googleHours(hours([{ from: "2026-12-31", to: "2026-12-31", hours: { open: "08:00", close: "12:00" }, note: "Uusivuosi" }, { from: "2026-12-24", to: "2026-12-26", hours: null }]), "2026-12-07");
    expect(left).toBe(0);
    // In order of date, whatever order the exceptions are kept in. The client's own note never goes to Google.
    expect(body.specialHours.specialHourPeriods).toEqual([
      { startDate: { year: 2026, month: 12, day: 24 }, closed: true },
      { startDate: { year: 2026, month: 12, day: 25 }, closed: true },
      { startDate: { year: 2026, month: 12, day: 26 }, closed: true },
      { startDate: { year: 2026, month: 12, day: 31 }, endDate: { year: 2026, month: 12, day: 31 }, openTime: { hours: 8, minutes: 0 }, closeTime: { hours: 12, minutes: 0 }, closed: false },
    ]);
    expect(JSON.stringify(body)).not.toContain("Uusivuosi");
  });

  it("leaves out the days that are over, and crosses a month and a year", () => {
    const { body } = googleHours(hours([{ from: "2026-12-05", to: "2026-12-08", hours: null }, { from: "2026-12-30", to: "2027-01-02", hours: null }]), "2026-12-07");
    expect(body.specialHours.specialHourPeriods.map((period) => `${period.startDate.year}-${period.startDate.month}-${period.startDate.day}`)).toEqual(["2026-12-7", "2026-12-8", "2026-12-30", "2026-12-31", "2027-1-1", "2027-1-2"]);
    expect(googleHours(hours([{ from: "2026-12-01", to: "2026-12-06", hours: null }]), "2026-12-07").body.specialHours.specialHourPeriods).toEqual([]);
  });

  it("sends at most a fixed number of special days, and says how many were left", () => {
    const { body, left } = googleHours(hours([{ from: "2026-12-07", to: "2027-12-07", hours: null }, { from: "2027-12-08", to: "2028-02-01", hours: null }]), "2026-12-07");
    expect(body.specialHours.specialHourPeriods).toHaveLength(MAX_SPECIAL_DAYS);
    expect(left).toBe(366 + 56 - MAX_SPECIAL_DAYS);
  });
});

describe("an offer as a Google post", () => {
  const offer: ClientOffer = { id: "33333333-3333-4333-8333-333333333331", from: "2026-12-07", to: "2026-12-13", language: "fi", photo: "22222222-2222-4222-8222-222222222222", words: { fi: { title: "Laskiaispullat koko viikon", text: "Tuoreita joka aamu.", alt: "Pullia" }, sv: { title: "Fastlagsbullar hela veckan", text: "Nybakade varje morgon.", alt: "Bullar" } } };

  it("is an event in the client's own words, with all four parts of its schedule and a link to the site", () => {
    expect(googlePost(offer, "https://leipomo.example.test")).toEqual({
      languageCode: "fi",
      summary: "Tuoreita joka aamu.",
      topicType: "EVENT",
      event: { title: "Laskiaispullat koko viikon", schedule: { startDate: { year: 2026, month: 12, day: 7 }, startTime: { hours: 0, minutes: 0 }, endDate: { year: 2026, month: 12, day: 13 }, endTime: { hours: 23, minutes: 59 } } },
      callToAction: { actionType: "LEARN_MORE", url: "https://leipomo.example.test" },
    });
  });

  it("uses the title as the text when there is no text, and cuts a long title", () => {
    const long: ClientOffer = { ...offer, photo: undefined, words: { fi: { title: "Laskiaispullat ja muut herkut koko viikon ajan kaikille asiakkaillemme tervetuloa" } } };
    const post = googlePost(long, "https://leipomo.example.test");
    expect(post.summary).toBe(long.words.fi!.title);
    expect([...post.event.title]).toHaveLength(58);
    expect(post.event.title.endsWith("…")).toBe(true);
  });
});

describe("the answer of reviews.list", () => {
  /** As the reference writes a ListReviewsResponse, with invented TEST reviewers. */
  const answer = {
    reviews: [
      { name: "accounts/1/locations/2/reviews/a", reviewId: "a", reviewer: { profilePhotoUrl: "https://lh3.example.test/p.jpg", displayName: "Maija Testinen (TEST)", isAnonymous: false }, starRating: "FIVE", comment: "Paras pulla!\nTulen uudestaan.", createTime: "2026-11-30T09:00:00Z", updateTime: "2026-12-01T10:15:00Z", reviewReply: { comment: "Kiitos!", updateTime: "2026-12-01T12:00:00Z" } },
      { name: "accounts/1/locations/2/reviews/b", reviewId: "b", reviewer: { displayName: "Salainen Nimi", isAnonymous: true }, starRating: "TWO", createTime: "2026-11-20T09:00:00Z" },
    ],
    averageRating: 4.26,
    totalReviewCount: 31,
    nextPageToken: "next",
  };

  it("is read into what the app shows, and nothing else", () => {
    expect(googleReviews(answer)).toEqual({
      reviews: [
        { by: "Maija Testinen (TEST)", stars: 5, comment: "Paras pulla! Tulen uudestaan.", at: "2026-12-01T10:15:00Z", answered: true },
        { by: "", stars: 2, comment: "", at: "2026-11-20T09:00:00Z", answered: false },
      ],
      average: 4.3,
      total: 31,
    });
  });

  it("reads anything unexpected as empty, and never more than asked for", () => {
    expect(googleReviews(null)).toEqual({ reviews: [], average: null, total: null });
    expect(googleReviews({ reviews: "no", averageRating: "5", totalReviewCount: -1 })).toEqual({ reviews: [], average: null, total: null });
    const odd = googleReviews({ reviews: [null, 7, { reviewer: "x", starRating: "constructor", comment: 5, createTime: "yesterday", reviewReply: { comment: " " } }, { reviewer: { displayName: `Nimi‮${"x".repeat(200)}` }, starRating: "ELEVEN", comment: "y".repeat(5000) }], averageRating: 9 });
    expect(odd.average).toBeNull();
    expect(odd.reviews[0]).toEqual({ by: "", stars: 0, comment: "", at: "", answered: false });
    expect(odd.reviews[1].by).toHaveLength(80);
    expect(odd.reviews[1].by).not.toContain("‮");
    expect(odd.reviews[1].comment).toHaveLength(2000);
    expect(googleReviews({ reviews: Array.from({ length: 50 }, () => answer.reviews[0]) }, 10).reviews).toHaveLength(10);
  });
});

describe("the accounts and locations Google lists", () => {
  it("are read by their names, with a title and an address to tell them apart", () => {
    expect(googleAccounts({ accounts: [{ name: "accounts/111", accountName: "Kahvila (TEST)", type: "PERSONAL" }, { name: "locations/1" }, { name: 5 }, null] })).toEqual(["accounts/111"]);
    expect(googleAccounts({})).toEqual([]);
    const listed = googleLocations("accounts/111", { locations: [{ name: "locations/222", title: "Kahvila Rantala (TEST)", storefrontAddress: { regionCode: "FI", postalCode: "20100", locality: "Turku", addressLines: ["Testikatu 1"] } }, { name: "accounts/111/locations/333", title: "Wrong form" }, { name: "locations/444" }] });
    expect(listed).toEqual([
      { account: "accounts/111", location: "locations/222", title: "Kahvila Rantala (TEST)", address: "Testikatu 1, 20100 Turku" },
      { account: "accounts/111", location: "locations/444", title: "locations/444", address: "" },
    ]);
  });
});
