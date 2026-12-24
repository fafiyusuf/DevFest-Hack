export function sampleImageUrl(model: string): string {
  if (model === "MacBook Air M1") return "/api/sample-images/slim.png";
  if (["ThinkPad T14", "Latitude 5420", "EliteBook 840 G8"].includes(model)) {
    return "/api/sample-images/business.png";
  }
  return "/api/sample-images/everyday.png";
}
