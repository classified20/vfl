# Viva Fantasy League

A responsive Vercel app for Viva Super League fantasy football. It has an overview, match centre, formation-based fantasy squad builder, leaderboard, preferences and an admin area. Team, player, fixture, news and badge edits are shared through Supabase. Without backend configuration, the interface displays an empty setup state and does not invent league records. The interface is independently implemented and uses an original torch inspired mark; it does not copy Fantasy Premier League source code or official Viva College artwork.

## Run locally

Serve the project through Vercel or a local static server so its API routes and service worker can run. Admin sign-in and shared edits require the Vercel API and Supabase setup below; they will not work from a `file://` preview.

## Deploy to Vercel

1. Put this project in a Git repository and push it to GitHub, GitLab or Bitbucket.
2. In Vercel, choose **Add New Project** and import the repository.
3. Use the **Other** framework preset. Leave the build command and output directory blank; the UI is static and the `api/` folder provides Vercel serverless endpoints.
4. Add the three Supabase environment variables below in Vercel Project Settings → Environment Variables.
5. Deploy or redeploy. `vercel.json` enables clean URLs.

You can also deploy from the Vercel CLI by running `vercel` from this folder. The Supabase service role key is a server secret; never add it to `app.js` or any browser-facing file.

## Connect the admin dashboard

Managers can create accounts and sign in from the **Log in** button. A successful sign-in checks the server-side administrator allowlist; approved admins are routed to the private admin desk. The admin dashboard has no public navigation link and its API checks the allowlist on every write. Admins and regular members use the same sign-in page; an allowlisted admin is sent to the admin desk automatically. Keep the Vercel URL on HTTPS.

1. Create a Supabase project. In Project Settings → API, copy the **Project URL**, **anon/public key**, and **service_role/secret key**.
2. In Supabase SQL Editor, run [`database/schema.sql`](database/schema.sql). This creates the admin allowlist, teams, players, fixtures and news tables, plus public image buckets for team badges, player photos and team jerseys. It also adds player bio, photo, shirt number, team jersey fields, and a postponed fixture status. If the project already has the older schema, run the updated file again; changes are additive and preserve existing rows. For an existing production database, run [`database/vfl_upgrade.sql`](database/vfl_upgrade.sql) before deploying the new admin shirt-number and postponed-fixture controls.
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

6. Redeploy. Open the deployed site, choose **Log in**, and sign in with the Supabase admin user's email and password. The app will route an allowlisted admin to the admin desk.

Admin edits go through Vercel API endpoints and save in Supabase. Team badges, player photos and team jersey pictures accept PNG, JPG or WebP images up to 3 MB. Add teams first, then add players and fixtures that reference those teams. Player bios and photos appear in the fantasy player picker; uploaded team jerseys appear on their players in the Fantasy XI. Deleting a team already used by players or fixtures is prevented by database constraints. Sign-in sessions are held in a secure browser cookie and survive a page reload. To add or remove administrators, create/delete Auth users and update `public.admin_users` accordingly.

If the environment variables or schema are missing, the dashboard will show a setup message and league lists remain empty until configured. Never expose the service role key or authorize an admin account you do not control.

## Prototype behavior

- Page navigation uses hash links and works on desktop and mobile.
- Match filters show fictional live and upcoming fixture states.
- The fantasy pitch has selectable 3-4-3, 4-3-3, 4-4-2, 3-5-2 and 4-5-1 formations. Tap an empty position to open a position-filtered player picker; selecting a player fills the slot and adds them to your squad. Captain selection, positional limits, a maximum of three players from one team, a 15-player squad (2 GK, 5 DEF, 5 MID, 3 FWD) with four substitutes, bench management and browser persistence are included.
- Member sign-up and login use Supabase Auth. Approved admin accounts are routed to the protected admin desk. The favourite-team selection, manager name, alert preference, theme and fantasy squad persist in browser local storage; member squad syncing across devices is not connected yet.
- Without Supabase configured, fixture, score, player, manager, price and leaderboard content is fictional. It is visibly marked in the app. Match scores and the leaderboard show only records stored in the connected league database. Admins can enter per-player match stats; the app calculates points and top-three BPS bonuses. Manager accounts still store fantasy squads and preferences in that browser only.

