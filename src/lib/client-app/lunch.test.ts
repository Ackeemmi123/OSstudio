/**
 * The lunch menu: how a line of a lunch list is read, the checks, the days
 * that drop off, and how a site writes it in each language.
 */
import { describe, expect, it } from "vitest";
import { checkLunch, dishLine, drawnLunch, hasPastLunch, lunchDayLabel, lunchFormDays, parseDish, priceText, unreadMarks, withDishesFrom, withMarksRead, withoutPastLunch, type ClientLunch } from "./lunch";
import { safeLunch } from "./translation-check";

// Monday 7 December 2026.
const MON = "2026-12-07";
const lunch = (): ClientLunch => ({
  language: "fi",
  days: [
    { date: "2026-12-07", dishes: [{ words: { fi: "Lohikeitto", sv: "Laxsoppa" }, diets: ["L", "G"], price: 1290 }, { words: { fi: "Kasvislasagne" }, diets: ["VEG"] }] },
    { date: "2026-12-08", dishes: [{ words: { fi: "Lihapullat ja perunamuusi", sv: "Köttbullar och potatismos" } }] },
  ],
});

describe("reading a line of a lunch list", () => {
  it("reads the name, the marks and the price, in either order", () => {
    expect(parseDish("Lohikeitto L, G 12,90")).toEqual({ name: "Lohikeitto", diets: ["L", "G"], price: 1290 });
    expect(parseDish("Lohikeitto 12,90 € L,G")).toEqual({ name: "Lohikeitto", diets: ["L", "G"], price: 1290 });
    expect(parseDish("  - Kasvislasagne (VEG, L)  ")).toEqual({ name: "Kasvislasagne", diets: ["L", "VEG"] });
    expect(parseDish("Kanakeitto M/G 11€")).toEqual({ name: "Kanakeitto", diets: ["G", "M"], price: 1100 });
    expect(parseDish("Lihapullat ja perunamuusi")).toEqual({ name: "Lihapullat ja perunamuusi" });
    expect(parseDish("Päivän keitto 9.5")).toEqual({ name: "Päivän keitto", price: 950 });
    expect(parseDish("Lounasbuffet 13 eur")).toEqual({ name: "Lounasbuffet", price: 1300 });
    expect(parseDish("")).toBeNull();
    expect(parseDish("   ")).toBeNull();
  });

  it("leaves in the name what is not clearly a mark or a price", () => {
    // A number alone may be part of the name.
    expect(parseDish("Pizza 4")).toEqual({ name: "Pizza 4" });
    // A weight is not a claim that the dish is gluten-free, in either case of the letter.
    expect(parseDish("Pihvi 200 g")).toEqual({ name: "Pihvi 200 g" });
    expect(parseDish("Pihvi 200 G")).toEqual({ name: "Pihvi 200 G" });
    // Lower-case letters are words, never marks.
    expect(parseDish("Kala ja m")).toEqual({ name: "Kala ja m" });
    // A line that is only marks or only a price has no dish to hang them on: it is a name.
    expect(parseDish("L, G")?.name).toBe("L, G");
    expect(parseDish("12,90 €")?.name).toBe("12,90 €");
  });

  it("writes a stored dish back as the line it was", () => {
    const day = lunch().days[0];
    expect(dishLine(day.dishes[0], "fi")).toBe("Lohikeitto L, G 12,90 €");
    expect(parseDish(dishLine(day.dishes[0], "fi"))).toEqual({ name: "Lohikeitto", diets: ["L", "G"], price: 1290 });
    expect(dishLine(day.dishes[1], "fi")).toBe("Kasvislasagne VEG");
  });
});

