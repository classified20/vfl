# Viva Fantasy League

A responsive Vercel app for Viva Super League fantasy football. It has an overview, match centre, formation-based fantasy squad builder, leaderboard, preferences and an admin area. Team, player, fixture, news and badge edits are shared through a Supabase database when configured; demo content remains visible when the backend is not configured. The interface is independently implemented and uses an original torch inspired mark; it does not copy Fantasy Premier League source code or official Viva College artwork.

## Run locally

Open `index.html` in a browser to view the demo. Admin sign-in and shared edits require the Vercel API and Supabase setup below; they will not work from a `file://` preview.

## Deploy to Vercel

1. Put this project in a Git repository and push it to GitHub, GitLab or Bitbucket.
2. In Vercel, choose **Add New Project** and import the repository.
3. Use the **Other** framework preset. Leave the build command and output directory blank; the UI is static and the `api/` folder provides Vercel serverless endpoints.
4. Add the three Supabase environment variables below in Vercel Project Settings → Environment Variables.
5. Deploy or redeploy. `vercel.json` enables clean URLs.

You can also deploy from the Vercel CLI by running `vercel` from this folder. The Supabase service role key is a server secret; never add it to `app.js` or any browser-facing file.

## Connect the admin dashboard

The admin area is available from **Settings → Open Admin desk** on mobile, or the **Admin** item in the desktop sidebar. Sign-in is validated against Supabase Auth and an allowlist table. Keep the Vercel URL on HTTPS.

1. Create a Supabase project. In Project Settings → API, copy the **Project URL**, **anon/public key**, and **service_role/secret key**.
2. In Supabase SQL Editor, run [`database/schema.sql`](database/schema.sql). This creates the admin allowlist, teams, players, fixtures and news tables, plus a public-read image bucket for team badges.
3. In Supabase Authentication → Users, create your admin user with the email and password you want to use on the login screen. Complete any email confirmation required by your Auth settings.
4. In SQL Editor, authorize that user. Replace the email with the exact admin email:

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'admin@example.com'
   on conflict (user_id) do nothing;
   ```

5. In Vercel Project Settings → Environment Variables, set these for Production (and Preview if needed):

   - `SUPABASE_URL` — Project URL
   - `SUPABASE_ANON_KEY` — anon/public key
   - `SUPABASE_SERVICE_ROLE_KEY` — service role key; server-side only

6. Redeploy. Open the deployed site, choose **Admin**, and sign in with the Supabase admin user's email and password.

Admin edits go through Vercel API endpoints and save in Supabase. Team badges accept PNG, JPG or WebP images up to 3 MB. Add teams first, then add players and fixtures that reference those teams. Deleting a team already used by players or fixtures is prevented by database constraints. Signing in again is required after a page reload. To add or remove administrators, create/delete Auth users and update `public.admin_users` accordingly.

If the environment variables or schema are missing, the dashboard will show a setup message and demo data remains in use. Never expose the service role key or authorize an admin account you do not control.

## Prototype behavior

- Page navigation uses hash links and works on desktop and mobile.
- Match filters show fictional live and upcoming fixture states.
- The fantasy pitch has selectable 3-4-3, 4-3-3, 4-4-2, 3-5-2 and 4-5-1 formations. Tap an empty position to open a position-filtered player picker; selecting a player fills the slot and adds them to your squad. Captain selection, positional limits, a 15-player squad size, bench management and browser persistence are included.
- The favourite-team selection, manager name and alert preference persist in browser local storage.
- Without Supabase configured, fixture, score, player, manager, price and leaderboard content is fictional. It is visibly marked in the app. The leaderboard and player scoring remain demo-only until scoring rules and real match statistics are connected.

## Research and handoff before a public season launch

The public @leagueviva Instagram page could not be retrieved in this research session, and web-indexed results did not expose its posts. Therefore this prototype does not claim to list the official competition's participants or reproduce actual kits. Viva's school materials show a torch/flame emblem and refer to green; the palette here uses a considered wine, cream and muted green interpretation, not a confirmed official brand color specification. Confirm exact colors with Viva College before publishing.

Replace the clearly fictional entries in `app.js` with league-approved:

1. Team names, short labels, and supplied kit colors/crests.
2. Fixture schedule, venues, kickoff time zone and authoritative score feed/contact.
3. Player roster, playing positions, fantasy prices and approved scoring rules.
4. League news content, photo permissions, attribution and update workflow.
5. Authentication/database choice if managers need accounts, a shared leaderboard, or cross-device saves. This version stores preferences in each browser and has no shared backend.

The repository [`bapairaew/open-fpl`](https://github.com/bapairaew/open-fpl) demonstrates a fantasy statistics product, but GitHub reports no license for the repository and its root has no `LICENSE` file. Public visibility is not permission to copy/reuse its source. This app therefore uses only broad product ideas such as squad selection, positions, fixtures and points, with independently written code. Any future reuse of code should wait for an explicit license or permission. This is an engineering handoff, not legal advice.

## Sources reviewed

- Viva College School public material: [school requirements PDF](https://vivacollegeschool.com/wp-content/uploads/2023/01/List-of-students-requirements-Jan-2023.pdf) and [school rules PDF](https://vivacollegeschool.com/wp-content/uploads/2021/08/viva-School-rules-A5-2021.pdf).
- Fantasy reference project: [Open FPL on GitHub](https://github.com/bapairaew/open-fpl) and [GitHub's licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository).
- Official league account link for the data owner: [@leagueviva on Instagram](https://www.instagram.com/leagueviva/).

