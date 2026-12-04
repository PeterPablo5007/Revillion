import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { diveBank, previewBank } from '../data/bank.js';
import { infiniteBank } from '../data/infinite-bank.js';
import { normalize } from '../src/match.js';
import { asksAboutElementarySchool } from '../src/question-scope.js';
import { courseFamiliarity, highSchoolFamiliarity, isCoreCourse } from './rankings.mjs';
import { infiniteSources, signingColleges } from './infinite-questions.mjs';

const [legacyPath, output, openingOutput] = process.argv.slice(2);
if (!legacyPath || !output || !openingOutput) throw new Error('Pass the existing Worker seed, new Worker seed, and opening bank paths.');
const { generationRecipes, verifiedAnswers } = await import(pathToFileURL(legacyPath));
const read = file => JSON.parse(readFileSync(new URL('../data/' + file + '.json', import.meta.url)));
const { facts, sources } = read('facts');
const sourceIndex = { ...sources, ...infiniteSources };
const sourceKeys = Object.keys(sourceIndex);
const published = [...diveBank.flat(), ...previewBank, ...infiniteBank];
const keyFor = names => [...new Set(names.map(name => normalize(name)))].sort().join('|');
const seenPrompts = new Set(published.map(q => normalize(q.prompt)));
const seenAnswers = new Set(published.map(q => keyFor(q.answers.map(a => a.name))));
for (const [, , , wording, answerIds] of generationRecipes) {
  seenPrompts.add(normalize('Name ' + wording + '.'));
  seenAnswers.add(keyFor(answerIds.map(id => verifiedAnswers[id][0])));
}
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 16);
const entries = [];
const entryIds = new Map();
const pools = { courses: [], staff: [], life: [], short: [] };

function add(group, difficulty, category, context, wording, pool) {
  if (asksAboutElementarySchool(wording)) return;
  const prompt = normalize('Name ' + wording + '.');
  const answers = [...new Map(pool.map(a => [normalize(a.name), a])).values()];
  const acceptedCount = group === 'short' ? answers.length >= 6 && answers.length <= 10 : answers.length >= 25;
  if (!acceptedCount || seenPrompts.has(prompt)) return;
  const signature = keyFor(answers.map(a => a.name));
  if (seenAnswers.has(signature)) return;
  seenAnswers.add(signature);
  seenPrompts.add(prompt);
  answers.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'en'));
  const ids = answers.map(answer => {
    if (!entryIds.has(answer.id)) {
      entryIds.set(answer.id, entries.length);
      entries.push([answer.name, answer.aliases, isCoreCourse(answer)]);
    }
    return entryIds.get(answer.id);
  });
  const references = [...new Set(answers.map(a => sourceKeys.indexOf(a.source)))];
  if (references.includes(-1)) throw new Error('Missing source for ' + wording);
  const id = 'generated-' + hash(prompt + '|' + signature);
  pools[group].push([id, category, context, wording, ids, references, difficulty]);
}

const courses = facts.filter(f => f.kind === 'course').map(f => ({ ...f, score: courseFamiliarity(f) }));
const courseContext = 'Revere High School course catalog · 2026–27';
const subjects = [
  ['English', ['English language arts', 'English electives']],
  ['math', ['math']], ['science', ['science']], ['social studies', ['social studies']],
  ['world languages', ['world language']], ['art and music', ['art', 'music']],
  ['business and technology', ['business', 'STEM and technology education', 'career academy']],
  ['health and life skills', ['health and physical education', 'family and consumer sciences']]
];
const join = values => values.length < 3 ? values.join(' or ') : values.slice(0, -1).join(', ') + ', or ' + values.at(-1);
const tuples = (values, size) => size === 0 ? [[]] : values.flatMap((value, i) =>
  tuples(values.slice(i + 1), size - 1).map(tail => [value, ...tail]));
