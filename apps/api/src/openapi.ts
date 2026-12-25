import { LANGUAGES, UI_LANGUAGES } from "./i18n.js";

const err = (description: string) => ({
  description,
  content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
});

const jsonBody = (schema: Record<string, unknown>, required = true) => ({
  required,
  content: { "application/json": { schema } },
});

const okJson = (description: string, schema: Record<string, unknown>) => ({
  description,
  content: { "application/json": { schema } },
});

const idParam = (description = "Resource ID") => ({
  name: "id",
  in: "path",
  required: true,
  description,
  schema: { type: "string", minLength: 1, maxLength: 64 },
});

const shopperAuth = [{ telegramAuth: [] }, { demoShopper: [] }];
const sellerAuth = [{ sellerSession: [] }, { telegramAuth: [] }, { demoShopper: [] }];

/** OpenAPI 3.0.3 description of the Gebeya Mini App REST API, served at /api/docs and /api/docs.json. */
export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Gebeya Mini App API",
    version: "1.0.0",
    description: [
      "REST API powering the Gebeya Telegram Mini App, seller dashboard, AI shopping assistant, seller AI agent, and Telegram bot.",
      "",
      "**Auth summary:**",
      "- Shoppers sign every request with `Authorization: tma <Telegram initData>` (or `X-Demo-Shopper` when `DEMO_SHOPPER=true` outside production).",
      "- Sellers authenticate with the `gebeya_seller` httpOnly cookie (from `/api/seller/login` or `/api/seller/login-link`), or with Telegram `initData` when acting inside the Mini App.",
      "- Owner-only routes require the `owner` role (not `staff`).",
      "",
      `**Active UI languages:** ${UI_LANGUAGES.join(", ")} (API also accepts draft locales: ${LANGUAGES.join(", ")}).`,
    ].join("\n"),
  },
  servers: [{ url: "/", description: "Current host (local, Vite proxy, or deployed server)" }],
  tags: [
    { name: "System", description: "Health, public config, Telegram initData verification, and bot webhook" },
    { name: "Shopper Catalogue", description: "Public product discovery, shop directory, and comparable listed-price checks" },
    { name: "Shopper AI", description: "AI shopping assistant, plain-language explanations, and side-by-side comparisons (rate-limited)" },
    { name: "Shopper Account", description: "Saved language, order requests, and product enquiry threads" },
    { name: "Merchant", description: "Opening a shop from Telegram and importing draft listings from a public Telegram channel" },
    { name: "Seller Dashboard", description: "Seller sign-in, catalogue management, order decisions, enquiries, escalations, knowledge base, demand radar, and analytics" },
  ],
  components: {
    securitySchemes: {
      telegramAuth: {
        type: "apiKey",
        in: "header",
        name: "Authorization",
        description: "Telegram Mini App auth header in the form `tma <initData>`.",
      },
      demoShopper: {
        type: "apiKey",
        in: "header",
        name: "X-Demo-Shopper",
        description: "Browser demo ID matching `/^[a-z0-9-]{8,40}$/`. Honoured only when `DEMO_SHOPPER=true` and `NODE_ENV !== 'production'`.",
      },
      sellerSession: {
        type: "apiKey",
        in: "cookie",
        name: "gebeya_seller",
        description: "Opaque httpOnly session cookie set by `POST /api/seller/login` or `POST /api/seller/login-link`.",
      },
      webhookSecret: {
        type: "apiKey",
        in: "header",
        name: "X-Telegram-Bot-Api-Secret-Token",
        description: "Secret matching `TELEGRAM_WEBHOOK_SECRET` sent by Telegram on every webhook update.",
      },
    },
    schemas: {
      Error: {
        type: "object",
        properties: { error: { type: "string" } },
        required: ["error"],
      },
      Language: {
        type: "string",
        enum: [...LANGUAGES],
        description: `Active UI languages: ${UI_LANGUAGES.join(", ")}. Draft locales accepted for compatibility: om, so, ti.`,
      },
      OrderStatus: {
        type: "string",
        enum: ["pending", "under_review", "confirmed", "rejected", "cancelled"],
      },
      Condition: {
        type: "string",
        enum: ["new", "used", "refurbished"],
      },
      Specs: {
        type: "object",
        maxProperties: 20,
        additionalProperties: { oneOf: [{ type: "number", minimum: 0 }, { type: "string", maxLength: 120 }] },
        example: { cpu: "Core i5", ramGb: 16, storageGb: 512 },
      },
      ProductInput: {
        type: "object",
        required: ["name", "category", "brand", "model", "priceEtb", "condition", "available", "description", "specs"],
        properties: {
          name: { type: "string", minLength: 2, maxLength: 120 },
          category: { type: "string", minLength: 2, maxLength: 60 },
          brand: { type: "string", maxLength: 60, nullable: true },
          model: { type: "string", maxLength: 80, nullable: true },
          priceEtb: { type: "integer", minimum: 1, maximum: 1000000000 },
          minPriceEtb: { type: "integer", minimum: 1, maximum: 1000000000, nullable: true, description: "Private. The lowest price the AI agent may agree to. Never returned to shoppers" },
          condition: { $ref: "#/components/schemas/Condition" },
          available: { type: "boolean", nullable: true, description: "null means stock is not confirmed by the seller" },
          description: { type: "string", maxLength: 2000, nullable: true },
          specs: { $ref: "#/components/schemas/Specs" },
        },
      },
      PublicProduct: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          category: { type: "string" },
          brand: { type: "string", nullable: true },
          model: { type: "string", nullable: true },
          priceEtb: { type: "integer" },
          condition: { $ref: "#/components/schemas/Condition" },
          specs: { $ref: "#/components/schemas/Specs" },
          description: { type: "string", nullable: true },
          imageUrl: { type: "string", nullable: true },
          available: { type: "boolean", nullable: true },
          isSample: { type: "boolean" },
          confirmedAt: { type: "string", format: "date-time", nullable: true },
          origin: { type: "string", enum: ["manual", "photo", "channel"] },
          sourceUrl: { type: "string", nullable: true },
          shop: {
            type: "object",
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              location: { type: "string", nullable: true },
              pro: { type: "boolean", description: "Labelled as Pro and shown in the Featured row" },
              channel: { type: "string", nullable: true, description: "The shop's connected public Telegram channel, such as @myshop" },
            },
          },
          market: {
            type: "object",
            nullable: true,
            description: "The same item in the same condition, when at least two shops list it",
            properties: { shops: { type: "integer" }, lowestEtb: { type: "integer" } },
          },
          yourPriceEtb: { type: "integer", nullable: true, description: "Only on a single product: the price the shop's agent offered this shopper" },
        },
      },
      SellerProduct: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          category: { type: "string" },
          brand: { type: "string", nullable: true },
          model: { type: "string", nullable: true },
          priceEtb: { type: "integer" },
          condition: { $ref: "#/components/schemas/Condition" },
          specs: { $ref: "#/components/schemas/Specs" },
          description: { type: "string", nullable: true },
          imageUrl: { type: "string", nullable: true },
          available: { type: "boolean", nullable: true },
          isSample: { type: "boolean" },
          embeddingStatus: { type: "string", enum: ["pending", "ready", "failed"] },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          confirmedAt: { type: "string", format: "date-time", nullable: true },
          origin: { type: "string", enum: ["manual", "photo", "channel"] },
          sourceUrl: { type: "string", nullable: true },
        },
      },
      ShopInput: {
        type: "object",
        required: ["name", "location", "description", "phone", "openingHours", "deliveryPolicy", "paymentPolicy", "returnPolicy", "agentEnabled", "ownerLanguage"],
        properties: {
          name: { type: "string", minLength: 2, maxLength: 80 },
          location: { type: "string", maxLength: 160, nullable: true },
          description: { type: "string", maxLength: 600, nullable: true },
          phone: { type: "string", maxLength: 40, nullable: true },
          openingHours: { type: "string", maxLength: 160, nullable: true },
          deliveryPolicy: { type: "string", maxLength: 600, nullable: true },
          paymentPolicy: { type: "string", maxLength: 600, nullable: true },
          returnPolicy: { type: "string", maxLength: 600, nullable: true },
          agentEnabled: { type: "boolean" },
          ownerLanguage: { $ref: "#/components/schemas/Language" },
        },
      },
      Shop: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          location: { type: "string", nullable: true },
          description: { type: "string", nullable: true },
          phone: { type: "string", nullable: true },
          openingHours: { type: "string", nullable: true },
          deliveryPolicy: { type: "string", nullable: true },
          paymentPolicy: { type: "string", nullable: true },
          returnPolicy: { type: "string", nullable: true },
          agentEnabled: { type: "boolean" },
          ownerLanguage: { $ref: "#/components/schemas/Language" },
          isSample: { type: "boolean" },
        },
      },
      AccountInput: {
        type: "object",
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email", maxLength: 200 },
          password: { type: "string", minLength: 8, maxLength: 200 },
        },
      },
      Message: {
        type: "object",
        properties: {
          id: { type: "string" },
          role: { type: "string", enum: ["shopper", "agent", "seller"] },
          text: { type: "string" },
          escalated: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      AgentStep: {
        oneOf: [
          {
            type: "object",
            properties: {
              type: { type: "string", enum: ["tool"] },
              tool: { type: "string" },
              args: {},
              result: {},
              ms: { type: "number" },
            },
          },
          {
            type: "object",
            properties: {
              type: { type: "string", enum: ["blocked"] },
              reason: { type: "string" },
              text: { type: "string" },
            },
          },
          {
            type: "object",
            properties: {
              type: { type: "string", enum: ["decision"] },
              text: { type: "string" },
            },
          },
        ],
      },
    },
  },
  paths: {
    // System
    "/api/health": {
      get: {
        tags: ["System"],
        summary: "Health check",
        description: "Runs `SELECT 1` against PostgreSQL.",
        responses: {
          200: okJson("Database reachable", { type: "object", properties: { ok: { type: "boolean", example: true } } }),
          503: okJson("Database unavailable", { type: "object", properties: { ok: { type: "boolean", example: false } } }),
        },
      },
    },
    "/api/config": {
      get: {
        tags: ["System"],
        summary: "Public runtime configuration",
        responses: {
          200: okJson("Configuration flags", {
            type: "object",
            properties: {
              aiConfigured: { type: "boolean" },
              demoShopper: { type: "boolean" },
            },
          }),
        },
      },
    },
    "/api/auth/telegram": {
      post: {
        tags: ["System"],
        summary: "Verify Telegram Mini App initData",
        requestBody: jsonBody({ type: "object", required: ["initData"], properties: { initData: { type: "string" } } }),
        responses: {
          200: okJson("Valid Telegram signature", {
            type: "object",
            properties: { id: { type: "integer" }, first_name: { type: "string" } },
          }),
          401: err("Invalid Telegram init data"),
        },
      },
    },
    "/api/telegram/webhook": {
      post: {
        tags: ["System"],
        summary: "Telegram Bot API webhook",
        description: "Answers `200 { ok: true }` immediately before processing the update asynchronously.",
        security: [{ webhookSecret: [] }],
        requestBody: jsonBody({ type: "object", description: "Telegram Update payload" }),
        responses: {
          200: okJson("Accepted", { type: "object", properties: { ok: { type: "boolean" } } }),
          401: err("Missing bot token or invalid webhook secret"),
        },
      },
    },

    // Shopper Catalogue
    "/api/products": {
      get: {
        tags: ["Shopper Catalogue"],
        summary: "List and filter active products",
        parameters: [
          { name: "q", in: "query", schema: { type: "string", maxLength: 200 }, description: "Keyword search across name, category, brand, model, and shop name" },
          { name: "category", in: "query", schema: { type: "string", maxLength: 80 } },
          { name: "shopId", in: "query", schema: { type: "string", maxLength: 64 } },
          { name: "inStock", in: "query", schema: { type: "string", enum: ["true", "false"] } },
          { name: "maxPrice", in: "query", schema: { type: "integer", minimum: 0 }, description: "Maximum price in ETB" },
        ],
        responses: {
          200: okJson("Up to 200 matching listings sorted by price ascending", { type: "array", items: { $ref: "#/components/schemas/PublicProduct" } }),
          400: err("Invalid query parameters"),
        },
      },
    },
    "/api/products/{id}": {
      get: {
        tags: ["Shopper Catalogue"],
        summary: "Get one active product",
        parameters: [idParam("Product ID")],
        responses: {
          200: okJson("Product detail", { $ref: "#/components/schemas/PublicProduct" }),
          404: err("Product not found"),
        },
      },
    },
    "/api/products/{id}/insights": {
      get: {
        tags: ["Shopper Catalogue"],
        summary: "Comparable listed-price check",
        description: "Compares listed prices across active, comparable listings confirmed within 45 days. Needs at least 3 listings from 2+ shops to compute stats.",
        parameters: [idParam("Product ID")],
        responses: {
          200: okJson("Price statistics and comparable listings", {
            type: "object",
            properties: {
              minimumListings: { type: "integer" },
              count: { type: "integer" },
              shopCount: { type: "integer" },
              stats: {
                nullable: true,
                type: "object",
                properties: { lowest: { type: "number" }, highest: { type: "number" }, median: { type: "number" } },
              },
              match: { type: "string", enum: ["same_condition", "any_condition"] },
              confidence: { type: "string", enum: ["none", "limited", "good"] },
              oldest: { type: "string", format: "date-time", nullable: true },
              newest: { type: "string", format: "date-time", nullable: true },
              includesSample: { type: "boolean" },
              listings: { type: "array", items: { type: "object" } },
            },
          }),
          404: err("Product not found"),
        },
      },
    },
    "/api/price-ranges": {
      get: {
        tags: ["Shopper Catalogue"],
        summary: "Listed price ranges across comparable products",
        responses: {
          200: okJson("Price range summaries", {
            type: "array",
            items: {
              type: "object",
              properties: {
                productId: { type: "string" },
                name: { type: "string" },
                count: { type: "integer" },
                shopCount: { type: "integer" },
                isSample: { type: "boolean" },
                lowest: { type: "number" },
                highest: { type: "number" },
                median: { type: "number" },
              },
            },
          }),
        },
      },
    },
    "/api/shops": {
      get: {
        tags: ["Shopper Catalogue"],
        summary: "List shops with active products",
        responses: {
          200: okJson("Public shop directory", {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                location: { type: "string", nullable: true },
                description: { type: "string", nullable: true },
                isSample: { type: "boolean" },
                pro: { type: "boolean" },
                channel: { type: "string", nullable: true, description: "The shop's connected public Telegram channel, such as @myshop" },
                productCount: { type: "integer" },
              },
            },
          }),
        },
      },
    },

    // Shopper AI
    "/api/assistant": {
      post: {
        tags: ["Shopper AI"],
        summary: "Ask the AI shopping assistant",
        description: "Runs hybrid search (Voyage embeddings + keyword fallback + rerank) and grounded LLM recommendations. Falls back to plain catalogue matching if AI providers fail.",
        requestBody: jsonBody({
          type: "object",
          required: ["message"],
          properties: {
            message: { type: "string", minLength: 1, maxLength: 1000, example: "Laptop for programming under 50,000 ETB" },
            history: {
              type: "array",
              maxItems: 12,
              items: {
                type: "object",
                required: ["role", "text"],
                properties: {
                  role: { type: "string", enum: ["shopper", "assistant"] },
                  text: { type: "string", maxLength: 2000 },
                },
              },
            },
            shownProductIds: { type: "array", maxItems: 8, items: { type: "string", maxLength: 64 } },
            language: { $ref: "#/components/schemas/Language" },
          },
        }),
        responses: {
          200: okJson("Assistant reply and product cards", {
            type: "object",
            properties: {
              mode: { type: "string", enum: ["ai", "fallback"] },
              reply: { type: "string" },
              recommendations: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    product: { $ref: "#/components/schemas/PublicProduct" },
                    reason: { type: "string", nullable: true },
                    tradeOff: { type: "string", nullable: true },
                    overBudget: { type: "boolean" },
                  },
                },
              },
              followUps: { type: "array", items: { type: "string" } },
              relaxed: { type: "array", items: { type: "string" } },
              closest: { type: "boolean" },
              maxPriceEtb: { type: "number", nullable: true },
            },
          }),
          400: err("Invalid request body"),
          429: err("Rate limit exceeded"),
        },
      },
    },
    "/api/products/{id}/explain": {
      post: {
        tags: ["Shopper AI"],
        summary: "Explain a listing in plain language",
        parameters: [idParam("Product ID")],
        requestBody: jsonBody({ type: "object", properties: { language: { $ref: "#/components/schemas/Language" } } }, false),
        responses: {
          200: okJson("Summary and spec explanations", {
            type: "object",
            properties: {
              summary: { type: "string" },
              specs: {
                type: "array",
                items: {
                  type: "object",
                  properties: { label: { type: "string" }, meaning: { type: "string" } },
                },
              },
            },
          }),
          404: err("Product not found"),
          429: err("Rate limit exceeded"),
          503: err("AI service unavailable"),
        },
      },
    },
    "/api/compare": {
      post: {
        tags: ["Shopper AI"],
        summary: "Compare 2–3 products side by side",
        requestBody: jsonBody({
          type: "object",
          required: ["productIds"],
          properties: {
            productIds: { type: "array", minItems: 2, maxItems: 3, items: { type: "string", maxLength: 64 } },
            need: { type: "string", maxLength: 500, nullable: true },
            language: { $ref: "#/components/schemas/Language" },
          },
        }),
        responses: {
          200: okJson("Comparison summary and best-for notes", {
            type: "object",
            properties: {
              summary: { type: "string" },
              bestFor: {
                type: "array",
                items: {
                  type: "object",
                  properties: { productId: { type: "string" }, text: { type: "string" } },
                },
              },
            },
          }),
          404: err("Choose two or three listed products"),
          429: err("Rate limit exceeded"),
          503: err("AI service unavailable"),
        },
      },
    },

    // Shopper Account
    "/api/me": {
      get: {
        tags: ["Shopper Account"],
        summary: "Get saved shopper language",
        security: shopperAuth,
        responses: {
          200: okJson("Saved preference", { type: "object", properties: { language: { type: "string", nullable: true } } }),
          401: err("Authentication required"),
        },
      },
      put: {
        tags: ["Shopper Account"],
        summary: "Save shopper language",
        security: shopperAuth,
        requestBody: jsonBody({ type: "object", required: ["language"], properties: { language: { $ref: "#/components/schemas/Language" } } }),
        responses: {
          200: okJson("Updated preference", { type: "object", properties: { language: { $ref: "#/components/schemas/Language" } } }),
          401: err("Authentication required"),
          429: err("Rate limit exceeded"),
        },
      },
    },
    "/api/orders": {
      get: {
        tags: ["Shopper Account"],
        summary: "List shopper order requests",
        security: shopperAuth,
        responses: {
          200: okJson("Up to 100 recent order requests", { type: "array", items: { type: "object" } }),
          401: err("Authentication required"),
        },
      },
      post: {
        tags: ["Shopper Account"],
        summary: "Send an order request",
        description: "Creates a non-binding request to the shop (no payment is taken). Duplicate open requests for the same product return `409`.",
        security: shopperAuth,
        requestBody: jsonBody({
          type: "object",
          required: ["productId"],
          properties: {
            productId: { type: "string", maxLength: 64 },
            quantity: { type: "integer", minimum: 1, maximum: 100, default: 1 },
            message: { type: "string", maxLength: 500, nullable: true },
          },
        }),
        responses: {
          201: okJson("Created order request", { type: "object" }),
          401: err("Authentication required"),
          404: err("Product not found"),
          409: err("Duplicate open order request"),
          429: err("Rate limit exceeded"),
        },
      },
    },
    "/api/orders/{id}/cancel": {
      post: {
        tags: ["Shopper Account"],
        summary: "Cancel an open order request",
        security: shopperAuth,
        parameters: [idParam("Order request ID")],
        responses: {
          200: okJson("Cancelled order request", { type: "object" }),
          401: err("Authentication required"),
          404: err("Request not found"),
          409: err("Seller has already decided on this request"),
        },
      },
    },
    "/api/conversations": {
      get: {
        tags: ["Shopper Account"],
        summary: "List shopper enquiry threads",
        security: shopperAuth,
        responses: {
          200: okJson("Threads with latest message", { type: "array", items: { type: "object" } }),
          401: err("Authentication required"),
        },
      },
      post: {
        tags: ["Shopper Account"],
        summary: "Start or continue an enquiry about a product",
        description: "One thread per shopper and product. Invokes the shop's AI agent (or escalates to the owner when needed).",
        security: shopperAuth,
        requestBody: jsonBody({
          type: "object",
          required: ["productId", "text"],
          properties: {
            productId: { type: "string", maxLength: 64 },
            text: { type: "string", minLength: 1, maxLength: 1000, example: "Does it come with a charger?" },
          },
        }),
        responses: {
          201: okJson("Updated thread with agent response or escalation notice", { type: "object" }),
          401: err("Authentication required"),
          404: err("Product not found"),
          429: err("Rate limit exceeded"),
        },
      },
    },
    "/api/conversations/{id}": {
      get: {
        tags: ["Shopper Account"],
        summary: "Get one enquiry thread",
        security: shopperAuth,
        parameters: [idParam("Conversation ID")],
        responses: {
          200: okJson("Thread with full message history", { type: "object" }),
          401: err("Authentication required"),
          404: err("Conversation not found"),
        },
      },
    },
    "/api/conversations/{id}/messages": {
      post: {
        tags: ["Shopper Account"],
        summary: "Send a message in an enquiry thread",
        security: shopperAuth,
        parameters: [idParam("Conversation ID")],
        requestBody: jsonBody({ type: "object", required: ["text"], properties: { text: { type: "string", minLength: 1, maxLength: 1000 } } }),
        responses: {
          201: okJson("Updated thread", { type: "object" }),
          401: err("Authentication required"),
          404: err("Conversation not found"),
          429: err("Rate limit exceeded"),
        },
      },
    },

    // Merchant (Telegram onboarding & channel import)
    "/api/merchant/me": {
      get: {
        tags: ["Merchant"],
        summary: "Get current Telegram user's shop status",
        security: shopperAuth,
        responses: {
          200: okJson("Shop membership (or `shop: null`), channel, pending imports, and bot username", { type: "object" }),
          401: err("Authentication required"),
        },
      },
    },
    "/api/merchant/shops": {
      post: {
        tags: ["Merchant"],
        summary: "Open a new shop from Telegram",
        security: shopperAuth,
        requestBody: jsonBody({
          type: "object",
          required: ["name", "location", "phone", "openingHours", "deliveryPolicy", "paymentPolicy", "returnPolicy", "ownerLanguage"],
          properties: {
            name: { type: "string", minLength: 2, maxLength: 80 },
            location: { type: "string", maxLength: 160, nullable: true },
            phone: { type: "string", maxLength: 40, nullable: true },
            openingHours: { type: "string", maxLength: 160, nullable: true },
            deliveryPolicy: { type: "string", maxLength: 600, nullable: true },
            paymentPolicy: { type: "string", maxLength: 600, nullable: true },
            returnPolicy: { type: "string", maxLength: 600, nullable: true },
            ownerLanguage: { $ref: "#/components/schemas/Language" },
            account: { allOf: [{ $ref: "#/components/schemas/AccountInput" }], nullable: true },
          },
        }),
        responses: {
          201: okJson("Created shop", { $ref: "#/components/schemas/Shop" }),
          401: err("Authentication required"),
          409: err("This Telegram account already has a shop"),
          422: err("This email already has an account"),
          429: err("Rate limit exceeded"),
        },
      },
    },
    "/api/merchant/account": {
      put: {
        tags: ["Merchant"],
        summary: "Set dashboard email and password (owner only)",
        security: sellerAuth,
        requestBody: jsonBody({ $ref: "#/components/schemas/AccountInput" }),
        responses: {
          200: okJson("Saved email", { type: "object", properties: { email: { type: "string", format: "email" } } }),
          401: err("Authentication required"),
          403: err("Owner role required"),
          422: err("This email already has an account"),
        },
      },
    },
    "/api/merchant/dashboard-link": {
      post: {
        tags: ["Merchant"],
        summary: "Create one-time dashboard login URL (owner only)",
        security: sellerAuth,
        responses: {
          201: okJson("Single-use URL valid for 15 minutes", { type: "object", properties: { url: { type: "string", format: "uri" } } }),
          401: err("Authentication required"),
          403: err("Owner role required"),
          503: err("Dashboard address is not set up"),
        },
      },
    },
    "/api/merchant/channel": {
      post: {
        tags: ["Merchant"],
        summary: "Connect the shop's public Telegram channel (owner only)",
        security: sellerAuth,
        requestBody: jsonBody({
          type: "object",
          required: ["username"],
          properties: { username: { type: "string", example: "@myshopchannel", description: "Channel username, @handle, or t.me link" } },
        }),
        responses: {
          201: okJson("Connected channel metadata", { type: "object" }),
          401: err("Authentication required"),
          403: err("Owner role required"),
          422: err("Channel already connected to another shop or verification failed"),
        },
      },
      delete: {
        tags: ["Merchant"],
        summary: "Disconnect the channel and remove its unpublished drafts (owner only)",
        security: sellerAuth,
        responses: {
          204: { description: "Disconnected" },
          401: err("Authentication required"),
          403: err("Owner role required"),
        },
      },
    },
    "/api/merchant/imports": {
      get: {
        tags: ["Merchant"],
        summary: "List draft listings imported from channel posts",
        security: sellerAuth,
        responses: {
          200: okJson("Up to 50 open draft posts", { type: "array", items: { type: "object" } }),
          401: err("Authentication required"),
        },
      },
    },
    "/api/merchant/imports/{id}/publish": {
      post: {
        tags: ["Merchant"],
        summary: "Publish or update a listing from a channel draft",
        security: sellerAuth,
        parameters: [idParam("Import candidate ID")],
        requestBody: jsonBody({
          allOf: [
            { $ref: "#/components/schemas/ProductInput" },
            { type: "object", required: ["usePhoto"], properties: { usePhoto: { type: "boolean" } } },
          ],
        }),
        responses: {
          201: okJson("Published product", { $ref: "#/components/schemas/SellerProduct" }),
          403: err("Channel is no longer connected"),
          404: err("Post not found"),
          409: err("Post was already handled"),
        },
      },
    },
    "/api/merchant/imports/{id}/dismiss": {
      post: {
        tags: ["Merchant"],
        summary: "Dismiss an imported channel draft",
        security: sellerAuth,
        parameters: [idParam("Import candidate ID")],
        responses: {
          204: { description: "Dismissed" },
          404: err("Post not found"),
        },
      },
    },

    // Seller Dashboard
    "/api/seller/login": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Sign in with email and password",
        description: "Sets the `gebeya_seller` httpOnly session cookie (valid for 7 days).",
        requestBody: jsonBody({
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string", minLength: 1 },
          },
        }),
        responses: {
          200: okJson("Signed in", { type: "object", properties: { ok: { type: "boolean" } } }),
          401: err("Email or password is incorrect"),
          429: err("Rate limit exceeded"),
        },
      },
    },
    "/api/seller/login-link": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Sign in with a one-time bot link token",
        requestBody: jsonBody({ type: "object", required: ["token"], properties: { token: { type: "string", minLength: 10, maxLength: 100 } } }),
        responses: {
          200: okJson("Signed in", { type: "object", properties: { ok: { type: "boolean" } } }),
          401: err("Link already used or expired"),
          429: err("Rate limit exceeded"),
        },
      },
    },
    "/api/seller/logout": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Sign out and clear session cookie",
        responses: {
          200: okJson("Signed out", { type: "object", properties: { ok: { type: "boolean" } } }),
        },
      },
    },
    "/api/seller/me": {
      get: {
        tags: ["Seller Dashboard"],
        summary: "Get current seller session and shop",
        security: sellerAuth,
        responses: {
          200: okJson("Seller profile and capability flags", {
            type: "object",
            properties: {
              email: { type: "string", nullable: true },
              shop: { $ref: "#/components/schemas/Shop" },
              telegramConnected: { type: "boolean" },
              aiConfigured: { type: "boolean" },
              uploadsConfigured: { type: "boolean" },
            },
          }),
          401: err("Please sign in"),
        },
      },
    },
    "/api/seller/shop": {
      put: {
        tags: ["Seller Dashboard"],
        summary: "Update shop details, policies, agent toggle, and owner language (owner only)",
        security: sellerAuth,
        requestBody: jsonBody({ $ref: "#/components/schemas/ShopInput" }),
        responses: {
          200: okJson("Updated shop", { $ref: "#/components/schemas/Shop" }),
          401: err("Please sign in"),
          403: err("Owner role required"),
        },
      },
    },
    "/api/seller/pro": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Start the shop's one free 14-day Gebeya Pro trial (owner only, no payment)",
        security: sellerAuth,
        responses: {
          201: okJson("Updated shop", { $ref: "#/components/schemas/Shop" }),
          403: err("Owner role required"),
          409: err("This shop already used its trial"),
          422: err("Add a product first"),
        },
      },
    },
    "/api/seller/telegram-link": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Create a deep link to connect the owner's Telegram (owner only)",
        security: sellerAuth,
        responses: {
          200: okJson("Telegram bot start link", { type: "object", properties: { url: { type: "string", format: "uri" } } }),
          403: err("Owner role required"),
          503: err("Bot token missing or Telegram unreachable"),
        },
      },
    },
    "/api/seller/products": {
      get: {
        tags: ["Seller Dashboard"],
        summary: "List the shop's active products",
        security: sellerAuth,
        responses: {
          200: okJson("Products with request/enquiry counts and embedding status", {
            type: "array",
            items: {
              allOf: [
                { $ref: "#/components/schemas/SellerProduct" },
                { type: "object", properties: { requests: { type: "integer" }, enquiries: { type: "integer" } } },
              ],
            },
          }),
        },
      },
      post: {
        tags: ["Seller Dashboard"],
        summary: "Create and index a product",
        security: sellerAuth,
        requestBody: jsonBody({ $ref: "#/components/schemas/ProductInput" }),
        responses: {
          201: okJson("Created product", { $ref: "#/components/schemas/SellerProduct" }),
          400: err("Validation error"),
        },
      },
    },
    "/api/seller/products/{id}": {
      patch: {
        tags: ["Seller Dashboard"],
        summary: "Update and re-index a product",
        security: sellerAuth,
        parameters: [idParam("Product ID")],
        requestBody: jsonBody({
          type: "object",
          description: "Partial subset of ProductInput fields. Updating `priceEtb` or `available` refreshes `confirmedAt`.",
        }),
        responses: {
          200: okJson("Updated product", { $ref: "#/components/schemas/SellerProduct" }),
          404: err("Product not found"),
        },
      },
      delete: {
        tags: ["Seller Dashboard"],
        summary: "Archive a product",
        security: sellerAuth,
        parameters: [idParam("Product ID")],
        responses: {
          204: { description: "Archived" },
          404: err("Product not found"),
        },
      },
    },
    "/api/seller/imports": {
      get: {
        tags: ["Seller Products"],
        summary: "List drafts made from channel posts",
        security: sellerAuth,
        responses: { 200: okJson("The connected channel and the open drafts", { type: "object" }), 401: err("Authentication required") },
      },
      post: {
        tags: ["Seller Products"],
        summary: "Import one page of a public Telegram channel as drafts",
        description: "Reads t.me/s/<channel>. Posts are keyed by channel and post number, so importing again adds only new or edited ones. Pass `next` from the answer as `before` for older posts.",
        security: sellerAuth,
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["username"], properties: { username: { type: "string", example: "@myshop" }, before: { type: "integer" } } } } } },
        responses: {
          200: okJson("Counts of posts seen, added, already known, not products and not read", { type: "object" }),
          401: err("Authentication required"),
          404: err("No public channel with this name"),
          422: err("The channel belongs to another shop"),
          503: err("Telegram cannot be reached"),
        },
      },
    },
    "/api/seller/channel": {
      delete: {
        tags: ["Seller Products"],
        summary: "Disconnect the channel and remove its unpublished drafts (owner only)",
        security: sellerAuth,
        responses: { 204: { description: "Disconnected" }, 401: err("Authentication required"), 403: err("Owner role required") },
      },
    },
    "/api/seller/products/{id}/confirm": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Mark price and stock as still accurate",
        security: sellerAuth,
        parameters: [idParam("Product ID")],
        responses: {
          200: okJson("Updated product with refreshed `confirmedAt`", { $ref: "#/components/schemas/SellerProduct" }),
          404: err("Product not found"),
        },
      },
    },
    "/api/seller/products/{id}/reindex": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Retry embedding generation for a product",
        security: sellerAuth,
        parameters: [idParam("Product ID")],
        responses: {
          200: okJson("Updated product", { $ref: "#/components/schemas/SellerProduct" }),
          404: err("Product not found"),
          503: err("Smart search unavailable for this product"),
        },
      },
    },
    "/api/seller/products/{id}/image": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Upload a product photo to Cloudinary",
        security: sellerAuth,
        parameters: [idParam("Product ID")],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["image"],
                properties: {
                  image: { type: "string", format: "binary", description: "JPEG, PNG, or WebP, max 5 MB" },
                },
              },
            },
          },
        },
        responses: {
          200: okJson("Updated product with new `imageUrl`", { $ref: "#/components/schemas/SellerProduct" }),
          400: err("Unsupported image type or file too large"),
          404: err("Product not found"),
          503: err("Cloudinary environment variables missing"),
        },
      },
    },
    "/api/seller/orders": {
      get: {
        tags: ["Seller Dashboard"],
        summary: "List incoming order requests",
        security: sellerAuth,
        responses: {
          200: okJson("Up to 200 recent order requests", { type: "array", items: { type: "object" } }),
        },
      },
    },
    "/api/seller/orders/{id}": {
      patch: {
        tags: ["Seller Dashboard"],
        summary: "Update order request status (confirmation requires pickup/delivery and payment next steps in sellerNote)",
        security: sellerAuth,
        parameters: [idParam("Order request ID")],
        requestBody: jsonBody({
          type: "object",
          required: ["status"],
          properties: {
            status: { type: "string", enum: ["under_review", "confirmed", "rejected", "cancelled"] },
            sellerNote: { type: "string", maxLength: 500, nullable: true },
          },
        }),
        responses: {
          200: okJson("Updated order request", { type: "object" }),
          404: err("Order not found"),
          422: err("Confirmation needs clear handoff steps"),
        },
      },
    },
    "/api/seller/orders/{id}/handoff": {
      patch: {
        tags: ["Seller Dashboard"],
        summary: "Add or revise the handoff on an accepted request",
        security: sellerAuth,
        parameters: [idParam("Order request ID")],
        requestBody: jsonBody({
          type: "object",
          required: ["sellerNote"],
          properties: { sellerNote: { type: "string", minLength: 20, maxLength: 500 } },
        }),
        responses: {
          200: okJson("Updated accepted request", { type: "object" }),
          404: err("Accepted request not found"),
        },
      },
    },
    "/api/seller/conversations": {
      get: {
        tags: ["Seller Dashboard"],
        summary: "List customer enquiries with agent traces and escalations",
        security: sellerAuth,
        responses: {
          200: okJson("Up to 100 recent threads", { type: "array", items: { type: "object" } }),
        },
      },
    },
    "/api/seller/conversations/{id}/messages": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Reply directly as the seller (takes over from the AI agent)",
        security: sellerAuth,
        parameters: [idParam("Conversation ID")],
        requestBody: jsonBody({ type: "object", required: ["text"], properties: { text: { type: "string", minLength: 1, maxLength: 1000 } } }),
        responses: {
          201: okJson("Updated thread", { type: "object" }),
          404: err("Conversation not found"),
        },
      },
    },
    "/api/seller/conversations/{id}": {
      patch: {
        tags: ["Seller Dashboard"],
        summary: "Switch conversation ownership between seller and AI agent",
        security: sellerAuth,
        parameters: [idParam("Conversation ID")],
        requestBody: jsonBody({ type: "object", required: ["status"], properties: { status: { type: "string", enum: ["seller", "ai"] } } }),
        responses: {
          200: okJson("Updated thread", { type: "object" }),
          404: err("Conversation not found"),
        },
      },
    },
    "/api/seller/escalations/{id}/answer": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Answer an escalated question and resume the AI agent",
        security: sellerAuth,
        parameters: [idParam("Escalation ID")],
        requestBody: jsonBody({ type: "object", required: ["text"], properties: { text: { type: "string", minLength: 1, maxLength: 1000 } } }),
        responses: {
          200: okJson("Updated thread after relaying the answer in the shopper's language", { type: "object" }),
          404: err("Escalation not found"),
        },
      },
    },
    "/api/seller/escalations/{id}/save": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Save or skip an owner answer for future questions",
        description: "Prices, discounts, and personal answers are automatically refused (`price` / `personal`).",
        security: sellerAuth,
        parameters: [idParam("Escalation ID")],
        requestBody: jsonBody({ type: "object", required: ["save"], properties: { save: { type: "boolean" } } }),
        responses: {
          200: okJson("Save outcome", {
            type: "object",
            properties: { result: { type: "string", enum: ["saved", "skipped", "price", "personal"] } },
          }),
          404: err("Escalation not found"),
        },
      },
    },
    "/api/seller/knowledge": {
      get: {
        tags: ["Seller Dashboard"],
        summary: "List active saved shop Q&A knowledge",
        security: sellerAuth,
        responses: {
          200: okJson("Saved knowledge entries (unexpired)", { type: "array", items: { type: "object" } }),
        },
      },
    },
    "/api/seller/knowledge/{id}": {
      delete: {
        tags: ["Seller Dashboard"],
        summary: "Delete a saved knowledge answer",
        security: sellerAuth,
        parameters: [idParam("Knowledge entry ID")],
        responses: {
          204: { description: "Deleted" },
          404: err("Answer not found"),
        },
      },
    },
    "/api/seller/demand": {
      get: {
        tags: ["Seller Dashboard"],
        summary: "Demand radar (unmatched searches from the last 7 days)",
        description: "Aggregated anonymously across Gebeya Mini App; identifies no shopper.",
        security: sellerAuth,
        responses: {
          200: okJson("Top 8 unmatched search terms", {
            type: "array",
            items: {
              type: "object",
              properties: { wanted: { type: "string", nullable: true }, searches: { type: "integer" } },
            },
          }),
        },
      },
    },
    "/api/seller/agent/test": {
      post: {
        tags: ["Seller Dashboard"],
        summary: "Test the seller AI agent without storing anything",
        security: sellerAuth,
        requestBody: jsonBody({
          type: "object",
          required: ["question"],
          properties: {
            question: { type: "string", minLength: 1, maxLength: 1000, example: "Do you deliver to Adama?" },
            productId: { type: "string", maxLength: 64, nullable: true },
          },
        }),
        responses: {
          200: okJson("Agent reply, escalation status, and tool trace", {
            type: "object",
            properties: {
              text: { type: "string" },
              escalated: { type: "boolean" },
              reason: { type: "string", nullable: true },
              steps: { type: "array", items: { $ref: "#/components/schemas/AgentStep" } },
            },
          }),
          429: err("Rate limit exceeded"),
          503: err("AI agent unavailable or no AI key configured"),
        },
      },
    },
    "/api/seller/stats": {
      get: {
        tags: ["Seller Dashboard"],
        summary: "Overview and analytics statistics",
        description: "14-day daily series uses Africa/Addis_Ababa (UTC+3).",
        security: sellerAuth,
        responses: {
          200: okJson("Counts, daily series, and top products", {
            type: "object",
            properties: {
              products: { type: "integer" },
              stock: {
                type: "object",
                properties: { available: { type: "integer" }, unavailable: { type: "integer" }, unconfirmed: { type: "integer" } },
              },
              orders: { type: "object", additionalProperties: { type: "integer" } },
              openOrders: { type: "integer" },
              enquiries: { type: "integer" },
              needsSeller: { type: "integer" },
              agent: {
                type: "object",
                properties: { answered: { type: "integer" }, escalated: { type: "integer" } },
              },
              daily: {
                type: "array",
                items: {
                  type: "object",
                  properties: { date: { type: "string" }, orders: { type: "integer" }, enquiries: { type: "integer" } },
                },
              },
              topProducts: { type: "array", items: { type: "object" } },
            },
          }),
        },
      },
    },
  },
} as const;

