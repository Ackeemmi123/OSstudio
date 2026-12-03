import { describe, expect, it } from "vitest";
import { DAYS, checkHours, closedWeek, drawnHours, exceptionLines, exceptionText, hoursOn, laterCloseTime, readTime, readTimes, todayInFinland, weekFromText, weekLines, withoutPastExceptions, type ClientHours } from "./hours";

const TODAY = "2026-12-02";
const open = (from: string, to: string) => ({ open: from, close: to });

/** Leipomo Rantala (TEST): Tuesday to Saturday 7–15, closed Sunday and Monday. */
function bakery(): ClientHours {
  return { week: { mon: null, tue: open("07:00", "15:00"), wed: open("07:00", "15:00"), thu: open("07:00", "15:00"), fri: open("07:00", "15:00"), sat: open("07:00", "15:00"), sun: null }, exceptions: [] };
}

describe("the week as the sites write it", () => {
  it("joins days with the same hours, and a run over the weekend into Monday is one last line", () => {
    expect(weekLines(bakery().week, "fi")).toEqual([{ days: "Ti–La", time: "7–15" }, { days: "Su–Ma", time: "suljettu" }]);
    expect(weekLines(bakery().week, "sv")).toEqual([{ days: "Tis–Lör", time: "7–15" }, { days: "Sön–Mån", time: "stängt" }]);
    expect(weekLines(bakery().week, "en")).toEqual([{ days: "Tue–Sat", time: "7–15" }, { days: "Sun–Mon", time: "closed" }]);
  });

  it("writes half hours with a full stop in Finnish and Swedish and a colon in English", () => {
    const week = { ...bakery().week, sat: open("08:30", "14:00") };
    expect(weekLines(week, "fi")).toEqual([{ days: "Ti–Pe", time: "7–15" }, { days: "La", time: "8.30–14" }, { days: "Su–Ma", time: "suljettu" }]);
    expect(weekLines(week, "en")[1]).toEqual({ days: "Sat", time: "8:30–14" });
  });

  it("is one line when every day is the same", () => {
    const week = Object.fromEntries(DAYS.map((day) => [day, open("08:00", "16:00")])) as ClientHours["week"];
    expect(weekLines(week, "sv")).toEqual([{ days: "Mån–Sön", time: "8–16" }]);
    expect(weekLines(closedWeek(), "fi")).toEqual([{ days: "Ma–Su", time: "suljettu" }]);
  });

  it("fits the company design's limits even when every day differs", () => {
    const week = Object.fromEntries(DAYS.map((day, i) => [day, open(`0${i + 1}:30`, `1${i}:45`)])) as ClientHours["week"];
    for (const locale of ["fi", "sv", "en"] as const) {
      const drawn = drawnHours({ week, exceptions: [] }, locale, TODAY);
      expect(drawn.lines).toHaveLength(7);
      expect(drawn.text.length).toBeLessThanOrEqual(120);
    }
  });
});

describe("exceptions", () => {
  it("are one short line each, in each language", () => {
    const closed = { from: "2026-12-24", to: "2026-12-26", hours: null };
    expect(exceptionText(closed, "fi")).toBe("Suljettu 24.–26.12.");
    expect(exceptionText(closed, "sv")).toBe("Stängt 24–26.12");
    expect(exceptionText(closed, "en")).toBe("Closed 24–26 Dec");
    const day = { from: "2026-12-31", to: "2026-12-31", hours: open("08:00", "12:30") };
    expect(exceptionText(day, "fi")).toBe("31.12. avoinna 8–12.30");
    expect(exceptionText(day, "sv")).toBe("31.12 öppet 8–12.30");
    expect(exceptionText(day, "en")).toBe("31 Dec open 8–12:30");
    const overNewYear = { from: "2026-12-30", to: "2027-01-02", hours: null };
    expect(exceptionText(overNewYear, "fi")).toBe("Suljettu 30.12.–2.1.");
    expect(exceptionText(overNewYear, "sv")).toBe("Stängt 30.12–2.1");
    expect(exceptionText(overNewYear, "en")).toBe("Closed 30 Dec–2 Jan");
  });

  it("disappear by themselves after their last day, and a site shows the nearest three", () => {
    const hours: ClientHours = {
      ...bakery(),
      exceptions: [
        { from: "2026-11-30", to: "2026-12-01", hours: null },
        { from: "2026-12-02", to: "2026-12-02", hours: null },
        { from: "2027-01-06", to: "2027-01-06", hours: null },
        { from: "2026-12-24", to: "2026-12-26", hours: null },
        { from: "2027-02-01", to: "2027-02-07", hours: null },
      ],
    };
    expect(withoutPastExceptions(hours, TODAY).exceptions.map((e) => e.from)).toEqual(["2026-12-02", "2027-01-06", "2026-12-24", "2027-02-01"]);
    expect(exceptionLines(hours, "fi", TODAY)).toEqual(["Suljettu 2.12.", "Suljettu 24.–26.12.", "Suljettu 6.1."]);
    expect(exceptionLines(hours, "fi", "2026-12-03")).toEqual(["Suljettu 24.–26.12.", "Suljettu 6.1.", "Suljettu 1.–7.2."]);
  });

  it("win over the week on their dates", () => {
    const hours: ClientHours = { ...bakery(), exceptions: [{ from: "2026-12-24", to: "2026-12-26", hours: null }, { from: "2026-12-27", to: "2026-12-27", hours: open("10:00", "14:00") }] };
    expect(hoursOn(hours, "2026-12-23")).toEqual(open("07:00", "15:00")); // a Wednesday
    expect(hoursOn(hours, "2026-12-24")).toBeNull();
    expect(hoursOn(hours, "2026-12-27")).toEqual(open("10:00", "14:00")); // a Sunday, otherwise closed
    expect(hoursOn(hours, "2026-12-28")).toBeNull(); // a Monday
  });
});

