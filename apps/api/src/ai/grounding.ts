// Number checks. A language model can state a price that no seller ever listed, so any
// sizeable number, percentage or time span in its text has to exist in the data it was given.

type Found = { value: number; percent: boolean; time: boolean; text: string };

// Thousands, percentages and time spans are also written in Amharic ("30 ሺህ", "2 ቀን") and
// Afaan Oromo, where the unit comes first ("kuma 30", "guyyaa 2").
const PATTERN = new RegExp(
  [
    String.raw`(?<before>\bkuma\s+|\bdhibbeentaa\s+|\b(?:guyyaa|guyyoota|torban|torbee|ji['’]a|waggaa|sa['’]aatii?|daqiiqaa)\s+)?`,
    String.raw`(?<![\d.])(?<digits>\d{1,3}(?:[,\u00a0]\d{3})+(?!\d)|\d+(?:\.\d+)?)`,
    String.raw`(?<thousand>\s*k\b|\s*ሺህ?)?`,
    String.raw`(?<percent>\s*%|\s*percent\b|\s*በመቶ|\s*ፐርሰንት)?`,
    String.raw`(?<time>\s*-?\s*(?:(?:minute|hour|day|week|month|year)s?\b|የ?(?:ደቂቃ|ሰዓት|ሰአት|ቀን|ቀናት|ሳምንት|ወር|ወራት|ዓመት|አመት)))?`,
  ].join(""),
  "giu",
);

function numbers(text: string): Found[] {
  return [...text.matchAll(PATTERN)].map((match) => {
    const { before = "", digits, thousand, percent, time } = match.groups as Record<string, string | undefined> & { digits: string };
    const unit = before.trim().toLowerCase();
    return {
      value: Number(digits.replace(/[,\u00a0]/g, "")) * (thousand || unit === "kuma" ? 1000 : 1),
      percent: Boolean(percent) || unit === "dhibbeentaa",
      time: Boolean(time) || (unit !== "" && unit !== "kuma" && unit !== "dhibbeentaa"),
      text: match[0].trim(),
    };
  });
}

/** Returns the numbers in `text` that `source` does not support. Small plain counts are ignored. */
export function unsupportedNumbers(text: string, source: string, derived: Iterable<number> = []) {
  const known = numbers(source);
  const values = new Set([...known.map((entry) => entry.value), ...derived]);
  return numbers(text)
    .filter((entry) => {
      if (entry.percent) return !known.some((item) => item.percent && item.value === entry.value);
      if (entry.time) return !known.some((item) => item.time && item.value === entry.value);
      return entry.value >= 100 && !values.has(entry.value);
    })
    .map((entry) => entry.text);
}

/** The text numbers are checked against. Ids are dropped, since their digits are not facts. */
export const groundingSource = (data: unknown) => JSON.stringify(data, (key, value) => (key === "id" ? undefined : value));

export function priceDifferences(prices: number[]) {
  return prices.flatMap((a) => prices.map((b) => Math.abs(a - b)));
}
