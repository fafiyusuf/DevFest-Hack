// Number checks. A language model can state a price that no seller ever listed, so any
// sizeable number, percentage or time span in its text has to exist in the data it was given.

type Found = { value: number; percent: boolean; time: boolean; text: string };

// Thousands, percentages and time spans are also written in Amharic ("30 ሺህ", "2 ቀን"), Tigrinya
// ("30 ሽሕ", "2 መዓልቲ"), Somali ("30 kun", "2 maalmood") and Afaan Oromo, where the unit comes
// first ("kuma 30", "guyyaa 2").
const PATTERN = new RegExp(
  [
    String.raw`(?<before>\bkuma\s+|\b(?:dhibbeentaa|boqolkiiba)\s+|\b(?:guyyaa|guyyoota|torban|torbee|ji['’]a|waggaa|sa['’]aatii?|daqiiqaa)\s+)?`,
    String.raw`(?<![\d.])(?<digits>\d{1,3}(?:[,\u00a0]\d{3})+(?!\d)|\d+(?:\.\d+)?)`,
    String.raw`(?<thousand>\s*k\b|\s*kun\b|\s*ሺ[ህሕ]?|\s*ሽ[ህሕ])?`,
    String.raw`(?<percent>\s*%|\s*percent\b|\s*በመቶ|\s*ሚእታዊት?|\s*boqolkiiba\b|\s*ፐርሰንት)?`,
    String.raw`(?<time>\s*-?\s*(?:(?:minute|hour|day|week|month|year)s?\b|(?:daqiiq|saac|maalin|maalm|toddobaad|usbuuc|bilood|sannad|sanad)\w*|(?:ደቒቕ|ደቓይቕ|ሰዓታት|መዓልቲ|መዓልታት|ሰሙን|ሰሙናት|ወርሒ|ኣዋርሕ|ዓመታት)|የ?(?:ደቂቃ|ሰዓት|ሰአት|ቀን|ቀናት|ሳምንት|ወር|ወራት|ዓመት|አመት)))?`,
  ].join(""),
  "giu",
);

function numbers(text: string): Found[] {
  return [...text.matchAll(PATTERN)].map((match) => {
    const { before = "", digits, thousand, percent, time } = match.groups as Record<string, string | undefined> & { digits: string };
    const unit = before.trim().toLowerCase();
    const plain = Number(digits.replace(/[,\u00a0]/g, ""));
    const percentFirst = unit === "dhibbeentaa" || unit === "boqolkiiba";
    // "kun" is thousand in Somali and "this" in Afaan Oromo, as in "38,000 kun".
    const isThousand = thousand && !(plain >= 1000 && /kun/i.test(thousand));
    return {
      value: plain * (isThousand || unit === "kuma" ? 1000 : 1),
      percent: Boolean(percent) || percentFirst,
      time: Boolean(time) || (unit !== "" && unit !== "kuma" && !percentFirst),
      text: match[0].trim(),
    };
  });
}

/** The amounts a text mentions. */
export const amounts = (text: string) => numbers(text).filter((entry) => !entry.time).map((entry) => entry.value);

/** True when every number in `text` is also in `source`, however small. For facts copied into a listing. */
export function everyNumberIn(text: string, source: string) {
  const known = new Set(numbers(source).map((entry) => entry.value));
  return numbers(text).every((entry) => known.has(entry.value));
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

/**
 * Letters that belong to none of our languages. Models sometimes slip an Arabic or Chinese letter
 * into a Tigrinya word. Letters a shop itself used, for example in a product name, are fine.
 */
export const strangeLetters = (text: string, source: string) =>
  [...new Set(text.match(/(?![\p{Script=Latin}\p{Script=Ethiopic}])\p{L}/gu))].filter((letter) => !source.includes(letter));

/** The text numbers are checked against. Ids are dropped, since their digits are not facts. */
export const groundingSource = (data: unknown) => JSON.stringify(data, (key, value) => (key === "id" ? undefined : value));

export function priceDifferences(prices: number[]) {
  return prices.flatMap((a) => prices.map((b) => Math.abs(a - b)));
}