const courseGroups = [...tuples(subjects, 2), ...tuples(subjects, 3)];
for (const selection of courseGroups) {
  const group = join(selection.map(([label]) => label));
  const departments = new Set(selection.flatMap(([, names]) => names));
  const matches = courses.filter(f => departments.has(f.department));
  const base = 'a Revere High class in ' + group;
  add('courses', 'easy', 'Revere High classes', courseContext, base, matches);
  add('courses', 'easy', 'School year classes', courseContext, base + ' that runs all year', matches.filter(f => f.semesters === 2));
  add('courses', 'medium', 'Semester classes', courseContext, base + ' that lasts one semester', matches.filter(f => f.semesters === 1));
  for (const [grade, gradeName] of [[9, 'freshmen'], [10, 'sophomores'], [11, 'juniors'], [12, 'seniors']]) {
    add('courses', 'medium', 'Grade options', courseContext, base + ' that ' + gradeName + ' can take', matches.filter(f => f.grades.includes(grade)));
  }
  add('courses', 'medium', 'Course levels', courseContext, base + ' at the regular level', matches.filter(f => !f.honors && !f.ap && !f.ccp));
}
for (const [name, level] of [['AP', 'ap'], ['honors', 'honors'], ['College Credit Plus', 'ccp']]) {
  add('short', 'medium', 'Course levels', courseContext, 'a ' + (name === 'AP' ? 'class with AP in its title' : name + ' class') +
    ' available to juniors or seniors', courses.filter(f => f[level] && f.grades.some(g => g >= 11)));
}

const campuses = [['High School', 'Revere High School'], ['Middle School', 'Revere Middle School'],
  ['Bath', 'Bath Elementary'], ['Richfield', 'Richfield Elementary']];
const schoolGroups = [1, 2, 3, 4].flatMap(size => tuples(campuses, size));
const directory = read('staff-directory');
const staffContext = 'Revere Local Schools staff directory';
const roles = [
  ['a teacher', /teacher/i, 'easy'],
  ['someone who works', /./, 'easy'],
  ['a teacher or school counselor', /teacher|school counselor/i, 'easy'],
  ['a teacher or intervention specialist', /teacher|intervention specialist/i, 'medium'],
  ['a teacher or principal', /teacher|principal/i, 'easy'],
  ['a classroom teacher or teaching assistant', /teacher|instructional assistant|teaching assistant/i, 'medium'],
  ['a staff member with a job title other than teacher', /^(?!.*teacher).+/i, 'medium'],
  ['someone who teaches or works in a school office', /teacher|principal|secretary|administrat.*assistant/i, 'easy'],
  ['someone who teaches or leads a school', /teacher|principal|assistant principal|dean/i, 'easy'],
  ['someone in student support, the school office, or food service', /counselor|intervention|psychologist|administrat.*assistant|secretary|principal|cafeteria|food service/i, 'medium'],
  ['a classroom aide, intervention specialist, or school counselor', /aide|instructional assistant|intervention specialist|school counselor/i, 'medium'],
  ['a custodian, food service worker, or bus driver', /custodi|food service|cook|cafeteria|bus driver/i, 'medium']
];
for (const sites of schoolGroups) {
  const location = sites.length === 4 ? 'a Revere school' : join(sites.map(([, label]) => label));
  const at = new Set(sites.map(([campus]) => campus));
  for (const [label, role, difficulty] of roles) {
    const answers = directory.flatMap(person => {
      const listing = person.listings.find(entry => entry.campuses.some(campus => at.has(campus)) && role.test(entry.role));
      if (!listing) return [];
      const fact = { ...person, kind: 'staff', campuses: listing.campuses };
      return [{ ...fact, source: listing.source, score: highSchoolFamiliarity(fact) }];
    });
    add('staff', difficulty, 'Revere staff', staffContext, label + ' at ' + location, answers);
  }
}
const schoolRoles = [
  ['a Revere teacher in English, math, science, or social studies', /(?:english|math|science|social studies).*teacher|teacher.*(?:english|math|science|social studies)/i],
  ['a Revere teacher in kindergarten through fifth grade', /(?:kindergarten|[1-5](?:st|nd|rd|th) grade).*teacher/i],
  ['a Revere teacher in third through eighth grade', /[3-8](?:rd|th) grade.*teacher/i],
  ['a Revere teacher in middle school or high school math or science', /(?:math|science).*teacher|teacher.*(?:math|science)/i]
];
for (const [index, [wording, match]] of schoolRoles.entries()) {
  const names = directory.flatMap(person => {
    const listing = person.listings.find(entry => match.test(entry.role) &&
      (index !== 3 || entry.campuses.some(campus => campus === 'Middle School' || campus === 'High School')));
    if (!listing) return [];
    const fact = { ...person, kind: 'staff', campuses: listing.campuses };
    return [{ ...fact, source: listing.source, score: highSchoolFamiliarity(fact) }];
  });
  add('staff', 'medium', 'Revere teachers', staffContext, wording, names);
}

