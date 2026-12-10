// Import the logic from your lib folder
import { handleScores, handleFixtures } from "./lib/api-handlers.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    // 1. Handle API requests
    if (path.startsWith("/api/")) {
      try {
        // Route the request to the correct handler
        if (path === "/api/scores") {
          return await handleScores(request, env);
        }
        
        if (path === "/api/fixtures") {
          return await handleFixtures(request, env);
        }

        // If no route matches, return a 404 JSON error
        return new Response(JSON.stringify({ error: "API Route not found" }), { 
          status: 404,
          headers: { "Content-Type": "application/json" } 
        });

      } catch (error) {
        // Catch any crashes and return a 500 error
        return new Response(JSON.stringify({ error: error.message }), { 
          status: 500,
          headers: { "Content-Type": "application/json" } 
        });
      }
    }

    // 2. Let Cloudflare Assets handle the rest (index.html, styles.css, app.js)
    return env.ASSETS.fetch(request);
  },
};