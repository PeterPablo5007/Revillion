# Revillion

Revillion is an unofficial student-created trivia game about Revere Local Schools in Ohio. Each Dive has seven questions. Read each prompt for two seconds, then take up to 25 seconds to answer. An exact answer locks in on the first press. Close guesses show a suggestion above the answer box. Press Enter or tap Confirm to use it before time runs out. Less familiar answers earn more points and send you deeper. On the Dive Complete screen, open any question to see its accepted answers by rarity.

## Play Revillion

Unzip the game and open `Revillion.html` in a browser. It includes the daily schedule, trivia, artwork, fonts, and sound effects. For local development, run `npm run serve` and visit `http://localhost:3000/`. [Download the Season One ZIP](https://github.com/PeterPablo5007/Revillion/raw/refs/heads/main/downloads/Revillion.zip)

## Season One

The preview has its own seven sourced questions. The official reserve has 210 different questions scheduled across 30 Dives. Each scheduled answer links to a factual record and a verification date in `data/facts.json`. Only Revere Local Schools and The Revere Lantern were used as trivia sources.

Rarity estimates how likely a Revere High student is to think of an answer to that specific question. The rankings use course pathways, public school roles, activity listings, calendars, and sports coverage. When the available clues give answers equal weight, the game breaks ties consistently. A saved Dive uses the rankings it started with. [Revere High activities](https://rhs.revereschools.org/families) · [District math pathways](https://www.revereschools.org/administration/teaching-and-learning/math-pathways) · [District staff directory](https://www.revereschools.org/staff-embed) · [The Lantern’s sports coverage](https://reverelantern.com/category/sports/)

Season One starts on December 2, 2026, at 12:00 a.m. Eastern Time. Day 30 is December 31, 2026. The launch date is set in `season.config.js` and the dated schedule is in `data/schedule.json`.

The site opens the next Dive at midnight in America/New_York, including daylight saving changes. The active window is that day's Dive plus the next six. Past Dives retire from new play by date. A Dive already in progress can finish after midnight. Reserve and retired records remain in the static files and Git history. At the end of Day 30, the site disables new play and retains personal statistics in the browser.

## GitHub Pages

Open the repository’s **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select **main** and **/ (root)**, and save. The game uses relative asset paths and requires no build.

## Shared answer counts

On the public site, a finished official Dive sends the date, its anonymous receipt, and the accepted answers to the answer stats service. The Dive Complete screen shows how many other completed Dives picked each answer the player chose. Each Dive counts once across reloads. Preview games, offline downloads, and Dives started before this feature was enabled are excluded.

The Revillion Answer Stats Site keeps the `answer_counts` and `daily_totals` tables for later rarity review. Divide each answer's picks by the number of completed Dives for that date and check sample size before adjusting rankings. Published scores stay fixed.

## Ads

Two display ad placements sit below the home screen and one sits below Dive Complete. They are disabled until an approved publisher and three distinct responsive display ad units are configured in `season.config.js`.

During AdSense setup, use the site hostname `peterpablo5007.github.io` and follow Google's verification instructions. If you verify by meta tag, add the tag Google provides to the homepage it asks you to verify. Serve any required `ads.txt` at the hostname root. [AdSense site setup](https://support.google.com/adsense/answer/12169212)

When the site is ready to serve ads, keep Auto ads off and set `ads` to an object with `publisherId` containing the public `ca-pub-…` ID and `homeFirst`, `homeSecond`, and `results` containing the three ad unit IDs as strings. Complete the privacy disclosures and consent setup required by your ad provider before enabling ad serving. [Display ad units](https://support.google.com/adsense/answer/9274025) · [Auto ads settings](https://support.google.com/adsense/answer/9305577)

## Checks and source

- `npm test` checks answer matching, timer and scoring rules, season scheduling, question provenance and uniqueness, and local progress.
- `npm run build:season` generates the browser bank and date schedule from `data/facts.json` and `scripts/questions.mjs`.
- `node scripts/standalone.mjs /path/to/Revillion.html` creates a self-contained copy.
- `src/game.js`, `src/match.js`, `src/ocean.js`, `src/sound.js`, `src/schedule.js`, and `src/storage.js` contain the major game systems. `src/app.js` wires them to the interface.
