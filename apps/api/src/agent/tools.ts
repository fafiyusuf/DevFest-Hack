import type { FunctionDeclaration } from "@google/genai";
import { Prisma, type Shop } from "@prisma/client";
import { z } from "zod";
import { describe, searchProducts, type CatalogueProduct } from "../ai/catalogue.js";
import { toVector } from "../ai/indexing.js";
import { search } from "../ai/voyage.js";
import { prisma, publicProduct } from "../db.js";
import { asLanguage, guessLanguage } from "../i18n.js";
import { LANGUAGE_NAMES } from "../ai/shopper.js";
import { comparableListings } from "../insights.js";
import { createOrderRequest, OrderError } from "../orders.js";

export type PendingOrder = { productId: string; quantity: number };

/** Set by the server for every run. The model never sees or chooses the shop or the customer. */
export type ToolContext = {
  shop: Shop;
  conversationId: string | null;
  customer: { id: string; name: string } | null;
  /** What an earlier reply asked the customer to confirm. */
  pendingOrder: PendingOrder | null;
  /** Products the model has seen in this run. */
  seen: Map<string, CatalogueProduct>;
  /** Products whose stock the owner confirmed in a saved answer that is still fresh. Null is the whole shop. */
  confirmedStock: Set<string | null>;
  escalation: { question: string; reason: string; productId: string | null } | null;
  orderId: string | null;
  /** The model was already told once to write to the owner in their language. */
  languageReminded?: boolean;
};

const productId = z.string().min(1).max(64);
const schemas = {
  search_catalog: z.object({
    query: z.string().max(300).describe("What the customer wants, in plain English. Keep brand and model names. Leave out the budget"),
    max_price: z.number().nullish(),
    min_price: z.number().nullish(),
    condition: z.enum(["new", "used", "refurbished"]).nullish(),
  }),
  get_product: z.object({ product_id: productId }),
  search_shop_knowledge: z.object({
    query: z.string().min(1).max(300).describe("The question in plain English"),
    product_id: productId.nullish().describe("The product it is about, if any"),
  }),
  compare_products: z.object({ product_ids: z.array(productId).min(2).max(3) }),
  get_price_insight: z.object({ product_id: productId }),
  ask_owner: z.object({
    question: z.string().min(3).max(400).describe("One clear question in the owner's language (ownerLanguage in the input), naming the product"),
    product_id: productId.nullish(),
    reason: z.string().max(200).describe("Why you cannot answer, in the owner's language"),
  }),
  create_order_request: z.object({
    product_id: productId,
    qty: z.number().int().min(1).max(100),
    note: z.string().max(400).nullish().describe("Anything the customer asked to pass on"),
  }),
  update_conversation_summary: z.object({ summary: z.string().max(600).describe("What this customer needs, their budget and what is decided, in English") }),
};
export type ToolName = keyof typeof schemas;

/** How the agent ends its turn. Handled by the loop, which checks the text before anything is sent. */
export const SEND_REPLY = "send_reply";
export const replyArgs = z.object({
  text: z.string().min(1).max(1500).describe("Exactly the message the customer will read, once, in their language. No notes, no quotation marks around it, no alternatives"),
});

const descriptions: Record<ToolName, string> = {
  search_catalog: "Searches this shop's listings. Use it when the customer describes a need or asks what else there is.",
  get_product: "Reads one listing with its current price and stock status.",
  search_shop_knowledge: "Searches answers the owner gave before. Use it before ask_owner.",
  compare_products: "Reads two or three listings side by side.",
  get_price_insight: "Listed prices of the same model across Gebeya Mini App. These are listed prices, not a market value.",
  ask_owner: "Sends a question to the shop owner. The customer is answered automatically when the owner replies.",
  create_order_request: "Records an order request. The first call returns details for the customer to confirm. Call again after they say yes.",
  update_conversation_summary: "Replaces your saved notes about this conversation.",
};

