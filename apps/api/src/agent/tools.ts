import type { FunctionDeclaration } from "@google/genai";
import { Prisma, type Shop } from "@prisma/client";
import { z } from "zod";
import { amounts } from "../ai/grounding.js";
import { bargain, offeredPrice, type Decision } from "../bargain.js";
import { describe, searchProducts, type CatalogueProduct } from "../ai/catalogue.js";
import { toVector } from "../ai/indexing.js";
import { search } from "../ai/voyage.js";
import { prisma, publicProduct } from "../db.js";
import { asLanguage, guessLanguage } from "../i18n.js";
import { LANGUAGE_NAMES } from "../ai/shopper.js";
import { comparableListings } from "../insights.js";
import { createOrderRequest, OrderError } from "../orders.js";

export type PendingOrder = { productId: string; quantity: number; unitPriceEtb?: number };

/** Set by the server for every run. The model never sees or chooses the shop or the customer. */
export type ToolContext = {
  shop: Shop;
  conversationId: string | null;
  customer: { id: string; name: string } | null;
  /** The product this conversation is about. Only its price can be bargained over here. */
  productId: string | null;
  /** What the customer wrote, now and before. An offer has to be in here. */
  customerText: string;
  /** The lower price the customer was told, now or earlier. */
  offeredEtb: number | null;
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
  check_offer: z.object({
    product_id: productId,
    offer_etb: z.number().int().min(1).max(1_000_000_000).nullish().describe("The unit price the customer proposed or accepts, in birr. Null when they only ask for a discount or a last price"),
    percent_off: z.number().min(1).max(99).nullish().describe("Only when the customer proposed a percentage instead of a price"),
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
  check_offer: "Bargains for the shop. Tells you whether to accept the customer's price or which price to propose. Use it every time the customer asks for a lower price or accepts one, when 'negotiable' is true.",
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

const NEXT: Record<Decision, string> = {
  accept: "Agreed. Tell the customer they get this price, and ask if you should send the order request. The shop still has to accept the request.",
  counter: "Propose this price as your better offer, with one honest reason from the listing, and ask if you should send a request for one at this price. Do not repeat the customer's number.",
  too_low: "Say kindly that it is too low for this product, and state this price. Do not repeat the customer's number.",
  name_a_price: "Say this is the price you can give now, and ask which price they have in mind.",
  final: "Say this is the best you can do. Do not go lower and do not repeat the customer's number.",
  owner: "You cannot go lower. Call ask_owner with the customer's offer.",
};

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

  async check_offer({ product_id, offer_etb, percent_off }, context) {
    const [product] = await ownProducts([product_id], context);
    if (!product) return NOT_FOUND;
    if (product_id !== context.productId) return { error: "Only the price of productInQuestion can be discussed here. Tell the customer to open the other product and ask there." };
    if (product.available === false) return { error: "The shop marked this product as out of stock." };
    const said = amounts(context.customerText);
    // "35" is how people write 35,000. The price the customer was already told may be accepted without repeating it.
    const stated = (value: number) => said.some((amount) => amount === value || (amount < 1000 && amount * 1000 === value));
    if (offer_etb && offer_etb !== context.offeredEtb && !stated(offer_etb)) return { error: "The customer did not write this number. Pass their own price, or null and ask them to write one in digits." };
    if (percent_off && !stated(percent_off)) return { error: "The customer did not write this percentage." };
    const offer = offer_etb ?? (percent_off ? Math.round(product.priceEtb * (1 - percent_off / 100)) : null);
    const result = await bargain(context.conversationId, product, offer);
    if (!result) return { decision: "owner", next: "The shop did not allow you to change this price. Call ask_owner with the customer's offer." };
    if (result.price < product.priceEtb) context.offeredEtb = result.price;
    if (context.conversationId && ["accept", "counter", "final"].includes(result.decision)) {
      // The reply asks "shall I send it at this price?", so a yes in the next message is the confirmation.
      const quantity = context.pendingOrder?.productId === product_id ? context.pendingOrder.quantity : 1;
      const pendingOrder: PendingOrder = { productId: product_id, quantity, unitPriceEtb: result.price };
      await prisma.conversation.update({ where: { id: context.conversationId }, data: { pendingOrder } });
    }
    return { decision: result.decision, priceEtb: result.price, listedPriceEtb: product.priceEtb, next: NEXT[result.decision] };
  },

  async create_order_request({ product_id, qty, note }, context) {
    const [product] = await ownProducts([product_id], context);
    if (!product) return NOT_FOUND;
    if (context.customer) {
      const existing = await prisma.orderRequest.findFirst({
        where: { productId: product_id, telegramUserId: context.customer.id, status: { in: ["pending", "under_review", "confirmed"] } },
        orderBy: { createdAt: "desc" },
        select: { status: true, sellerNote: true },
      });
      if (existing) return { created: false, alreadySubmitted: true, status: existing.status, sellerNextSteps: existing.sellerNote };
    }
    if (product.available === false) return { error: "The shop marked this product as out of stock." };
    // Read again from the database, so the model cannot choose the price.
    const agreedPriceEtb = context.conversationId ? await offeredPrice({ id: context.conversationId }, product) : null;
    const unitPriceEtb = agreedPriceEtb ?? product.priceEtb;
    const details = { product: product.name, quantity: qty, unitPriceEtb, totalEtb: unitPriceEtb * qty };
    // Confirmation has to come in a later message, so one message can never create an order.
    const confirmed = context.pendingOrder?.productId === product_id && context.pendingOrder.quantity === qty && context.pendingOrder.unitPriceEtb === unitPriceEtb;
    if (!confirmed) {
      if (context.conversationId) {
        const pendingOrder: PendingOrder = { productId: product_id, quantity: qty, unitPriceEtb };
        await prisma.conversation.update({ where: { id: context.conversationId }, data: { pendingOrder } });
      }
      return { created: false, askCustomerToConfirm: details };
    }
    if (!context.customer || !context.conversationId) return { created: false, error: "Orders cannot be placed in a test." };
    try {
      const order = await createOrderRequest({ product, shopper: context.customer, quantity: qty, message: note ?? null, agreedPriceEtb });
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