describe("the checks", () => {
  const codes = (input: unknown) => {
    const result = checkHours(input, TODAY);
    return result.ok ? [] : result.problems.map((problem) => problem.code);
  };

  it("pass plain hours and hand back only the known fields, exceptions in date order", () => {
    const input = { ...bakery(), exceptions: [{ from: "2026-12-31", to: "2026-12-31", hours: open("08:00", "12:00"), note: "  Uudenvuodenaatto " }, { from: "2026-12-24", to: "2026-12-26", hours: null }] };
    const result = checkHours(input, TODAY);
    expect(result).toEqual({ ok: true, hours: { week: bakery().week, exceptions: [{ from: "2026-12-24", to: "2026-12-26", hours: null }, { from: "2026-12-31", to: "2026-12-31", hours: open("08:00", "12:00"), note: "Uudenvuodenaatto" }] } });
  });

  it("refuse times that are not times, and closing at or before opening", () => {
    expect(codes({ ...bakery(), week: { ...bakery().week, tue: open("7", "15") } })).toEqual(["time"]);
    expect(codes({ ...bakery(), week: { ...bakery().week, tue: open("25:00", "26:00") } })).toEqual(["time"]);
    expect(codes({ ...bakery(), week: { ...bakery().week, tue: open("15:00", "07:00") } })).toEqual(["order"]);
    expect(codes({ ...bakery(), week: { ...bakery().week, tue: open("07:00", "07:00") } })).toEqual(["order"]);
    expect(checkHours({ ...bakery(), week: { ...bakery().week, tue: open("15:00", "07:00") } }, TODAY)).toMatchObject({ problems: [{ day: "tue" }] });
  });

  it("refuse dates that do not exist, are in the wrong order, or are too far ahead", () => {
    const withException = (exception: unknown) => ({ ...bakery(), exceptions: [exception] });
    expect(codes(withException({ from: "2026-02-30", to: "2026-03-01", hours: null }))).toEqual(["date"]);
    expect(codes(withException({ from: "24.12.2026", to: "26.12.2026", hours: null }))).toEqual(["date"]);
    expect(codes(withException({ from: "2026-12-26", to: "2026-12-24", hours: null }))).toEqual(["dates_order"]);
    expect(codes(withException({ from: "2028-01-01", to: "2028-01-02", hours: null }))).toEqual(["too_far"]);
    expect(codes(withException({ from: "2026-12-24", to: "2028-06-01", hours: null }))).toEqual(["too_long"]);
    expect(codes(withException({ from: "2026-12-24", to: "2026-12-24", hours: open("12:00", "08:00") }))).toEqual(["order"]);
  });

  it("refuse two exceptions for the same day", () => {
    const exceptions = [{ from: "2026-12-24", to: "2026-12-26", hours: null }, { from: "2026-12-31", to: "2026-12-31", hours: null }, { from: "2026-12-26", to: "2026-12-27", hours: open("10:00", "14:00") }];
    expect(checkHours({ ...bakery(), exceptions }, TODAY)).toEqual({ ok: false, problems: [{ code: "overlap", exception: 2 }] });
  });

  it("refuse a long note, and markup or invisible characters in it", () => {
    const withNote = (note: unknown) => ({ ...bakery(), exceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: null, note }] });
    expect(codes(withNote("x".repeat(61)))).toEqual(["note_long"]);
    expect(codes(withNote("<script>alert(1)</script>"))).toEqual(["note_characters"]);
    expect(codes(withNote("<b>Joulu</b>"))).toEqual(["note_characters"]);
    expect(codes(withNote("Joulu\u0000"))).toEqual(["note_characters"]);
    expect(codes(withNote(7))).toEqual(["shape"]);
    expect(codes(withNote("Joulu & uusivuosi"))).toEqual([]);
  });

  it("refuse extra fields, missing days and more than twenty exceptions", () => {
    expect(codes({ ...bakery(), published: true })).toEqual(["shape"]);
    expect(codes({ ...bakery(), week: { ...bakery().week, holiday: null } })).toEqual(["shape"]);
    expect(codes({ week: { mon: null }, exceptions: [] })).toEqual(["shape"]);
    expect(codes({ ...bakery(), week: { ...bakery().week, tue: { open: "07:00", close: "15:00", clientId: "x" } } })).toEqual(["shape"]);
    expect(codes({ ...bakery(), exceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: null, html: "<p>" }] })).toEqual(["shape"]);
    expect(codes({ ...bakery(), exceptions: [{ from: "2026-12-24", to: "2026-12-24" }] })).toEqual(["shape"]);
    expect(codes({ ...bakery(), exceptions: Array.from({ length: 21 }, () => ({ from: "2026-12-24", to: "2026-12-24", hours: null })) })).toEqual(["too_many"]);
    expect(codes(null)).toEqual(["shape"]);
    expect(codes("Ti–La 7–15")).toEqual(["shape"]);
  });
});