## Research and handoff before a public season launch

The public @leagueviva Instagram page could not be retrieved in this research session, and web-indexed results did not expose its posts. Therefore this prototype does not claim to list the official competition's participants or reproduce actual kits. Viva's school materials show a torch/flame emblem and refer to green; the palette here uses a considered wine, cream and muted green interpretation, not a confirmed official brand color specification. Confirm exact colors with Viva College before publishing.

Replace the clearly fictional entries in `app.js` with league-approved:

1. Team names, short labels, and supplied kit colors/crests.
2. Fixture schedule, venues, kickoff time zone and authoritative score feed/contact.
3. Player roster, playing positions, fantasy prices and approved scoring rules.
4. League news content, photo permissions, attribution and update workflow.
5. A shared manager leaderboard and cross-device fantasy squad saving. Member accounts authenticate through Supabase; squad and preference syncing remain browser-local for now.

The repository [`bapairaew/open-fpl`](https://github.com/bapairaew/open-fpl) demonstrates a fantasy statistics product, but GitHub reports no license for the repository and its root has no `LICENSE` file. Public visibility is not permission to copy/reuse its source. This app therefore uses only broad product ideas such as squad selection, positions, fixtures and points, with independently written code. Any future reuse of code should wait for an explicit license or permission. This is an engineering handoff, not legal advice.

## Sources reviewed

- Viva College School public material: [school requirements PDF](https://vivacollegeschool.com/wp-content/uploads/2023/01/List-of-students-requirements-Jan-2023.pdf) and [school rules PDF](https://vivacollegeschool.com/wp-content/uploads/2021/08/viva-School-rules-A5-2021.pdf).
- Fantasy reference project: [Open FPL on GitHub](https://github.com/bapairaew/open-fpl) and [GitHub's licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository).
- Official league account link for the data owner: [@leagueviva on Instagram](https://www.instagram.com/leagueviva/).


## Matchday scoring setup

Run the complete database/schema.sql contents in the Supabase SQL Editor to add the player_match_stats table and fixture Gameweek field. Paste the SQL itself into the editor; do not enter the filename as a SQL statement. The migration preserves existing tables and records. Then create or edit fixtures in the admin desk, assign each a Gameweek, and use **Matchday scoring** to enter one player's stats per fixture. Saving recalculates that fixture's points and BPS bonus ranks.

The fantasy team is 15 players (2 GK, 5 DEF, 5 MID, 3 FWD), with 11 starters and four bench places. Use a valid formation, captain and vice-captain before saving. Transfers use one free transfer per Gameweek (banked to five), then a four-point deduction for each extra transfer. Wildcard is available once per half-season; Free Hit restores the prior squad next Gameweek; Bench Boost and Triple Captain are single-use. Admin-set prices control prices; popularity-based automatic price movement is not connected yet.

## Private friend leagues

Run the latest complete `database/schema.sql` contents in the Supabase SQL Editor to add manager profiles, private leagues, memberships and submitted Gameweek squads. This is additive and preserves the existing teams, players, fixtures, news and match stats. Deploy the matching app/API changes from `main` to Vercel.

Managers sign in, open **Leagues**, create a league, and share its invite code. Friends sign in and join with that code. Each manager must build and save a valid 15-player squad while signed in to submit it to the shared standings. The server checks the roster, position quotas, UGX 100m budget, three-per-team limit, lineup, captain and vice-captain; standings use saved admin-entered match stats, match BPS, captaincy, chips and automatic substitutions. Managers who have not submitted a squad appear with zero points until they submit one. Squads are saved per Gameweek; users still manage their selections in the browser and must press **Save my squad** to publish the Gameweek selection.

The **Player stats** page totals appearances, minutes, goals, assists, clean sheets, goals conceded, saves, penalty saves, defensive contributions, cards, missed penalties, own goals, BPS bonus awards and fantasy points from admin-entered match data. Player lists are ordered GK, DEF, MID and FWD in the app, admin tools and public preview. Fantasy prices are shown in UGX millions with a UGX 100m starting budget; existing numeric price records represent millions of UGX and do not require a database migration.


## Manager evaluation and Team of the Week

The admin **Manager performance & Team of the Week** panel ranks managers using submitted squads and server-calculated points, and evaluates any Gameweek with saved player stats. It proposes the highest-scoring eligible XI across the supported formations, respecting the three-per-team cap. An admin reviews and publishes the XI. The published Team of the Week and the overall manager leaderboard are visible from **Leagues**. The latest `database/schema.sql` adds the published Team of the Week table; run its full contents in Supabase SQL Editor after deploying this update.

## Account security and deployment checklist

- Sign-in access and refresh tokens are stored in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie. Browser scripts cannot read the cookie. Existing browser sessions are moved from the older local-storage session on first load; some users may need to sign in again when that older access token expires.
- Admin writes and signed-in league changes require a same-origin request and the server verifies the Supabase user on each request. The service-role key remains in Vercel server environment variables only.
- `vercel.json` configures a Content Security Policy, HTTPS Strict Transport Security, clickjacking and MIME protections, referrer policy, and a restrictive permissions policy. Review the policy if adding new third-party scripts, fonts, image hosts, or APIs.
- New accounts require a password of at least 12 characters. Existing passwords continue to work; encourage users to choose unique passwords.
- Email confirmation is controlled in Supabase. If you choose to require verified addresses, first confirm that Brevo delivers the confirmation emails reliably; the app also supports the current no-confirmation signup setting.
- In Vercel, keep the Supabase URL and keys scoped to Production (and only the Preview environments you actively use). Restrict Vercel project/team access, turn on 2-step verification for your GitHub, Vercel, and Supabase owner accounts, and configure Vercel Firewall rate limits for `/api/auth/login`, `/api/auth/signup`, and `/api/admin/*` if your plan exposes rate limiting.
- Supabase Auth has its own authentication rate limits. Review Authentication → Rate Limits and keep them enabled. Monitor Vercel function logs and Supabase Auth logs for repeated failed sign-ins. Never paste secret keys into issues, chat, or the repository.

If a service-role key was ever committed or shared publicly, rotate it in Supabase and update the Vercel environment variable before the next deployment. Changing the key only in Vercel is not enough if the old key remains valid.

## Public teams and players preview

The home page links to `/preview.html`, a standalone read-only page with no navigation into the fantasy app, account pages, or admin dashboard. It loads only published teams and player profiles through `/api/roster`, including team badges, optional jersey pictures, player photos, positions, prices, and bios. The roster is fetched fresh on page load and refreshes once per minute while the preview remains open. Admin changes therefore appear automatically after the next refresh. Share the page URL with alumni; no account is needed to view it.

## Team coaches

The Admin desk's **Teams & badges** form stores one coach name and optional photo per team. Coaches appear in the home page's **Meet the coaches** section and beside their team in the public roster preview. To add these fields to an existing Supabase project, run the contents of [`database/coach_fields.sql`](database/coach_fields.sql) in Supabase SQL Editor. The migration only adds two nullable/defaulted columns and keeps existing team data. The updated `database/schema.sql` includes these fields for new installs. Use the existing News panel to publish a manually selected Coach of the Week story; automatic award selection is not connected.


## Gameweek deadlines

The deadline is the earliest valid kickoff among a Gameweek's fixtures, calculated in UTC from the stored timestamps. Postponed fixtures do not set a deadline; rescheduling is reflected as soon as an administrator changes the fixture kickoff/status. A Gameweek with no scheduled fixtures has no deadline and rejects squad submissions. The overview displays the same server-derived timestamp used by the squad API to lock submissions. Admin datetime inputs are interpreted in East Africa Time (Africa/Kampala).

## Installable app

Viva Fantasy League includes a standalone PWA manifest and an install button in Settings. Use your browser's install option; on iPhone or iPad choose Share, then Add to Home Screen. Previously loaded app shell pages can open offline. Fixture, squad, account, and other API data are never cached, so league updates and sign-in need a network connection.

## Runtime version

package.json pins Node.js 22.x. Set the Vercel project runtime to 22.x as well to avoid a setting mismatch warning.
