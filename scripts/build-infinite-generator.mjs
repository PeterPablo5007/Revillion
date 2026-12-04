import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { diveBank, previewBank } from '../data/bank.js';
import { infiniteBank } from '../data/infinite-bank.js';
import { normalize } from '../src/match.js';
import { asksAboutElementarySchool } from '../src/question-scope.js';
import { courseFamiliarity, highSchoolFamiliarity, isCoreCourse } from './rankings.mjs';
import { infiniteSources, signingColleges } from './infinite-questions.mjs';

const data = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const { facts, sources } = data('facts');
const staff = data('staff-directory');
const origins = { ...sources, ...infiniteSources };
const existing = [...diveBank.flat(), ...previewBank, ...infiniteBank];
const answerKey = answers => answers.map(answer => normalize(answer.name)).sort().join('|');
const prompts = new Set(existing.map(q => normalize(q.prompt)));
const answerSets = new Set(existing.map(q => answerKey(q.answers)));
const questions = [];
const entries = [];
const entryIds = new Map();
const referenceIds = new Map(Object.keys(origins).map((key, index) => [key, index]));
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 16);
const words = value => normalize(value).split(' ');

function add(group, category, context, wording, answers) {
  if (asksAboutElementarySchool(wording)) return;
  const prompt = 'Name ' + wording + '.';
  const promptKey = normalize(prompt);
  const unique = [...new Map(answers.map(a => [normalize(a.name), a])).values()];
  if (unique.length < 6 || prompts.has(promptKey)) return;
  const key = answerKey(unique);
  if (answerSets.has(key)) return;
  prompts.add(promptKey);
  answerSets.add(key);
  const sorted = unique.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'en'));
  const options = sorted.map(answer => {
    if (!entryIds.has(answer.id)) {
      entryIds.set(answer.id, entries.length);
      entries.push([answer.name, answer.aliases, isCoreCourse(answer)]);
    }
    return entryIds.get(answer.id);
  });
  const references = [...new Set(sorted.map(a => referenceIds.get(a.source)))];
  if (references.some(index => index === undefined)) throw new Error('Missing source: ' + wording);
  questions.push({ group, row: ['generated-' + hash(promptKey + '|' + key), category, context, wording, options, references] });
}

const courses = facts.filter(f => f.kind === 'course').map(f => ({ ...f, score: courseFamiliarity(f) }));
const courseContext = 'Revere High School course catalog · 2026–27';
const courseSubjects = [
  ['art', 'art'], ['business', 'business'], ['music', 'music'],
  ['English language arts', 'English'], ['math', 'math'], ['science', 'science'],
  ['social studies', 'social studies'], ['world language', 'world language'],
  ['STEM and technology education', 'technology'], ['health and physical education', 'health or gym']
];
const courseGroups = [
  ['a Revere High class', () => true],
  ...courseSubjects.map(([department, label]) => [
    (/^[aeiou]/i.test(label) ? 'an ' : 'a ') + label + ' class', f => f.department === department
  ]),
  ['a math or science class', f => ['math', 'science'].includes(f.department)],
  ['an English or social studies class', f => ['English language arts', 'social studies'].includes(f.department)],
  ['an art or technology class', f => ['art', 'STEM and technology education'].includes(f.department)],
  ['a language or social studies class', f => ['world language', 'social studies'].includes(f.department)]
];
const initials = [['A','D'], ['E','H'], ['I','M'], ['N','R'], ['S','Z'], ['A','H'], ['I','P'], ['Q','Z'], ['A','M'], ['N','Z']];
const startsBetween = (value, first, last) => {
  const initial = normalize(value)[0]?.toUpperCase();
  return initial >= first && initial <= last;
};
const levels = [
  ['a regular-level Revere High class', f => !f.ap && !f.honors && !f.ccp],
  ['an AP class at Revere High', f => f.ap], ['an honors-level Revere High class', f => f.honors],
  ['a College Credit Plus class at Revere High', f => f.ccp]
];
for (const [label, filter] of [...courseGroups, ...levels]) {
  const options = courses.filter(filter);
  for (const grade of [9, 10, 11, 12]) {
    for (const [duration, length] of [['', 0], [' for one semester', 1], [' for the whole year', 2]]) {
      const available = options.filter(f => f.grades.includes(grade) && (!length || f.semesters === length));
      const base = label + ' that ' + grade + 'th graders can take' + duration;
      add('course', 'Course pathways', courseContext, base, available);
      for (const [first,last] of initials) {
        add('course', 'Class names', courseContext, base + '. Its name must start with ' + first + ' through ' + last,
          available.filter(f => startsBetween(f.name, first, last)));
      }
    }
  }
  for (const [younger, older] of [[9, 10], [9, 11], [10, 12], [11, 12]]) {
    const both = options.filter(f => f.grades.includes(younger) && f.grades.includes(older));
    const base = label + ' open to both grade ' + younger + ' and grade ' + older;
    for (const [credit, label] of [[.5, 'half a credit'], [1, 'one credit']]) {
      const eligible = both.filter(f => f.credit === credit);
      add('course', 'Course pathways', courseContext, base + ' worth ' + label, eligible);
      for (const [first, last] of initials) {
        add('course', 'Course pathways', courseContext, base + ' worth ' + label + '. Its name must start with ' + first + ' through ' + last,
          eligible.filter(f => startsBetween(f.name, first, last)));
      }
    }
  }
  for (const [text, filter] of [
    ['worth half a credit', f => f.credit === .5], ['worth one credit', f => f.credit === 1],
    ['that has a one-word name', f => words(f.name).length === 1],
    ['that has a two-word name', f => words(f.name).length === 2]
  ]) {
    add('course', 'Course catalog', courseContext, label + ' ' + text, options.filter(filter));
  }
}

