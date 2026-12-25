import { etb } from "../../shared/format";
import { t } from "../../shared/i18n";
import type { Product } from "./api";

/** 47,000 becomes 50,000, and 4,300 becomes 4,500: a budget someone would say. */
function roundUp(price: number) {
  const unit = 10 ** Math.max(Math.floor(Math.log10(price)), 1) / 2;
  return Math.ceil(price / unit) * unit;
}

/** Questions for one category, the most useful first. Each has at least one listing that answers it. */
function questionsFor(category: string, products: Product[]) {
  const questions: string[] = [];
  const prices = products.map((product) => product.priceEtb).sort((a, b) => a - b);
  const budget = roundUp(prices[Math.floor((prices.length - 1) / 2)]);
  if (budget < prices[prices.length - 1]) questions.push(t("suggest.under", { category, price: etb(budget) }));

  const compared = products.filter((product) => product.market).sort((a, b) => b.market!.shops - a.market!.shops)[0];
  if (compared) questions.push(t("suggest.cheapest", { name: compared.name }));

  const memory = products.map((product) => Number(product.specs.ramGb) || 0);
  const most = Math.max(...memory);
  if (most && memory.some((size) => size && size < most)) questions.push(t("suggest.ram", { category, n: most }));

  const newest = [...products].sort((a, b) => (b.confirmedAt ?? "").localeCompare(a.confirmedAt ?? ""))[0];
  questions.push(t("suggest.about", { name: newest.name }));
  return questions;
}

/** Example questions about what is listed right now, taking turns between categories. */
export function suggestions(products: Product[] = [], count = 3) {
  const categories = new Map<string, Product[]>();
  for (const product of products) {
    const category = product.category.trim();
    // A whole sentence typed as a category does not make a question.
    if (product.available === false || category.length > 30 || product.name.length > 50) continue;
    const key = category.toLowerCase();
    categories.set(key, [...(categories.get(key) ?? []), product]);
  }
  const lists = [...categories.values()].sort((a, b) => b.length - a.length).map((list) => questionsFor(list[0].category.trim(), list));
  return Array.from({ length: 4 }, (_, round) => lists.flatMap((list) => list.slice(round, round + 1))).flat().slice(0, count);
}