const familiar = list => list.map(f => ({ ...f, score: (f.familiarity ?? 2) * 5 }));
const activities = familiar(facts.filter(f => f.kind === 'activity' && f.edition === '2024–25'));
const schoolLife = 'Revere High activities, district calendars, and community listings';
const sports = familiar(facts.filter(f => f.kind === 'sport' && f.onActivitiesList));
const events = familiar(facts.filter(f => f.kind === 'event'));
const partners = familiar(facts.filter(f => f.kind === 'partner'));
const activityThemes = [
  ['arts or school media', ['arts', 'performance', 'media']],
  ['academics or competition', ['academics', 'competition']],
  ['leadership or service', ['leadership', 'service']],
  ['wellbeing or recreation', ['wellbeing', 'games', 'recreation']],
  ['culture or a performance', ['culture', 'performance']],
  ['school media or service', ['media', 'service']],
  ['leadership or culture', ['leadership', 'culture']]
];
const schoolLists = [
  ['a club or activity on Revere High’s school activities list', activities],
  ...activityThemes.map(([label, topics]) => [
    'a Revere High activity focused on ' + label, activities.filter(f => topics.includes(f.topic))
  ])
];
const otherLists = [
  ['a Revere High sport', sports],
  ['a Revere High sport played with a ball', sports.filter(f => f.ball)],
  ['a Revere High sport with both boys’ and girls’ teams', sports.filter(f => f.boys && f.girls)],
  ['an event on Revere’s December school calendars', events],
  ['a December music or theater event', events.filter(f => f.tags.includes('performance'))],
  ['a December community event at a Revere school', events.filter(f => f.tags.includes('community'))],
  ['a group on Revere’s community partner list', partners],
  ['a group on Revere’s community partner list that supports students or families', partners.filter(f => f.topic === 'support' || f.topic === 'education')],
  ['a music or sports booster group on Revere’s community partner list', partners.filter(f => f.topic === 'boosters')]
];
for (const [label, items] of schoolLists) {
  for (const [otherLabel, otherItems] of otherLists) {
    add('life', 'easy', 'Life at Revere', schoolLife, label + ' or ' + otherLabel, [...items, ...otherItems]);
  }
}
const relatedActivities = [
  ['art, performance, media, or culture', ['arts', 'performance', 'media', 'culture']],
  ['academics, competition, or school spirit', ['academics', 'competition', 'leadership']],
  ['service, wellbeing, or school leadership', ['service', 'wellbeing', 'leadership']],
  ['games, competition, or performances', ['games', 'competition', 'performance']],
  ['school media, service, or leadership', ['media', 'service', 'leadership']],
  ['art, culture, or academic subjects', ['arts', 'culture', 'academics']],
  ['school performances, service, or wellbeing', ['performance', 'service', 'wellbeing']],
  ['games, academic subjects, or leadership', ['games', 'academics', 'leadership']]
];
for (const [theme, topics] of relatedActivities) {
  const clubs = activities.filter(f => topics.includes(f.topic));
  for (const [otherLabel, otherItems] of otherLists) {
    add('life', 'easy', 'School activities', schoolLife,
      'a Revere High activity about ' + theme + '. You can also name ' + otherLabel, [...clubs, ...otherItems]);
  }
}
for (const [label, items] of schoolLists.slice(1)) {
  for (const [addition, bonus] of [
    ['a Revere sport or a December music event', [...sports, ...events.filter(f => f.tags.includes('music'))]],
    ['a Revere sport or a community partner', [...sports, ...partners]],
    ['a Revere sport or a December community event', [...sports, ...events.filter(f => f.tags.includes('community'))]],
    ['a December event or a community partner', [...events, ...partners]],
    ['a December event or a ball sport', [...events, ...sports.filter(f => f.ball)]]
  ]) {
    add('life', 'medium', 'Clubs, sports & events', schoolLife,
      label + '. You can also name ' + addition, [...items, ...bonus]);
  }
}
for (const [labels, combo] of tuples(activityThemes, 3).map(choices => [
  choices.map(([label]) => label), new Set(choices.flatMap(([, themes]) => themes))
])) {
  add('life', 'medium', 'School activities', 'Revere High School activities · 2024–25',
    'a Revere High activity focused on ' + join(labels), activities.filter(f => combo.has(f.topic)));
}
for (const [selection, label] of [
  [[...events, ...partners, ...sports], 'a Revere High sport, a December school event, or a district community partner'],
  [[...events, ...partners, ...activities.filter(f => f.topic === 'service')], 'a Revere service club, a December school event, or a district community partner'],
  [[...events, ...sports, ...activities.filter(f => f.topic === 'performance')], 'a Revere High sport, a school performance group, or a December school event']
]) add('life', 'easy', 'Revere events and groups', schoolLife, label, selection);
const opponents = familiar(facts.filter(f => ['opponent', 'league', 'fall-opponent'].includes(f.kind)));
const knownOpponents = [
  ['a school Revere played in The Lantern’s 2025 fall recap or in December varsity basketball', ['fall-opponent', 'opponent']],
  ['a school from Revere’s Suburban League history or The Lantern’s 2025 fall sports recap', ['league', 'fall-opponent']],
  ['a school from Revere’s Suburban League history or December varsity basketball schedule', ['league', 'opponent']]
];
for (const [label, kinds] of knownOpponents) {
  add('life', 'medium', 'Revere opponents', 'Revere athletics calendars, Suburban League history, and The Lantern',
    label, opponents.filter(f => kinds.includes(f.kind)));
}
const lanternColleges = familiar(signingColleges);
for (const [wording, matches] of [
  ['an Ohio college from The Lantern’s 2026 Revere athletic signing gallery',
    lanternColleges.filter(f => !/Rochester|Slippery Rock|Gannon|Hillsdale/.test(f.name))],
  ['a Revere sport in The Lantern’s 2025 fall recap or its 2026 athletic signing gallery',
    sports.filter(f => f.roundup || /Football|Golf|Soccer|Baseball|Softball|Cross Country|Lacrosse|Track/.test(f.name))],
  ['a Revere varsity sport that uses a ball on a field or on a diamond',
    sports.filter(f => f.ball && ['field', 'diamond'].includes(f.venue))],
  ['a December school event involving music, theater, or a student club',
    events.filter(f => f.tags.includes('performance') || f.tags.includes('club'))],
  ['a Revere community partner focused on education or supporting families',
    partners.filter(f => f.topic === 'education' || f.topic === 'support')]
]) add('short', 'medium', 'Quick round', schoolLife, wording, matches);

