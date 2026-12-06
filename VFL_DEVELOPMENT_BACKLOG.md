# Viva Fantasy League backlog

Updated 2026-12-06. Scope is the four confirmed changes from the Dynamic Gameweek Deadline conversation.

| Item | Status | Notes |
|---|---|---|
| Dynamic Gameweek deadlines | Implemented in code; production rollout requires review | Shared UTC deadline helper drives the overview countdown and server-side squad lock. Postponed fixtures are excluded; rescheduled kickoffs recalculate; empty weeks have no deadline and reject submissions. Admin datetime inputs use Africa/Kampala. |
| Remove demo environment, season and labels | Implemented in site markup and fallback behavior | Static illustrative fixtures, scores, stories and managers are removed. No production rows are deleted. Compatibility migration only reads the old local-storage key to preserve/migrate users' saved squads. |
| Shirt numbers | Implemented in code; requires additive database upgrade | Optional integer 0–99 appears in player lists, fantasy squad, stats, team sheets, public roster and admin record list; admin create/edit form saves it. |
| PWA installation/offline support | Implemented in code | Standalone manifest, Viva-branded icons, install guidance, and shell-only offline caching. API/auth responses are network-only. |

## Checks and rollout

- Deployment audit: latest existing Vercel production deployment is READY; build logs show a successful build. No ERROR deployments were returned. The Node 26.x project setting versus package Node 22.x engine pin is a warning, not a failed deployment cause.
- Code checks: browser app and server endpoint JavaScript syntax parsed successfully; smoke checks confirmed earliest kickoff selection, postponed fixture exclusion, empty-week rejection, and Kampala time conversion. Vercel preview build completed with state READY. Preview HTML, manifest and service worker each returned HTTP 200.
- Production database: apply database/vfl_upgrade.sql first. It adds the optional shirt number and allows postponed fixture status without deleting or rewriting existing data.
- Deployment: preview is live and verified. Production rollout is blocked until the database upgrade is applied; the existing Vercel production deployment remains untouched.