export const toolDeclarations = (names: ToolName[]): FunctionDeclaration[] =>
  [
    ...names.map((name) => ({ name, description: descriptions[name], parametersJsonSchema: z.toJSONSchema(schemas[name]) })),
    { name: SEND_REPLY, description: "Sends your message to the customer and ends your turn. Call it last, on its own or together with ask_owner.", parametersJsonSchema: z.toJSONSchema(replyArgs) },
  ];
/** A reply may come in the same step as these, because it does not depend on what they return. */
export const REPLY_CAN_FOLLOW: string[] = ["ask_owner", "update_conversation_summary"];
export const ALL_TOOLS = Object.keys(schemas) as ToolName[];

const NOT_FOUND = { error: "No such product in this shop. Use an id from a tool result." };

export function forAgent(product: CatalogueProduct) {
  const { availability: _availability, shop: _shop, ...listing } = describe(product);
  const stockStatus =
    product.available === null ? "unknown: do not claim it is available, call ask_owner if stock matters" : product.available ? "in_stock" : "out_of_stock";
  return { ...listing, stockStatus };
}

export async function runTool(name: string, rawArgs: unknown, context: ToolContext): Promise<Record<string, unknown>> {
  if (!(name in schemas)) return { error: `Unknown tool ${name}` };
  const parsed = schemas[name as ToolName].safeParse(rawArgs);
  if (!parsed.success) return { error: `Invalid arguments: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` };
  return handlers[name as ToolName](parsed.data as never, context);
}

/** Only this shop's listings can ever be read. */
async function ownProducts(ids: string[], context: ToolContext) {
  const rows = await prisma.product.findMany({ where: { id: { in: ids }, shopId: context.shop.id, archivedAt: null }, select: publicProduct });
  for (const row of rows) context.seen.set(row.id, row);
  return rows;
}