describe("the checks on a lunch menu", () => {
  it("take a week's lunch and hand it back with nothing else", () => {
    expect(checkLunch(lunch(), MON)).toEqual({ ok: true, lunch: lunch() });
    expect(checkLunch({ language: "fi", days: [] }, MON)).toEqual({ ok: true, lunch: { language: "fi", days: [] } });
    // The marks always come back in the one order.
    const mixed = lunch();
    mixed.days[0].dishes[0].diets = ["G", "L"];
    expect(checkLunch(mixed, MON)).toEqual({ ok: true, lunch: lunch() });
  });

  it("refuse what is not right, and say where", () => {
    const bad = (change: (value: ClientLunch) => unknown) => {
      const value = lunch();
      const changed = change(value);
      const checked = checkLunch(changed === undefined ? value : changed, MON);
      return checked.ok ? [] : checked.problems;
    };
    expect(bad(() => [])).toEqual([{ code: "shape" }]);
    expect(bad((value) => ({ ...value, extra: 1 }))).toEqual([{ code: "shape" }]);
    expect(bad((value) => ({ ...value, language: "de" }))).toEqual([{ code: "shape" }]);
    expect(bad((value) => void (value.days[0].date = "2026-02-30"))).toEqual([{ code: "date" }]);
    expect(bad((value) => void (value.days[0].date = "2026-12-06"))).toEqual([{ code: "ended", day: "2026-12-06" }]);
    expect(bad((value) => void (value.days[1].date = "2026-12-21"))).toEqual([{ code: "too_far", day: "2026-12-21" }]);
    // One entry per day, the earliest first.
    expect(bad((value) => void (value.days[1].date = "2026-12-07"))).toEqual([{ code: "shape", day: "2026-12-07" }]);
    expect(bad((value) => void value.days.reverse())).toContainEqual({ code: "shape", day: "2026-12-07" });
    expect(bad((value) => void (value.days[0].dishes = []))).toEqual([{ code: "shape", day: "2026-12-07" }]);
    expect(bad((value) => void (value.days[0].dishes = Array.from({ length: 9 }, () => ({ words: { fi: "Keitto" } }))))).toEqual([{ code: "too_many_dishes", day: "2026-12-07" }]);
    expect(bad((value) => void (value.days[0].dishes[1].words = { sv: "Bara svenska" }))).toEqual([{ code: "shape", day: "2026-12-07", dish: 1 }]);
    expect(bad((value) => void (value.days[0].dishes[0].words.fi = "x".repeat(81)))).toEqual([{ code: "dish_long", day: "2026-12-07", dish: 0 }]);
    expect(bad((value) => void (value.days[0].dishes[0].words.sv = "<b>Laxsoppa</b>"))).toEqual([{ code: "characters", day: "2026-12-07", dish: 0 }]);
    expect(bad((value) => void (value.days[0].dishes[0].words.fi = "Lohi​keitto"))).toEqual([{ code: "characters", day: "2026-12-07", dish: 0 }]);
    expect(bad((value) => void (value.days[0].dishes[0].diets = ["L", "X"] as never))).toEqual([{ code: "diets", day: "2026-12-07", dish: 0 }]);
    expect(bad((value) => void (value.days[0].dishes[0].diets = ["L", "L"]))).toEqual([{ code: "diets", day: "2026-12-07", dish: 0 }]);
    for (const price of [0, -5, 12.5, 100000, "1290"]) expect(bad((value) => void (value.days[0].dishes[0].price = price as never)), String(price)).toEqual([{ code: "price", day: "2026-12-07", dish: 0 }]);
    expect(bad((value) => void ((value.days[0].dishes[0] as unknown as Record<string, unknown>).html = "<p>"))).toEqual([{ code: "shape", day: "2026-12-07", dish: 0 }]);
    expect(bad((value) => void (value.days = Array.from({ length: 15 }, (_, n) => ({ date: `2026-12-${String(7 + n).padStart(2, "0")}`, dishes: [{ words: { fi: "Keitto" } }] }))))).toContainEqual({ code: "too_many_days" });
  });
});

describe("each day's lunch drops off after its day", () => {
  it("keeps today and later, and nothing when every day is over", () => {
    expect(withoutPastLunch(lunch(), "2026-12-07")?.days.map((day) => day.date)).toEqual(["2026-12-07", "2026-12-08"]);
    expect(withoutPastLunch(lunch(), "2026-12-08")?.days.map((day) => day.date)).toEqual(["2026-12-08"]);
    expect(withoutPastLunch(lunch(), "2026-12-09")).toBeNull();
    expect(withoutPastLunch(null, MON)).toBeNull();
    expect(hasPastLunch(lunch(), "2026-12-07")).toBe(false);
    expect(hasPastLunch(lunch(), "2026-12-08")).toBe(true);
  });
});

describe("the lunch as a site writes it", () => {
  it("names each day and writes prices in each language's way", () => {
    expect(lunchDayLabel("2026-12-07", "fi")).toBe("Maanantai 7.12.");
    expect(lunchDayLabel("2026-12-07", "sv")).toBe("Måndag 7.12");
    expect(lunchDayLabel("2026-12-13", "en")).toBe("Sunday 13 Dec");
    expect(priceText(1290, "fi")).toBe("12,90 €");
    expect(priceText(900, "sv")).toBe("9,00 €");
    expect(priceText(1205, "en")).toBe("€12.05");
  });

  it("shows a dish in the client's own words where it has no translation, and says what the marks mean", () => {
    const fi = drawnLunch(lunch(), "fi", MON)!;
    expect(fi.heading).toBe("Lounaslista");
    expect(fi.days[0]).toEqual({ date: "2026-12-07", label: "Maanantai 7.12.", dishes: [{ name: "Lohikeitto", diets: "L, G", price: "12,90 €" }, { name: "Kasvislasagne", diets: "VEG" }] });
    expect(fi.legend).toBe("L = laktoositon, G = gluteeniton, VEG = kasvisruoka");
    const sv = drawnLunch(lunch(), "sv", MON)!;
    expect(sv.days[0].dishes.map((dish) => dish.name)).toEqual(["Laxsoppa", "Kasvislasagne"]);
    expect(sv.legend).toBe("L = laktosfri, G = glutenfri, VEG = vegetarisk");
    // On Tuesday, Monday is gone, and with it the marks only Monday's dishes had.
    const tuesday = drawnLunch(lunch(), "fi", "2026-12-08")!;
    expect(tuesday.days.map((day) => day.label)).toEqual(["Tiistai 8.12."]);
    expect(tuesday.legend).toBeUndefined();
    expect(drawnLunch(lunch(), "fi", "2026-12-09")).toBeNull();
    expect(drawnLunch(undefined, "fi", MON)).toBeNull();
  });
});

