# Revillion

Revillion is an unofficial student-created trivia game about Revere Local Schools in Ohio. Each Dive has seven questions. Read each prompt for two seconds, then take up to 25 seconds to answer. An exact answer locks in on the first press. Close guesses show a suggestion above the answer box. Press Enter or tap Confirm to use it before time runs out. Less familiar answers earn more points and send you deeper. On the Dive Complete screen, open any question to see its accepted answers by rarity.

## Play the development preview

Download the [development preview ZIP](https://github.com/PeterPablo5007/Revillion/raw/refs/heads/main/downloads/Revillion.zip), unzip it, and open `Revillion.html` in a browser. It includes the game, trivia, artwork, fonts, and sound effects in one file. For local development, run `npm run serve` and visit `http://localhost:3000/`.

## Season One

The preview has its own seven sourced questions. The official reserve has 210 different questions scheduled across 30 Dives. Each scheduled answer links to a factual record and a verification date in `data/facts.json`. Only Revere Local Schools and The Revere Lantern were used as trivia sources.

Rarity estimates how likely a Revere High student is to think of an answer to that specific question. The rankings use course pathways, public school roles, activity listings, calendars, and sports coverage. When the available clues give answers equal weight, the game breaks ties consistently. A saved Dive uses the rankings it started with. [Revere High activities](https://rhs.revereschools.org/families) · [District math pathways](https://www.revereschools.org/administration/teaching-and-learning/math-pathways) · [District staff directory](https://www.revereschools.org/staff-embed) · [The Lantern’s sports coverage](https://reverelantern.com/category/sports/)

`season.config.js` ships with `launchDate: null`. Once the owner chooses an official launch date, set it to a future Eastern calendar date in `YYYY-MM-DD` format, run `npm run build:season`, and commit the config and generated data together. Keep the published question order and answer assignments fixed once the season starts.

The site opens the next Dive at midnight in America/New_York, including daylight saving changes. The active window is that day's Dive plus the next six. Past Dives retire from new play by date. A Dive already in progress can finish after midnight. Reserve and retired records remain in the static files and Git history. At the end of Day 30, the site disables new play and retains personal statistics in the browser.

## GitHub Pages

Open the repository’s **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select **main** and **/ (root)**, and save. The game uses relative asset paths and requires no build or external service at runtime.

## Checks and source

- `npm test` checks answer matching, timer and scoring rules, season scheduling, question provenance and uniqueness, and local progress.
- `npm run build:season` generates the browser bank and date schedule from `data/facts.json` and `scripts/questions.mjs`.
- `node scripts/standalone.mjs /path/to/Revillion.html` creates a self-contained copy.
- `src/game.js`, `src/match.js`, `src/ocean.js`, `src/sound.js`, `src/schedule.js`, and `src/storage.js` contain the major game systems. `src/app.js` wires them to the interface.