for (const list of Object.values(pools)) list.sort((a, b) => hash(a[0]).localeCompare(hash(b[0]), 'en'));
console.log('Eligible recipes', Object.fromEntries(Object.entries(pools).map(([group, list]) => [group, list.length])));
const batches = [];
while (pools.courses.length >= 2 && pools.staff.length >= 2 && pools.life.length >= 1) {
  const batch = [];
  function take(pool, preferEasy) {
    const i = preferEasy ? pool.findIndex(row => row[6] === 'easy') : -1;
    if (pool.length) batch.push(pool.splice(i === -1 ? 0 : i, 1)[0]);
  }
  take(pools.courses, true);
  take(pools.staff, true);
  take(pools.life, true);
  take(pools.courses, false);
  take(pools.staff, false);
  if (pools.short.length && batches.length % 3 === 1) take(pools.short, false);
  take(pools.courses, false);
  if (batch.length < 7) {
    take(pools.life.length * 2 >= pools.staff.length ? pools.life : pools.staff, false);
  }
  const easy = batch.filter(row => row[6] === 'easy').length;
  if (batch.length < 7 || easy < 2) break;
  batches.push(batch);
}
if (batches.length < 14) throw new Error('Not enough distinct broad batches: ' + batches.length);
writeFileSync(output, '// Generated by scripts/build-infinite-balanced-bank.mjs in Revillion.\n' +
  'export const initialBatchCount = 7;\n' +
  'export const balancedBatches = ' + JSON.stringify(batches) + ';\n' +
  'export const balancedAnswers = ' + JSON.stringify(entries) + ';\n' +
  'export const balancedSources = ' + JSON.stringify(Object.values(sourceIndex).map(({label,url}) => ({label,url}))) + ';\n');
const { materializeBalancedBatch } = await import(pathToFileURL(resolve(dirname(output), 'infinite.js')));
const { initialBatchCount } = await import(pathToFileURL(output));
const opening = Array.from({ length: initialBatchCount }, (_, index) => materializeBalancedBatch(index)).flat();
writeFileSync(openingOutput, '// Generated by scripts/build-infinite-balanced-bank.mjs.\n' +
  'export const infiniteOpeningQuestions = ' + JSON.stringify(opening) + ';\n');
console.log('Prepared ' + opening.length + ' opening questions and ' + (batches.length - initialBatchCount) + ' broader generation batches.');