describe("the days the form offers", () => {
  it("is the rest of this week, and from Friday on next week too", () => {
    expect(lunchFormDays("2026-12-07")).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(lunchFormDays("2026-12-10")).toEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(lunchFormDays("2026-12-11")).toHaveLength(10);
    expect(lunchFormDays("2026-12-13")).toEqual(["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    // A later day that already has a lunch is kept in the form.
    expect(lunchFormDays("2026-12-10", { language: "fi", days: [{ date: "2026-12-15", dishes: [{ words: { fi: "Keitto" } }] }] })).toContain("2026-12-15");
    // Every day the form offers is one the checks take.
    for (const today of ["2026-12-07", "2026-12-11", "2026-12-13"]) {
      const days = lunchFormDays(today).map((date) => ({ date, dishes: [{ words: { fi: "Keitto" } }] }));
      expect(checkLunch({ language: "fi", days }, today).ok, today).toBe(true);
    }
  });
});

describe("a translated dish name", () => {
  it("stands when it says what the client wrote, and falls back to the client's own words when it adds something", () => {
    const value = lunch();
    value.days[0].dishes[0].words.sv = "Laxsoppa med Saarinens bröd 24";
    const { lunch: safe, left } = safeLunch(value);
    expect(safe.days[0].dishes[0].words).toEqual({ fi: "Lohikeitto" });
    expect(safe.days[1].dishes[0].words.sv).toBe("Köttbullar och potatismos");
    expect(left).toEqual([{ language: "sv", reason: expect.stringContaining("24") }]);
    expect(drawnLunch(safe, "sv", MON)!.days[0].dishes[0].name).toBe("Lohikeitto");
    expect(safeLunch(lunch())).toEqual({ lunch: lunch(), left: [] });
  });
});

describe("marks written in small letters", () => {
  it("finds known marks a name still ends with, in any case and any of the usual ways of writing them", () => {
    expect(unreadMarks("Broileripasta l, g")).toEqual({ name: "Broileripasta", marks: "l, g" });
    expect(unreadMarks("Kana VL, g")).toEqual({ name: "Kana", marks: "VL, g" });
    expect(unreadMarks("Kasviskeitto (ve)")).toEqual({ name: "Kasviskeitto", marks: "ve" });
    expect(unreadMarks("Lax med dill l/g")).toEqual({ name: "Lax med dill", marks: "l/g" });
  });

  it("leaves alone a weight, a name with no marks, marks that were read, and a line that is only a mark", () => {
    expect(unreadMarks("Pihvi 200 g")).toBeNull();
    expect(unreadMarks("Lohikeitto")).toBeNull();
    expect(unreadMarks("Veggie burger")).toBeNull();
    expect(unreadMarks(parseDish("Lohikeitto L, G 12,90")!.name)).toBeNull();
    expect(unreadMarks("l")).toBeNull();
  });

  it("writes such a line again with its marks in capitals, keeping its price and the marks that were read, and every other line as typed", () => {
    expect(withMarksRead("Broileripasta l, g 11,50\nLohikeitto L, G 12,90\n\nPihvi 200 g")).toBe("Broileripasta L, G 11,50 €\nLohikeitto L, G 12,90\n\nPihvi 200 g");
    expect(parseDish(withMarksRead("Broileripasta l, g 11,50"))).toEqual({ name: "Broileripasta", diets: ["L", "G"], price: 1150 });
    // "Kana l G": G was read, l stayed in the name. Both are marks after the fix.
    expect(parseDish(withMarksRead("Kana l G"))).toEqual({ name: "Kana", diets: ["L", "G"] });
  });
});

describe("copying a day's dishes to the next", () => {
  it("fills an empty day with the day before's dishes", () => {
    expect(withDishesFrom("", "Lohikeitto L, G 12,90\nKasvislasagne VEG")).toBe("Lohikeitto L, G 12,90\nKasvislasagne VEG");
  });

  it("never takes away what is typed: it adds only the dishes the day does not have yet, once each, in their order", () => {
    expect(withDishesFrom("Lihakeitto\nKasvislasagne VEG\n", "Lohikeitto\nKasvislasagne VEG\n\n  Salaattipöytä  \nLohikeitto")).toBe("Lihakeitto\nKasvislasagne VEG\nLohikeitto\nSalaattipöytä");
  });

  it("changes nothing when the day before is empty or has nothing new", () => {
    expect(withDishesFrom("Lihakeitto", "")).toBe("Lihakeitto");
    expect(withDishesFrom("Lihakeitto", " Lihakeitto ")).toBe("Lihakeitto");
  });
});
