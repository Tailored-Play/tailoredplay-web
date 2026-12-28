// Builds the site for Cloudflare Workers. `next dev` and `next build` do not use this.
import { rm } from "node:fs/promises";
import path from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig, type Plugin } from "vite";

/** Game builds are served from R2: Cloudflare refuses site files over 25 MiB. */
function leaveOutLocalGameBuilds(): Plugin {
  return {
    name: "leave-out-local-game-builds",
    apply: "build",
    enforce: "post",
    applyToEnvironment: (environment) => environment.name === "client",
    async closeBundle() {
      const { root, build } = this.environment.config;
      await rm(path.resolve(root, build.outDir, "builds"), {
        recursive: true,
        force: true,
      });
    },
  };
}

export default defineConfig({
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
    }),
    leaveOutLocalGameBuilds(),
  ],
});
