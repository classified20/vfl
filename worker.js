import { 
  requireUser, 
  requireAdmin, 
  createSessionResponse, 
  createClearSessionResponse, 
  readJson,
  sb 
} from "./lib/supabase.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path.startsWith("/api/")) {
      try {
        
        // --- SIGN IN ROUTE ---
        if (path === "/api/signin" && request.method === "POST") {
          const body = await readJson(request);
          const { email, password } = body;

          // Call Supabase Auth directly
          const response = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
              apikey: env.SUPABASE_ANON_KEY,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ email, password })
          });

          const data = await response.json();
          
          if (!response.ok) {
            return new Response(JSON.stringify({ error: data.error_description || data.msg || "Invalid credentials" }), { 
              status: 401,
              headers: { "Content-Type": "application/json" }
            });
          }

          // data contains access_token, refresh_token, expires_at, user
          return createSessionResponse(data, { user: data.user });
        }

        // --- SIGN OUT ROUTE ---
        if (path === "/api/signout" && request.method === "POST") {
          return createClearSessionResponse({ message: "Signed out" });
        }

        // --- PROTECTED ROUTE EXAMPLE (Requires Login) ---
        if (path === "/api/profile") {
          const user = await requireUser(request, env);
          return new Response(JSON.stringify({ user }), {
            headers: { "Content-Type": "application/json" }
          });
        }

        // --- ADMIN ROUTE EXAMPLE ---
        if (path === "/api/admin/users") {
          await requireAdmin(request, env);
          // Fetch your admin data here using sb()
          const users = await sb("/rest/v1/users?select=*", {}, env);
          return new Response(JSON.stringify(users), {
            headers: { "Content-Type": "application/json" }
          });
        }

        return new Response(JSON.stringify({ error: "API Route not found" }), { 
          status: 404,
          headers: { "Content-Type": "application/json" } 
        });

      } catch (error) {
        // Handle the custom errors thrown by supabase.js
        const status = error.status || 500;
        const headers = { "Content-Type": "application/json" };
        
        let response = new Response(JSON.stringify({ error: error.message }), { status, headers });

        // If the session expired, clear the cookie
        if (error.clearCookie) {
          response = createClearSessionResponse({ error: error.message }, status);
        }
        
        return response;
      }
    }

    return env.ASSETS.fetch(request);
  },
};