import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const [githubOwner = "", githubRepository = ""] = (process.env.GITHUB_REPOSITORY ?? "").split("/");
const isGitHubActions = process.env.GITHUB_ACTIONS === "true";
if (isGitHubActions && !process.env.VITE_API_BASE_URL) {
  throw new Error("Set the VITE_API_BASE_URL repository variable to the deployed Worker URL.");
}

export default defineConfig({
  base: isGitHubActions
    && Boolean(githubRepository)
    && githubRepository.toLowerCase() !== `${githubOwner}.github.io`.toLowerCase()
    ? `/${githubRepository}/`
    : "/",
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:3001",
    },
  },
});