const handlers: { [Name in ToolName]: (args: z.output<(typeof schemas)[Name]>, context: ToolContext) => Promise<Record<string, unknown>> } = {
  async search_catalog({ query, max_price, min_price, condition }, context) {
    const result = await searchProducts(
      {
        shopId: context.shop.id,
        category: null,
        brand: null,
        condition: condition ?? null,
        minPriceEtb: min_price ?? null,
        maxPriceEtb: max_price ?? null,
        minRamGb: null,
        minStorageGb: null,
      },
      { original: query, english: query },
    );
    for (const row of result.products) context.seen.set(row.id, row);
    return {
      searchedFor: { max_price, min_price, condition },
      note: !result.products.length ? "Nothing in this shop fits." : result.weak ? "No good match. These are only the closest listings, say so." : undefined,
      products: result.products.map(forAgent),
    };
  },

  async get_product({ product_id }, context) {
    const [product] = await ownProducts([product_id], context);
    return product ? { product: forAgent(product) } : NOT_FOUND;
  },

  async search_shop_knowledge({ query, product_id }, context) {
    if (product_id && !(await ownProducts([product_id], context)).length) return NOT_FOUND;
    const rows = await findKnowledge(context.shop.id, product_id ?? null, query);
    for (const row of rows) if (row.kind === "stock") context.confirmedStock.add(row.productId);
    return rows.length
      ? { answers: rows.map((row) => ({ question: row.question, ownerAnswered: row.answer, about: row.productId ? "this product" : "the whole shop" })) }
      : { answers: [], note: "The owner has not answered this before. Call ask_owner." };
  },

  async compare_products({ product_ids }, context) {
    const rows = await ownProducts(product_ids, context);
    return rows.length === new Set(product_ids).size ? { products: rows.map(forAgent) } : NOT_FOUND;
  },

  async get_price_insight({ product_id }, context) {
    const [product] = await ownProducts([product_id], context);
    if (!product) return NOT_FOUND;
    const { confidence, count, stats, match, oldest, newest } = await comparableListings(product);
    if (!stats) return { result: "not enough data", comparableListings: count };
    return { confidence, comparableListings: count, listedPrices: stats, match, listedBetween: [oldest, newest], includesSampleData: product.isSample };
  },

  async ask_owner({ question, product_id, reason }, context) {
    if (product_id && !(await ownProducts([product_id], context)).length) return NOT_FOUND;
    const ownerLanguage = asLanguage(context.shop.ownerLanguage);
    if (guessLanguage(question) !== ownerLanguage && !context.languageReminded) {
      // Once only. A question in the wrong language is still better than no question.
      context.languageReminded = true;
      return { error: `Not sent. The owner reads ${LANGUAGE_NAMES[ownerLanguage]}. Call ask_owner again with question and reason in ${LANGUAGE_NAMES[ownerLanguage]}.` };
    }
    context.escalation = { question, reason, productId: product_id ?? null };
    return { sent: true, next: "Tell the customer honestly that you asked the owner and will answer here." };
  },

  async create_order_request({ product_id, qty, note }, context) {
    const [product] = await ownProducts([product_id], context);
    if (!product) return NOT_FOUND;
    if (product.available === false) return { error: "The shop marked this product as out of stock." };
    const details = { product: product.name, quantity: qty, unitPriceEtb: product.priceEtb, totalEtb: product.priceEtb * qty };
    // Confirmation has to come in a later message, so one message can never create an order.
    const confirmed = context.pendingOrder?.productId === product_id && context.pendingOrder.quantity === qty;
    if (!confirmed) {
      if (context.conversationId) {
        const pendingOrder: PendingOrder = { productId: product_id, quantity: qty };
        await prisma.conversation.update({ where: { id: context.conversationId }, data: { pendingOrder } });
      }
      return { created: false, askCustomerToConfirm: details };
    }
    if (!context.customer || !context.conversationId) return { created: false, error: "Orders cannot be placed in a test." };
    try {
      const order = await createOrderRequest({ product, shopper: context.customer, quantity: qty, message: note ?? null });
      context.orderId = order.id;
      await prisma.conversation.update({ where: { id: context.conversationId }, data: { pendingOrder: Prisma.DbNull } });
      return { created: true, details, status: "Waiting for the shop to accept" };
    } catch (error) {
      if (error instanceof OrderError) return { created: false, error: error.message };
      throw error;
    }
  },

  async update_conversation_summary({ summary }, context) {
    if (context.conversationId) await prisma.conversation.update({ where: { id: context.conversationId }, data: { summary } });
    return { saved: true };
  },
};

type KnowledgeRow = { id: string; question: string; answer: string; kind: string; productId: string | null };

/** Saved answers about this product or the whole shop. Answers about other products are never returned. */
export async function findKnowledge(shopId: string, about: string | null, query: string): Promise<KnowledgeRow[]> {
  const where: Prisma.KnowledgeWhereInput = {
    shopId,
    AND: [
      { OR: [{ productId: null }, ...(about ? [{ productId: about }] : [])] },
      { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    ],
  };
  const rows = await prisma.knowledge.findMany({ where, orderBy: { createdAt: "desc" }, take: 300 });
  // A handful of answers fits in the prompt, so nothing can be missed by ranking.
  if (rows.length <= 8) return rows;
  const ids = rows.map((row) => row.id);
  let order: { id: string }[] = [];
  if (search.models) {
    try {
      const [vector] = await search.models.embed([query], "query");
      order = await prisma.$queryRaw`SELECT id FROM "Knowledge" WHERE id = ANY(${ids}) AND embedding IS NOT NULL ORDER BY embedding <=> ${toVector(vector)}::vector LIMIT 6`;
    } catch (error) {
      console.error("Knowledge search failed, using keywords:", (error as Error).message);
    }
  }
  const keyword = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Knowledge" WHERE id = ANY(${ids}) ORDER BY word_similarity(${query}, question || ' ' || answer) DESC LIMIT 6`;
  const picked = [...new Set([...order, ...keyword].map((row) => row.id))].slice(0, 8);
  return picked.map((id) => rows.find((row) => row.id === id)!);
}
