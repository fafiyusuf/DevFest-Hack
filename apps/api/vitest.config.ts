import { defineConfig } from "vitest/config";

// The API tests write to and empty this database, so it must be a throwaway one.
const url = process.env.TEST_DATABASE_URL;

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    fileParallelism: false,
    env: {
      TEST_DATABASE_URL: url ?? "",
      DATABASE_URL: url ?? "",
      DIRECT_URL: url ?? "",
      BOT_TOKEN: "1:test",
      DEMO_SHOPPER: "",
      CLOUDINARY_CLOUD_NAME: "",
      CLOUDINARY_API_KEY: "",
      CLOUDINARY_API_SECRET: "",
    },
  },
});