const campuses = [['High School', 'Revere High School'], ['Middle School', 'Revere Middle School'],
  ['Bath', 'Bath Elementary'], ['Richfield', 'Richfield Elementary']];
const schoolSets = [
  [['Revere'], () => true],
  ...campuses.map(([site, label]) => [[label], f => f.campuses.includes(site)]),
  ...campuses.flatMap(([site, label], i) => campuses.slice(i + 1).map(([other, otherLabel]) =>
    [[label, otherLabel], f => f.campuses.includes(site) || f.campuses.includes(other)]))
];
const jobs = [
  ['a teacher', /teacher/i], ['a staff member', /./],
  ['a custodian or grounds worker', /custodi|grounds/i],
  ['a school counselor or intervention specialist', /school counselor|intervention specialist/i],
  ['a principal or administrative assistant', /principal|administrat.*assistant/i],
  ['a music or art teacher', /(?:art|choral|music|band|orchestra|choir).*teacher|teacher.*(?:art|music|band|orchestra|choir)/i]
];
for (const [labels, atSchool] of schoolSets) {
  const school = labels.join(' or ');
  for (const [label, title] of jobs) {
    const options = staff.flatMap(person => {
      const listing = person.listings.find(f => atSchool(f) && title.test(f.role));
      if (!listing) return [];
      return [{ ...person, kind: 'staff', source: listing.source,
        score: highSchoolFamiliarity({ ...person, kind: 'staff', campuses: listing.campuses }) }];
    });
    const base = label + ' at ' + school;
    for (const [first,last] of initials) {
      add('staff', 'Staff names', 'Revere Local Schools staff directory', base + ' whose last name starts with ' + first + ' through ' + last,
        options.filter(f => startsBetween(f.surname, first, last)));
    }
    for (const length of [4, 5, 6, 7, 8]) {
      add('staff', 'Staff names', 'Revere Local Schools staff directory', base + ' with exactly ' + length + ' letters in their first name',
        options.filter(f => normalize(f.name.split(' ')[0]).replace(/[^a-z]/g, '').length === length));
    }
    for (const [first, last] of [['A', 'F'], ['G', 'M'], ['N', 'S'], ['T', 'Z']]) {
      for (const [firstSurname, lastSurname] of [['A', 'H'], ['I', 'R'], ['S', 'Z'], ['A', 'M'], ['N', 'Z']]) {
        add('staff', 'Staff names', 'Revere Local Schools staff directory',
          base + ' whose first name starts with ' + first + ' through ' + last + ' and last name starts with ' + firstSurname + ' through ' + lastSurname,
          options.filter(f => startsBetween(f.name, first, last) && startsBetween(f.surname, firstSurname, lastSurname)));
      }
    }
  }
}

