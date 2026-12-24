import crypto from "node:crypto";

export function verifyInitData(initData: string, botToken: string, maxAgeSec = 86400) {
  if (!botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[a-f\d]{64}$/i.test(hash)) return null;
  params.delete("hash");

  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = crypto.createHmac("sha256", secret).update(checkString).digest();
  const given = Buffer.from(hash, "hex");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;

  const age = Date.now() / 1000 - Number(params.get("auth_date"));
  if (!Number.isFinite(age) || age < 0 || age > maxAgeSec) return null;

  try {
    const user = JSON.parse(params.get("user") ?? "null") as unknown;
    if (!user || typeof user !== "object" || !("id" in user) || !("first_name" in user)) return null;
    if (typeof user.id !== "number" || typeof user.first_name !== "string") return null;
    return user as { id: number; first_name: string };
  } catch {
    return null;
  }
}
