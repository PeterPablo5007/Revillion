# Revillion

Revillion is an unofficial student-created trivia game about Revere Local Schools in Ohio. Each Dive has seven questions. Read each prompt for two seconds, then take up to 25 seconds to answer. An exact answer locks in on the first press. Close guesses show a suggestion above the answer box. Press Enter or tap Confirm to use it before time runs out. Less familiar answers earn more points and send you deeper. On the Dive Complete screen, open any question to see its accepted answers by rarity.

## Play Revillion

Unzip the game and open `Revillion.html` in a browser. It includes the daily schedule, trivia, artwork, fonts, and sound effects. For local development, run `npm run serve` and visit `http://localhost:3000/`. [Download the Season One ZIP](https://github.com/PeterPablo5007/Revillion/raw/refs/heads/main/downloads/Revillion.zip)

## Season One

The preview has its own seven sourced questions. The official reserve has 210 different questions scheduled across 30 Dives. Each scheduled answer links to a factual record and a verification date in `data/facts.json`. The source list includes Revere Local Schools, The Revere Lantern, and the district’s official Instagram for future trivia. Cite the specific official post when using Instagram to verify a fact. [Revere Local Schools on Instagram](https://www.instagram.com/reverelocal/) · [District communications](https://www.revereschools.org/administration/communications)

Rarity estimates how likely a Revere High student is to think of an answer to that specific question. The rankings use course pathways, public school roles, activity listings, calendars, and sports coverage. When the available clues give answers equal weight, the game breaks ties consistently. A saved Dive uses the rankings it started with. [Revere High activities](https://rhs.revereschools.org/families) · [District math pathways](https://www.revereschools.org/administration/teaching-and-learning/math-pathways) · [District staff directory](https://www.revereschools.org/staff-embed) · [The Lantern’s sports coverage](https://reverelantern.com/category/sports/)

The staff question rules use `data/staff-directory.json`, a verified snapshot of public names, job titles, and school assignments. Titles come from the alternate and mobile directories first, with the main directory filling gaps. Campus-specific job questions require a title and school from the same listing. Cross-school questions use the school assignments across directory listings. Previously credited answers retain their scores in saved results. [Alternate staff directory](https://www.revereschools.org/staff-embed) · [Mobile staff directory](https://www.revereschools.org/staff-mobile) · [Main staff directory](https://www.revereschools.org/staff)

From Day 2, each Dive can have one short question with 6–10 verified answers. Regular questions have at least 25 verified answers. Starting December 4, rarity targets are 26% Freshman, 19.5% MMT Regular, 19.4% Lantern Insider, 35% Elite Minuteman, and 0.1% One in a Revillion. The game reserves one legendary per question and rounds the remaining shares to whole answers. Each Dive has seven distinct top answers. Class questions assign the top tier to an elective whenever one is eligible. Legendary courses in the same Dive favor different subjects and tracks when eligible choices allow it. Answers scored before a same-day rarity update keep their awarded points. High school staff rank as more familiar on mixed-school questions. Regular classes along Revere’s published graduation pathways rank as more familiar than specialized courses. These tiers estimate student familiarity using school assignments and course requirements. [Revere High course scheduling](https://rhs.revereschools.org/counselors/course-scheduling) · [Revere math pathways](https://www.revereschools.org/administration/teaching-and-learning/math-pathways)

Starting with the updated December 4 Dive, course rankings use the catalog review in `data/course-access.json`. Earlier courses in optional sequences are easier to encounter, and grade thresholds, auditions, approval, and university enrollment narrow who can take a class. Courses along established paths get a familiarity boost, including Honors Trigonometry on the way to Honors Pre-Calculus. These are estimates of student exposure based on the catalog. [Revere High 2026–27 course catalog](https://www.revereschools.org/fs/resource-manager/view/dd959658-0a9f-4d54-8b49-9fb1e985ca5b)

December 4 has one fresh attempt with the updated rankings. Players can review results from a completed earlier attempt from the home screen that day. The higher completed score counts toward personal stats. Shared answer counts use one attempt per browser for the replay day.

Season One starts on December 2, 2026, at 12:00 a.m. Eastern Time. Day 30 is December 31, 2026. The launch date is set in `season.config.js` and the dated schedule is in `data/schedule.json`.

The site opens the next Dive at midnight in America/New_York, including daylight saving changes. The active window is that day's Dive plus the next six. Past Dives retire from new play by date. A Dive already in progress can finish after midnight. Reserve and retired records remain in the static files and Git history. At the end of Day 30, the site disables new play and retains personal statistics in the browser.

## Infinite Mode

Select **Infinite Mode** from the launch screen. Each Dive has seven questions, and **Next Dive** opens another set from the Infinite queue. The browser saves your current run and favors questions you have never seen. Each set of seven is unique across your saved runs. Infinite scores have their own personal best.

The original 303 dedicated Revere questions remain in the bank alongside 49 broader opening questions and every previously generated batch. The shared service reserves each seven-question set worldwide before a new Infinite Dive starts. A sorted set signature prevents another player from receiving the same questions in a different order. Starting a new Infinite Dive requires an internet connection. An active saved set can be resumed offline.

Finishing an online Infinite Dive adds seven questions from the available recipes. The recipes use the course catalog, district staff directory, clubs, sports, community listings, and The Lantern. Each batch has six or seven questions with at least 25 answers. An optional shorter question has six to ten. Familiar topics and straightforward wording aim for a typical score around 300. `scripts/build-infinite-balanced-bank.mjs` checks against published questions and prepares the opening bank and generator recipes for the hosted Worker. [The Lantern’s 2026 athletic signings](https://reverelantern.com/special-feature/2026/05/27/senior-athletic-signings-2026/)

New Daily, Infinite, and Mayhem prompts focus on the middle school, high school, and district-wide topics. District-wide staff questions can include staff from any Revere school. Saved Dives keep their original questions and scores.

## Minuteman Mayhem

Create a room, share its link or six-character code, and start when two to eight named players have joined. Everyone starts with two lives and loses one when their clock runs out. A prompt changes after five accepted answers or before a player who lost a life on it takes another turn. The last player standing wins. The host can open a rematch in the same room.

Players start with 17 seconds. Each valid answer sets that player's own next timer. Freshman gives 14 seconds, MMT Regular 17, Lantern Insider 20, Elite Minuteman 22, and One in a Revillion 30. Everyone in the room can see what the active player types. Press Dive again to accept a spelling suggestion. The Revillion logo takes you home and leaves the room. Minuteman Mayhem needs an internet connection.

## GitHub Pages

Open the repository’s **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select **main** and **/ (root)**, and save. The game uses relative asset paths and requires no build.

## Shared answer counts

On the public site, a finished official Dive sends the date, its anonymous receipt, and the accepted answers to the answer stats service. The Dive Complete screen shows how many other completed Dives picked each answer the player chose. Each Dive counts once across reloads. Preview games, offline downloads, and Dives started before this feature was enabled are excluded.

The Revillion Answer Stats Site keeps the `answer_counts` and `daily_totals` tables for later rarity review. Divide each answer's picks by the number of completed Dives for that date and check sample size before adjusting rankings. Published scores stay fixed.

## Checks and source

- `npm test` checks answer matching, timer and scoring rules, season scheduling, question provenance and uniqueness, and local progress.
- `npm run build:season` generates the browser bank and date schedule from the fact records and question rules, then updates the web asset versions.
- `npm run build:web` updates the web asset versions in `index.html` after changes to the game code or config.
- `node scripts/standalone.mjs /path/to/Revillion.html` creates a self-contained copy.
- `src/game.js`, `src/match.js`, `src/ocean.js`, `src/sound.js`, `src/schedule.js`, and `src/storage.js` contain the major game systems. `src/app.js` wires them to the interface.