describe("reading hours a site already has", () => {
  it("understands the lines the sites use, in each language", () => {
    expect(weekFromText("Ti–La 7–15\nSu–Ma suljettu")).toEqual(bakery().week);
    expect(weekFromText("Tis–Lör 7–15\nSön–Mån stängt")).toEqual(bakery().week);
    expect(weekFromText("Tue–Sat 7–15\nSun–Mon closed")).toEqual(bakery().week);
    expect(weekFromText("Mån–fre 7–17, lör 8–14.")).toMatchObject({ mon: open("07:00", "17:00"), fri: open("07:00", "17:00"), sat: open("08:00", "14:00"), sun: null });
    expect(weekFromText("Ma–Pe 07.00–17.00, La 8–14")).toMatchObject({ mon: open("07:00", "17:00"), sat: open("08:00", "14:00") });
    expect(weekFromText("Mån–fre 11–22 · Lör: 12–23 · Sön stängt")).toMatchObject({ fri: open("11:00", "22:00"), sat: open("12:00", "23:00"), sun: null });
    expect(weekFromText("ma - pe klo 8 - 16")).toMatchObject({ mon: open("08:00", "16:00"), sat: null });
  });

  it("gives up on anything it does not understand, rather than guess", () => {
    expect(weekFromText("Vardagar 9–17, besök enligt överenskommelse")).toBeNull();
    expect(weekFromText("Varje dag 8–16")).toBeNull();
    expect(weekFromText("Ma–Pe 6–18 (Anna Testinen paikalla)")).toBeNull();
    expect(weekFromText("Ma–Pe 16–8")).toBeNull();
    expect(weekFromText("")).toBeNull();
  });
});

