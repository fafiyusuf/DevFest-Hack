// Render builds only the API. The dashboard must share the API's address, because its sign-in cookie does,
// so it is built here too. Elsewhere `npm run build` at the root already builds it.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (process.env.RENDER) {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const { status } = spawnSync("npm", ["run", "build", "-w", "seller"], { cwd: root, stdio: "inherit", shell: true });
  // The API still works without it, so a failure here must not stop the deployment.
  if (status !== 0) console.warn("The seller dashboard was not built. /seller/ will not be available.");
}