const activities = facts.filter(f => f.kind === 'activity' && f.edition === '2024–25')
  .map(f => ({ ...f, score: f.familiarity }));
for (const [label, topics] of [
  ['performing arts, art, or media', ['arts','performance','media']],
  ['academics, competition, or games', ['academics','competition','games']],
  ['service, leadership, or wellbeing', ['service','leadership','wellbeing']],
  ['culture, arts, or performance', ['culture','arts','performance']],
  ['competition, leadership, or service', ['competition','leadership','service']],
  ['academics, arts, or culture', ['academics','arts','culture']],
  ['any topic', [...new Set(activities.map(f => f.topic))]]
]) {
  for (const [first,last] of initials) {
    add('activities', 'Clubs & activities', 'Revere High School activities · 2024–25',
      'a Revere High activity' + (label === 'any topic' ? '' : ' about ' + label) + ' whose name starts with ' + first + ' through ' + last + '. Skip “the”',
      activities.filter(f => topics.includes(f.topic) && startsBetween(f.name.replace(/^the /i, ''), first, last)));
  }
}
const sports = facts.filter(f => f.kind === 'sport' && f.onActivitiesList).map(f => ({ ...f, score: f.familiarity }));
const opponent = facts.filter(f => ['opponent','league','fall-opponent'].includes(f.kind)).map(f => ({ ...f, score: f.familiarity }));
for (const [first,last] of initials) {
  add('athletics', 'Revere opponents', 'Revere basketball calendar, Suburban League history, and The Lantern',
    'a school from Revere’s Suburban League history, 2025 fall sports recap, or December 2026 basketball schedule whose name starts with ' + first + ' through ' + last,
    opponent.filter(f => startsBetween(f.name, first, last)));
  add('athletics', 'Revere sports', 'Revere High School activities · 2024–25',
    'a Revere High sport whose name starts with ' + first + ' through ' + last,
    sports.filter(f => startsBetween(f.name, first, last)));
}
const lanternColleges = signingColleges.map(f => ({ ...f, score: f.familiarity }));
for (const [first,last] of initials) {
  add('athletics', 'The Lantern', 'The Lantern · May 2026',
    'a college from The Lantern’s 2026 Revere athletic signing gallery whose full name starts with ' + first + ' through ' + last,
    lanternColleges.filter(f => startsBetween(f.name, first, last)));
}

const groups = [...new Set(questions.map(q => q.group))].map(group => questions.filter(q => q.group === group)
  .sort((a,b) => hash(a.row[0]).localeCompare(hash(b.row[0]), 'en')));
const order = [0, 1, 0, 1, 2, 0, 3, 1, 0, 2, 1, 0, 1, 3];
const recipes = [];
while (groups.some(g => g.length)) {
  for (const i of order) {
    const item = groups[i]?.shift();
    if (item) recipes.push(item.row);
  }
}
if (recipes.length < 700) throw new Error('Not enough distinct expansion recipes: ' + recipes.length);
const output = process.argv[2];
if (!output) throw new Error('Pass the Worker seed output path.');
writeFileSync(output, '// Generated by scripts/build-infinite-generator.mjs in Revillion.\n' +
  'export const generationRecipes = ' + JSON.stringify(recipes) + ';\n' +
  'export const verifiedAnswers = ' + JSON.stringify(entries) + ';\n' +
  'export const generationSources = ' + JSON.stringify(Object.values(origins).map(({label,url})=>({label,url}))) + ';\n' +
  'export const starterQuestionIds = ' + JSON.stringify(infiniteBank.map(q => q.id)) + ';\n');
console.log('Prepared ' + recipes.length + ' expansion recipes from ' + entries.length + ' verified answers.');