describe("times as people type them", () => {
  // Postel's law (ui-research.md Q3): "7", "7.30", "07:30" and "7-15" are all a time. What is not clear is not guessed.
  const cases: [string, ReturnType<typeof readTime>][] = [
    ["07:30", { kind: "time", time: "07:30", exact: true }],
    [" 07:30 ", { kind: "time", time: "07:30", exact: true }],
    ["7", { kind: "time", time: "07:00", exact: false }],
    ["07", { kind: "time", time: "07:00", exact: false }],
    ["0", { kind: "time", time: "00:00", exact: false }],
    ["23", { kind: "time", time: "23:00", exact: false }],
    ["7.30", { kind: "time", time: "07:30", exact: false }],
    ["7:30", { kind: "time", time: "07:30", exact: false }],
    ["7,30", { kind: "time", time: "07:30", exact: false }],
    ["07.30", { kind: "time", time: "07:30", exact: false }],
    ["730", { kind: "time", time: "07:30", exact: false }],
    ["0730", { kind: "time", time: "07:30", exact: false }],
    ["1530", { kind: "time", time: "15:30", exact: false }],
    ["klo 7", { kind: "time", time: "07:00", exact: false }],
    ["kl. 15.30", { kind: "time", time: "15:30", exact: false }],
    ["7 pm", { kind: "time", time: "19:00", exact: false }],
    ["12am", { kind: "time", time: "00:00", exact: false }],
    ["12 p.m.", { kind: "time", time: "12:00", exact: false }],
    ["7-15", { kind: "range", open: "07:00", close: "15:00" }],
    ["7–15", { kind: "range", open: "07:00", close: "15:00" }],
    ["7.30 - 15", { kind: "range", open: "07:30", close: "15:00" }],
    ["07:00—16:30", { kind: "range", open: "07:00", close: "16:30" }],
    ["", { kind: "empty" }],
    ["   ", { kind: "empty" }],
    // 7.30 or 7.03? Not read; the likely one is offered.
    ["7.3", { kind: "unclear", suggestion: "07:30" }],
    ["15,5", { kind: "unclear", suggestion: "15:50" }],
    ["7.7", { kind: "unclear" }],
    ["24", { kind: "unclear" }],
    ["24:00", { kind: "unclear" }],
    ["7.60", { kind: "unclear" }],
    ["1260", { kind: "unclear" }],
    ["13 pm", { kind: "unclear" }],
    ["7 15", { kind: "unclear" }],
    ["7-", { kind: "unclear" }],
    ["-7", { kind: "unclear" }],
    ["7-15-18", { kind: "unclear" }],
    ["7-x", { kind: "unclear" }],
    ["aamulla", { kind: "unclear" }],
    ["<b>7</b>", { kind: "unclear" }],
  ];
  it.each(cases)("reads %j", (typed, expected) => {
    expect(readTime(typed)).toEqual(expected);
  });

  it("fills a day from a range in either field, and guesses nothing when the other field says something else", () => {
    expect(readTimes("7-15", "")).toEqual({ open: "07:00", close: "15:00", read: true, unclear: [] });
    expect(readTimes("7-15", "15")).toEqual({ open: "07:00", close: "15:00", read: true, unclear: [] });
    expect(readTimes("", "8.30–16")).toEqual({ open: "08:30", close: "16:00", read: true, unclear: [] });
    expect(readTimes("7-15", "16:00")).toEqual({ open: "7-15", close: "16:00", read: false, unclear: [{ field: "open" }] });
    expect(readTimes("9", "7-15")).toEqual({ open: "9", close: "7-15", read: false, unclear: [{ field: "close" }] });
  });

  it("reads each field by itself, keeps what is not clear as typed, and says whether anything was read", () => {
    expect(readTimes("07:00", "15:00")).toEqual({ open: "07:00", close: "15:00", read: false, unclear: [] });
    expect(readTimes("7", "15:00")).toEqual({ open: "07:00", close: "15:00", read: true, unclear: [] });
    expect(readTimes("7.3", "15")).toEqual({ open: "7.3", close: "15:00", read: true, unclear: [{ field: "open", suggestion: "07:30" }] });
    expect(readTimes("", "")).toEqual({ open: "", close: "", read: false, unclear: [] });
    // The checks stay strict: what was not read is refused there, in words.
    expect(checkHours({ ...bakery(), week: { ...bakery().week, tue: open("7.3", "15:00") } }, TODAY)).toMatchObject({ ok: false, problems: [{ code: "time", day: "tue" }] });
  });

  it("offers the afternoon for a closing time before the opening, and nothing when that does not help", () => {
    expect(laterCloseTime("07:00", "03:00")).toBe("15:00");
    expect(laterCloseTime("16:00", "08:00")).toBe("20:00");
    expect(laterCloseTime("10:00", "10:00")).toBe("22:00");
    expect(laterCloseTime("12:30", "01:15")).toBe("13:15");
    expect(laterCloseTime("16:00", "15:00")).toBeNull();
    expect(laterCloseTime("20:00", "07:00")).toBeNull();
    expect(laterCloseTime("07:00", "15:00")).toBeNull();
    expect(laterCloseTime("7", "3")).toBeNull();
  });
});

describe("today", () => {
  it("is the date in Finland, not in UTC", () => {
    expect(todayInFinland(new Date("2026-12-02T21:30:00Z"))).toBe("2026-12-02");
    expect(todayInFinland(new Date("2026-12-02T22:30:00Z"))).toBe("2026-12-03");
    expect(todayInFinland(new Date("2026-06-30T21:30:00Z"))).toBe("2026-07-01");
  });
});
