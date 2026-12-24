// Render builds only the API. The dashboard must share the API's address, because its sign-in cookie does,
// so it is built here too. Elsewhere `npm run build` at the root already builds it.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (process.env.RENDER) {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const npm = (command) => spawnSync(`npm ${command}`, { cwd: root, stdio: "inherit", shell: true }).status;
  // An install inside apps/api leaves the dashboard's packages out. The API is named too, so its own packages stay.
  const status = npm("install -w api -w seller --include=dev --no-save --no-audit --no-fund") || npm("run build -w seller");
  // The API still works without it, so a failure here must not stop the deployment.
  if (status !== 0) console.warn("The seller dashboard was not built. /seller/ will not be available.");
}
