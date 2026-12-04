import { createHash } from 'node:crypto';
import { normalize } from '../src/match.js';
import { addInfiniteQuestions } from './infinite-questions.mjs';

const letters = name => normalize(name).replace(/[^a-z]/g, '');
const words = name => normalize(name).split(' ');
const titleWords = name => words(name).filter(word => word !== 'the');
const any = (value, options) => options.includes(value);
const ruleExample = (guess, text) => ({ guess, text });
const sampleWords = ['Wolf', 'Cloud', 'Rocket', 'Penguin', 'Sunshine', 'Moonlight', 'Strawberry'];
const threeWordName = ruleExample('The Big Blue Boat', '“The Big Blue Boat” has 3 words when you skip “the.”');

export function questionsFrom(facts, staffDirectory, { broad = false, infinite = false, secondary = false } = {}) {
  const output = [];
  const seenAnswers = new Set();
  const seenPrompts = new Set();
  const gates = new Set();

  function add(group, category, difficulty, kind, filter, prompt, { min = 5, prefer = [], context, example, verifiedStaff } = {}) {
    const names = new Set();
    const answers = facts.filter(fact => (Array.isArray(kind) ? kind.includes(fact.kind) : fact.kind === kind) &&
      filter(fact) && !names.has(normalize(fact.name)) && names.add(normalize(fact.name)));
    const answerSet = answers.map(fact => normalize(fact.name)).sort().join('|');
    const signature = [kind, group, createHash('sha256').update(answerSet).digest('hex')].join('|');
    const fingerprint = normalize(prompt);
    if (answers.length < min || seenAnswers.has(answerSet) || seenPrompts.has(fingerprint) || gates.has(signature)) return;
    seenAnswers.add(answerSet);
    seenPrompts.add(fingerprint);
    gates.add(signature);
    output.push({ group, category, difficulty, prompt, fingerprint, signature, answers, prefer, context, example, verifiedStaff });
  }

  const course = (group, category, difficulty, filter, condition, options) =>
    add(group, category, difficulty, 'course', filter, 'Name ' + condition + '.', {
      context: 'Revere High School classes · 2026–27', ...options
    });

  const departments = [
    ['art', 'art'], ['business', 'business'], ['family and consumer sciences', 'family and consumer sciences'],
    ['music', 'music'], ['health and physical education', 'health or gym'],
    ['STEM and technology education', 'STEM or tech'], ['English electives', 'optional English'],
    ['English language arts', 'English'], ['math', 'math'], ['science', 'science'],
    ['social studies', 'social studies'], ['world language', 'world language']
  ];
  for (const [key, label] of departments) {
    const inDept = f => f.department === key;
    const noun = (/^[aeiou]/i.test(label) ? 'an ' : 'a ') + label + ' class';
    const track = any(key, ['art', 'business', 'family and consumer sciences', 'music', 'health and physical education', 'STEM and technology education', 'English electives']) ? 'Electives' : 'Academics';
    course('course-department', track, 'easy', inDept, noun);
    course('course-length', track, 'medium', f => inDept(f) && f.semesters === 1, noun + ' that lasts one semester');
    course('course-length', track, 'medium', f => inDept(f) && f.semesters === 2, noun + ' that lasts the whole school year');
    course('course-access', track, 'medium', f => inDept(f) && f.grades.includes(9), noun + ' 9th graders can take');
    course('course-access', track, 'hard', f => inDept(f) && f.grades.length > 0 && f.grades.every(g => g >= 11),
      noun + ' for 11th or 12th graders only', { example: 'freshman' });
    course('course-standard', track, 'medium', f => inDept(f) && !f.honors && !f.ap && !f.ccp,
      noun + ' that is regular level (no AP, Honors, or College Credit Plus)', { example: 'freshman' });
    course('course-title', track, 'hard', f => inDept(f) && titleWords(f.name).length === 1, noun + ' with a one-word name');
    course('course-title', track, 'hard', f => inDept(f) && titleWords(f.name).length >= 3,
      noun + ' with 3 or more words in its name. Skip “the” when you count', { example: threeWordName });
  }

  for (const [tag, label] of [['ap', 'AP'], ['honors', 'Honors'], ['ccp', 'College Credit Plus']]) {
    const noun = tag === 'ccp' ? 'a ' : 'an ';
    const cat = tag === 'ap' ? 'Advanced Placement' : tag === 'honors' ? 'Honors' : 'College Credit Plus';
    const clause = noun + label + ' class';
    course('course-level', cat, 'easy', f => f[tag], clause, tag === 'ap' ? { prefer: ['AP United States History', 'AP Chemistry', 'AP Psychology', 'AP Calculus', 'AP English Language and Composition'] } : {});
    for (const [key, label] of departments) {
      course('course-level-subject', cat, 'medium', f => f[tag] && f.department === key, clause + ' in ' + label);
    }
    course('course-level-subject', cat, 'medium', f => f[tag] && !any(f.department, ['math', 'science', 'STEM and technology education']), clause + ' in a subject other than math, science, or tech', { example: 'freshman' });
    course('course-level-subject', cat, 'medium', f => f[tag] && any(f.department, ['math', 'science', 'STEM and technology education']), clause + ' in math, science, or tech', { min: 3 });
    course('course-level-subject', cat, 'medium', f => f[tag] && f.department !== 'science', clause + ' in a subject other than science');
    course('course-level-length', cat, 'hard', f => f[tag] && f.semesters === 1, clause + ' that lasts one semester');
    course('course-level-access', cat, 'hard', f => f[tag] && f.grades.includes(9), clause + ' 9th graders can take');
    course('course-level-access', cat, 'medium', f => f[tag] && f.grades.length && f.grades.every(g => g >= 11), clause + ' for 11th or 12th graders only', { example: 'freshman' });
  }

  const crossCourses = [
    ['easy', 'a music class where students perform', f => f.department === 'music' && !/Foundations|Theory/.test(f.name)],
    ['medium', 'a class about cooking, baking, or healthy eating', f =>
      f.department === 'family and consumer sciences' && /Food|Cuisine|Culinary/.test(f.name), 3],
    ['medium', 'a language class with II (2) in its name', f => f.department === 'world language' && /\bII\b/.test(f.name), 5, ruleExample('Star Language II', '“Star Language II” shows the number 2 as II.')],
    ['hard', 'a language class with “Honors” in its name', f => f.department === 'world language' && f.name.startsWith('Honors')],
    ['medium', 'a class with “design” in its name', f => words(f.name).includes('design')],
    ['medium', 'a class with “history” in its name', f => words(f.name).includes('history')],
    ['medium', 'a class with “science” in its name', f => words(f.name).includes('science')],
    ['hard', 'a class with “introduction” in its name', f => words(f.name).includes('introduction')],
    ['medium', 'a math class with “geometry” or “algebra” in its name', f => words(f.name).some(word => any(word, ['algebra', 'geometry']))],
    ['medium', 'a class with “art” or “painting” in its name', f => words(f.name).some(word => any(word, ['art', 'painting']))],
    ['hard', 'a class worth a quarter credit', f => f.credit === .25, 3, 'freshman'],
    ['hard', 'a class that lasts one semester and is worth 1 credit', f => f.semesters === 1 && f.credit === 1, 5, 'freshman'],
    ['easy', 'a class 10th graders can take that lasts all year', f => f.semesters === 2 && f.grades.includes(10)],
    ['medium', 'a class that lasts all year and is worth half a credit', f => f.semesters === 2 && f.credit === .5, 3, 'freshman'],
    ['medium', 'an optional art or music class worth half a credit', f => f.credit === .5 && any(f.department, ['art', 'music']), 5, 'freshman'],
    ['easy', 'a class 9th graders can take with “English” in its name', f => f.grades.includes(9) && words(f.name).includes('english')],
    ['hard', 'a math class with “probability” or “statistics” in its name', f => /probability|statistics/i.test(f.name), 3],
    ['medium', 'an optional English class about speaking, acting, or making media', f => f.department === 'English electives' && /speech|drama|production/i.test(f.name)],
    ['hard', 'a class whose name ends in I (1)', f => /\bI(?:\s*[:(]|$)/.test(f.name), 5, ruleExample('Kite Flying I', '“Kite Flying I” ends in I.')],
    ['hard', 'a class with level III (3) or IV (4) in its name', f => /\b(?:III|IV)\b/.test(f.name), 5, ruleExample('Kite Flying III', '“Kite Flying III” is level 3.')],
    ['medium', 'an optional class in business or the Career Academy', f => any(f.department, ['business', 'career academy'])]
  ];
  for (const [difficulty, label, filter, min, example] of crossCourses) {
    course('course-cross-catalog', 'Course catalog', difficulty, filter, label, { min, example });
  }

  const campusNames = [
    ['High School', 'Revere High School'], ['Middle School', 'Revere Middle School'],
    ['Bath', 'Bath Elementary'], ['Richfield', 'Richfield Elementary']
  ];
  const isTeacher = f => /teacher/i.test(f.role);
  const role = pattern => f => pattern.test(f.role);
  function checkStaff(group, filter) {
    return staffDirectory?.flatMap(({ listings, ...person }) => {
      const campuses = [...new Set(listings.flatMap(listing => listing.campuses))];
      if (group === 'staff-cross-campus') {
        if (!filter({ ...person, campuses })) return [];
        const [source, ...also] = new Set(listings.map(listing => listing.source));
        return [{ ...person, campuses, source, also }];
      }
      const listing = listings.find(entry => entry.role && filter({ ...person, ...entry }));
      return listing ? [{ ...person, campuses, source: listing.source }] : [];
    });
  }
  const staff = (group, category, difficulty, filter, wording, min = 5, example) =>
    add(group, category, difficulty, 'staff', filter, 'Name ' + wording + '.', {
      min, example, context: 'Revere staff directory', verifiedStaff: checkStaff(group, filter)
    });

  for (const [campus, label] of campusNames) {
    const at = f => f.campuses.includes(campus);
    staff('staff-campus', 'Teachers', 'easy', f => at(f) && isTeacher(f), 'a teacher at ' + label);
    staff('staff-campus', 'School staff', 'medium', f => at(f) && !isTeacher(f),
      'someone on staff at ' + label + '. Their job title must leave out “teacher”', 5, 'freshman');
    staff('staff-roles', 'School staff', 'medium', f => at(f) && /intervention specialist/i.test(f.role), 'an intervention specialist at ' + label + '. They help kids who need extra support', 5, 'freshman');
    staff('staff-roles', 'School staff', 'medium', f => at(f) && /custodian|custodial/i.test(f.role), 'a custodian at ' + label, 3);
    staff('staff-roles', 'School staff', 'hard', f => at(f) && /cafeteria|cook|food service/i.test(f.role), 'someone at ' + label + ' with a cafeteria or food service job title', 3);
    staff('staff-cross-campus', 'School staff', 'hard', f => at(f) && campusNames.filter(([key]) => f.campuses.includes(key)).length >= 2,
      'someone who works at ' + label + ' and another Revere school', 5, 'freshman');
    for (const count of [5, 6, 7, 8]) {
      staff('staff-surname-length', 'Name challenge', 'hard', f => at(f) && isTeacher(f) && letters(f.surname).length === count,
        'a ' + label + ' teacher with exactly ' + count + ' letters in their last name', 5, lastNameLength(count));
    }
    for (const group of ['A–F', 'G–M', 'N–S', 'T–Z']) {
      const lo = group[0].toLowerCase();
      const hi = group.at(-1).toLowerCase();
      staff('staff-surname-range', 'Name challenge', 'medium', f => at(f) && isTeacher(f) && letters(f.surname)[0] >= lo && letters(f.surname)[0] <= hi,
        'a ' + label + ' teacher whose last name starts with a letter from ' + lo.toUpperCase() + ' to ' + hi.toUpperCase());
    }
  }

  const departmentRoles = [
    ['math', /math.*teacher/i], ['science', /science.*teacher/i], ['social studies', /social studies.*teacher/i],
    ['English', /English.*teacher/i], ['language', /world language.*teacher/i],
    ['art', /\bart teacher/i], ['music', /music teacher/i], ['PE or health', /physical education.*teacher|health.*teacher/i],
    ['STEM or tech', /STEM.*teacher|technology.*teacher/i]
  ];
  for (const [label, pattern] of departmentRoles) {
    const article = /^[aeiou]/i.test(label) ? 'an ' : 'a ';
    staff('staff-subject', 'Teachers', 'easy', role(pattern), article + label + ' teacher at any Revere school');
    for (const campus of ['High School', 'Middle School']) {
      staff('staff-department-campus', 'Teachers', 'medium', f => f.campuses.includes(campus) && pattern.test(f.role),
        article + label + ' teacher at Revere ' + campus, 4);
    }
  }

  const staffRoles = [
    ['easy', /\bprincipal\b/i, 'a Revere principal or assistant principal'],
    ['easy', /school counselor/i, 'a school counselor'],
    ['medium', /applicat|tech(?:nology)? special|technology supervisor/i, 'a technology specialist or supervisor', 3],
    ['medium', /\bbus driver\b/i, 'someone with “bus driver” in their job title'],
    ['medium', /speech.+pathologist/i, 'a speech-language pathologist. They help students with speech and language', 3, 'freshman'],
    ['medium', /school resource officer/i, 'a school resource officer', 3],
    ['medium', /intervention specialist/i, 'an intervention specialist at any Revere school. They help kids who need extra support', 5, 'freshman'],
    ['medium', /educational aide|instructional assistant|instructional aide/i, 'a classroom helper with the job title educational aide or instructional assistant', 5, 'freshman'],
    ['hard', /occupational therapist|physical therapist/i, 'an occupational or physical therapist at Revere', 3, 'freshman'],
    ['hard', /(?:payroll|treasurer|accounting|finance)/i, 'a Revere staff member whose job is in payroll, treasury, accounting, or finance', 3, 'freshman'],
    ['hard', /\bdirector\b/i, 'a staff member with “director” in their job title'],
    ['hard', /\bcustodian\b/i, 'a custodian or head custodian at any Revere school'],
    ['medium', /media specialist/i, 'a school media specialist', 3]
  ];
  for (const [difficulty, pattern, wording, min, example] of staffRoles) {
    staff('staff-district-role', 'District staff', difficulty, role(pattern), wording, min, example);
  }
  for (const [grade, pattern] of [
    ['kindergarten', /kindergarten teacher/i], ['first-grade', /1st grade teacher/i],
    ['second-grade', /2nd grade teacher/i], ['third-grade', /3rd grade teacher/i], ['fourth-grade', /4th grade teacher/i],
    ['fifth-grade', /5th grade teacher/i], ['sixth-grade', /6th grade.*teacher/i], ['seventh-grade', /7th grade.*teacher/i],
    ['eighth-grade', /8th grade.*teacher/i]
  ]) {
    staff('staff-grade', 'District classrooms', 'medium', role(pattern), (grade === 'eighth-grade' ? 'an ' : 'a ') + grade + ' teacher');
  }

  function lastNameLength(count) {
    const word = sampleWords[count - 4];
    return ruleExample(word, '“' + word + '” has ' + count + ' letters.');
  }

  const vowelSamples = ['Wolf', 'Cloud', 'Ocean', 'Aviator'];
  for (const n of [4, 5, 6, 7, 8, 9, 10]) {
    staff('staff-district-surname-length', 'Name challenge', 'hard', f => isTeacher(f) && letters(f.surname).length === n,
      'a Revere teacher with exactly ' + n + ' letters in their last name', 5, lastNameLength(n));
  }
  for (const n of [1, 2, 3, 4]) {
    staff('staff-vowels', 'Name challenge', 'hard', f => isTeacher(f) && (letters(f.surname).match(/[aeiou]/g) ?? []).length === n,
      'a teacher with exactly ' + n + ' ' + (n === 1 ? 'vowel' : 'vowels') + ' in their last name. Count A, E, I, O, and U',
      5, ruleExample(vowelSamples[n - 1], '“' + vowelSamples[n - 1] + '” has ' + n + (n === 1 ? ' vowel.' : ' vowels.')));
  }
  for (const starts of ['A', 'B', 'C', 'D', 'G', 'H', 'K', 'L', 'M', 'P', 'R', 'S', 'W']) {
    staff('staff-initial', 'Name challenge', 'medium', f => isTeacher(f) && letters(f.surname).startsWith(starts.toLowerCase()),
      'a Revere teacher whose last name starts with ' + starts);
  }
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && letters(f.name)[0] === letters(f.surname)[0],
    'a Revere teacher whose first and last names start with the same letter', 5,
    ruleExample('Zoe Zebra', '“Zoe Zebra” has Z at the start of both names.'));
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && /([a-z])\1/.test(letters(f.surname)),
    'a teacher with a double letter in their last name', 5,
    ruleExample('Bubble', '“Bubble” has two Bs in a row.'));
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && /^[aeiou].*[aeiou]$/.test(letters(f.surname)),
    'a teacher whose last name starts and ends with A, E, I, O, or U', 5,
    ruleExample('Avocado', '“Avocado” starts with A and ends with O.'));
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && ['son', 'sen'].some(end => letters(f.surname).endsWith(end)),
    'a teacher whose last name ends in “son” or “sen”');
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && letters(f.name.split(' ')[0]).length === letters(f.surname).length,
    'a teacher whose first and last names have the same number of letters', 5,
    ruleExample('Luna Wolf', '“Luna” and “Wolf” each have 4 letters.'));

  const activityContext = 'Revere High School activities · 2024–25';
  const activity = (group, difficulty, filter, wording, min = 5, example, category = 'Clubs & activities') =>
    add(group, category, difficulty, 'activity', f => f.edition === '2024–25' && filter(f),
      'Name ' + wording + '.', { min, example, context: activityContext });
  activity('clubs-overview', 'easy', () => true, 'a school club or activity besides varsity sports');
  for (const [topics, name, min, example] of [
    [['leadership'], 'a Revere High group that helps lead the school or represents a grade', 5, 'freshman'],
    [['service'], 'a group that helps people or speaks up for a cause', 5, 'freshman'],
    [['wellbeing'], 'a group that helps students feel welcome, supported, or healthy', 4, 'freshman'],
    [['arts', 'performance'], 'a group or activity about art, theater, or music', 5],
    [['academics', 'competition'], 'a group that studies a school subject or competes in one', 5],
    [['media'], 'a group that writes, publishes, or makes media for school', 4],
    [['culture'], 'a group about a language, a culture, or a shared identity', 4, 'freshman'],
    [['performance'], 'a music or theatre group', 4]
  ]) {
    activity('clubs-topics', 'medium', f => topics.includes(f.topic), name, min, example);
  }
  activity('clubs-courses', 'medium', f => f.catalogEquivalent, 'a group or school publication that also has a Revere class in 2026–27', 5, 'freshman');
  activity('clubs-words', 'easy', f => words(f.name).includes('club'), 'an activity with “club” in its name');
  activity('clubs-words', 'hard', f => !words(f.name).includes('club') && f.topic !== 'performance', 'an activity with no performances and no “club” in its name', 5, 'freshman');
  activity('clubs-words', 'medium', f => titleWords(f.name).length === 2, 'an activity with exactly 2 words in its name. Skip “the”', 5, ruleExample('The Moon Crew', '“The Moon Crew” has 2 words when you skip “the.”'));
  activity('clubs-words', 'medium', f => titleWords(f.name).length >= 4, 'an activity with 4 or more words in its name. Skip “the”', 5, ruleExample('The Rocket Art Maker Team', '“The Rocket Art Maker Team” has 4 words when you skip “the.”'));
  activity('clubs-words', 'medium', f => words(f.name).some(w => any(w, ['national', 'society', 'revere'])), 'an activity with “national,” “society,” or “Revere” in its name');
  activity('clubs-letters', 'medium', f => /^[aeiou]/.test(titleWords(f.name)[0]), 'an activity whose name starts with A, E, I, O, or U. Skip “the”', 5, ruleExample('The Oak Crew', '“The Oak Crew” starts with O when you skip “the.”'));
  activity('clubs-letters', 'hard', f => /^[m-p]/.test(titleWords(f.name)[0]), 'an activity whose name starts with M, N, O, or P. Skip “the”', 5, ruleExample('The Moon Crew', '“The Moon Crew” starts with M when you skip “the.”'));
  activity('clubs-letters', 'medium', f => /^[r-s]/.test(titleWords(f.name)[0]), 'an activity whose name starts with R or S. Skip “the”', 5, ruleExample('The Space Crew', '“The Space Crew” starts with S when you skip “the.”'));
  add('clubs-historical', 'Clubs & activities', 'easy', 'activity', f => f.edition === '2026–27' && f.campus !== 'independent',
    'Name a student club that Revere Schools or the Lantern shared news about in fall 2026.');

  const sport = (group, difficulty, filter, wording, min = 5, example) =>
    add(group, 'Athletics', difficulty, 'sport', filter, 'Name ' + wording + '.', {
      min, example, context: group === 'athletics-calendar' ? 'The Lantern’s sports roundup · Fall 2025' : activityContext
    });
  sport('athletics-list', 'easy', f => f.onActivitiesList, 'a sport Revere High offered');
  sport('athletics-play', 'medium', f => !f.ball, 'a Revere High sport played without a ball');
  sport('athletics-play', 'easy', f => f.ball, 'a Revere High sport that uses a ball');
  sport('athletics-play', 'medium', f => any(f.venue, ['court', 'field', 'diamond']), 'a Revere High sport played on a court, field, or baseball diamond');
  sport('athletics-calendar', 'easy', f => f.roundup, 'a Revere sport the Lantern covered in its fall roundup');
  sport('athletics-calendar', 'hard', f => f.roundup && f.ball, 'a Revere sport with a ball from the Lantern’s fall roundup');
  sport('athletics-teams', 'medium', f => f.boys && f.girls, 'a Revere High sport with a boys’ team and a girls’ team');
  sport('athletics-teams', 'medium', f => f.girls && f.ball, 'a Revere High girls’ sport that uses a ball');
  sport('athletics-teams', 'medium', f => f.boys && f.ball, 'a Revere High boys’ sport that uses a ball');
  sport('athletics-name', 'hard', f => letters(f.name).length >= 10, 'a Revere High sport with 10 or more letters in its name. Count letters only', 5, ruleExample('Rocket Racing', '“Rocket Racing” has 12 letters.'));

  sport('athletics-equipment', 'medium', f => any(f.name, ['Baseball', 'Softball', 'Golf', 'Lacrosse']),
    'a Revere High sport that uses a bat, golf club, or lacrosse stick', 4);
  sport('athletics-equipment', 'medium', f => any(f.name, ['Cross Country', 'Track & Field', 'Swimming']),
    'a Revere High sport where athletes race', 3);

  for (const [difficulty, pattern, phrase, min] of [
    ['easy', /./, 'a sports coach at Revere High', 5],
    ['medium', /boys/i, 'a coach of a Revere High boys’ team', 5],
    ['medium', /girls/i, 'a coach of a Revere High girls’ team', 5],
    ['medium', /basketball|tennis|volleyball/i, 'a Revere High coach for a sport played on a court', 5],
    ['hard', /soccer|football|lacrosse|baseball|softball/i, 'a Revere High coach for a sport played on a field or baseball diamond', 5],
    ['medium', /cross country|golf|tennis/i, 'a coach of cross country, golf, or tennis', 5],
    ['medium', /cross country|track/i, 'a coach of track or cross country', 3],
    ['hard', /cross country|track|wrestling|swim|cheerleading/i, 'a Revere High coach for a sport played without a ball', 5]
  ]) {
    add('coaches', 'Coaches', difficulty, 'coach', f => pattern.test(f.team),
      'Name ' + phrase + '.', { min, context: activityContext });
  }

  const district = (group, category, difficulty, kind, filter, prompt, min = 5, example) =>
    add(group, category, difficulty, kind, filter, prompt, { min, example });
  district('district-schools', 'District life', 'easy', 'school', () => true, 'Name one of the four Revere schools.', 4);
  district('district-schools', 'District life', 'medium', 'school', f => f.level === 'elementary', 'Name one of Revere’s elementary schools.', 2);
  district('district-geography', 'District life', 'medium', 'road', () => true, 'Name a road in a Revere school’s street address.', 4);
  district('district-geography', 'District history', 'medium', 'place', () => true, 'Name a town or city mentioned at the start of Revere’s school history.', 4);
  district('district-geography', 'District history', 'easy', 'place', f => any(f.name, ['Bath', 'Richfield']), 'Name one of the two towns that joined to start Revere Local Schools.', 2);
  district('district-vision', 'District life', 'medium', 'vision', () => true, 'Name one of the six skills in Revere’s Vision of a Minuteman.', 5, 'freshman');
  district('district-vision', 'District life', 'hard', 'vision', f => titleWords(f.name).length >= 3, 'Name a skill in Revere’s Vision of a Minuteman with 3 or more words. Skip the & sign.', 4, ruleExample('Sun & Moon Shine', '“Sun & Moon Shine” has 3 words when you skip &.'));
  district('district-partners', 'District life', 'easy', 'partner', () => true, 'Name a group on Revere Schools’ partner list.');
  district('district-partners', 'District life', 'medium', 'partner', f => ['education', 'boosters'].includes(f.topic), 'Name a Revere school partner that helps with learning, art, or sports.');
  district('district-partners', 'District life', 'hard', 'partner', f => ['support', 'safety'].includes(f.topic), 'Name a Revere school partner that helps the community or keeps schools safe.', 5, 'freshman');
  district('district-partners', 'District life', 'medium', 'partner', f => words(f.name).includes('revere'), 'Name a Revere school partner with “Revere” in its name.');
  district('district-partners', 'District life', 'hard', 'partner', f => !words(f.name).includes('revere'), 'Name a Revere school partner with a name that leaves out “Revere.”');

  district('revere-opponents', 'Revere opponents', 'easy', 'opponent', f => any('boys', f.tags) || any('girls', f.tags),
    'Name a school on Revere’s basketball schedule for December 2026.');
  district('revere-opponents', 'Revere opponents', 'medium', 'opponent', f => f.tags.includes('boys'),
    'Name a school on Revere’s December 2026 boys’ varsity basketball schedule.');
  district('revere-opponents', 'Revere opponents', 'medium', 'opponent', f => f.tags.includes('girls'),
    'Name a school on Revere’s December 2026 girls’ varsity basketball schedule.', 4);
  district('revere-opponents', 'Revere opponents', 'hard', 'opponent', f => f.tags.includes('away') && (f.tags.includes('boys') || f.tags.includes('girls')),
    'Name a school Revere was set to visit for a varsity basketball game in December 2026.');
  district('fall-opponents', 'Revere opponents', 'medium', 'fall-opponent', f => f.sports.some(sport => sport !== 'tennis'),
    'Name a school Revere played in football, boys’ soccer, or volleyball in the Lantern’s fall 2025 recap.');
  district('fall-opponents', 'Revere opponents', 'hard', 'fall-opponent', f => f.playoffs,
    'Name a school Revere played after the regular season in the Lantern’s fall 2025 recap.');
  district('league-history', 'District history', 'medium', 'league', f => f.period === 'founding',
    'Name a school that helped start the Suburban League in 1949.');
  district('league-history', 'District history', 'hard', 'league', f => f.period === '1958',
    'Name another school that joined the Suburban League in 1958, the same year as Revere.', 3);
  district('league-history', 'District history', 'hard', 'league', f => f.period === 'later',
    'Name a school that joined the Suburban League after Revere. Revere joined in 1958.');
  district('district-events', 'School events', 'easy', 'event', () => true,
    'Name a club meeting, concert, or community event on a Revere school calendar for December 2026.');
  district('district-events', 'School events', 'medium', 'event', f => f.tags.includes('performance'),
    'Name a school show or tryout listed on a Revere calendar for December 2026.');
  district('district-events', 'School events', 'medium', 'event', f => any(f.campus, ['bath', 'richfield']),
    'Name a PTA event, tryout, or fundraiser at a Revere elementary school from its December 2026 calendar.');
  district('district-events', 'School events', 'medium', 'event', f => f.campus === 'middle',
    'Name a concert, club meeting, or community event on Revere Middle School’s December 2026 calendar.');
  district('district-events', 'School events', 'hard', 'event', f => f.tags.includes('community'),
    'Name a community event or PTA meeting on a Revere school calendar for December 2026.');
  district('math-events', 'School events', 'hard', 'contest', () => true,
    'Name a math contest listed on Revere’s Mu Alpha Theta practice page.');
  district('hall-of-fame', 'Athletic history', 'medium', 'hall', () => true,
    'Name a sport honored in Revere’s 2026 Athletic Hall of Fame.');
  district('archive-sports', 'Athletic history', 'easy', 'archive-sport', () => true,
    'Name a sport that has its own section in Revere’s Suburban League history.');
  district('archive-sports', 'Athletic history', 'medium', 'archive-sport', f => f.both,
    'Name a sport Revere’s Suburban League history lists for both boys and girls.');
  if (infinite) addInfiniteQuestions({ add, course, staff, activity });
  if (!broad) return output;

  const startingBetween = (name, low, high) => {
    const first = letters(name)[0];
    return first >= low && first <= high;
  };
  const teachingAt = (fact, campus) => isTeacher(fact) && fact.campuses.includes(campus);
  if (secondary) {
    const secondaryCampuses = ['High School', 'Middle School'];
    const inSecondarySchool = f => secondaryCampuses.some(campus => f.campuses.includes(campus));
    const staffRoles = [
      ['a teacher or classroom aide', /teacher|aide|teaching assistant/i],
      ['a teacher or intervention specialist', /teacher|intervention specialist/i],
      ['a teacher or principal', /teacher|principal/i],
      ['a teacher or school counselor', /teacher|school counselor/i],
      ['a teacher or school secretary', /teacher|secretary/i],
      ['a school counselor, intervention specialist, or classroom aide', /school counselor|intervention specialist|aide|teaching assistant/i],
      ['someone who works in a school office or cafeteria', /secretary|administrative assistant|principal|cafeteria|food service|cook/i],
      ['a custodian, bus driver, or food service worker', /custodi|bus driver|cafeteria|food service|cook/i]
    ];
    for (const [label, titles] of staffRoles) {
      staff('staff-secondary', 'District staff', 'easy', role(titles), label + ' at a Revere school');
      staff('staff-secondary', 'Middle and high school staff', 'easy', f => inSecondarySchool(f) && titles.test(f.role),
        label + ' at Revere Middle or High School');
    }
    const campusScopes = [
      ['Revere teacher', 'District teachers', isTeacher],
      ['Revere staff member', 'District staff', () => true],
      ['Revere High School teacher', 'High school teachers', f => teachingAt(f, 'High School')],
      ['Revere Middle School teacher', 'Middle school teachers', f => teachingAt(f, 'Middle School')],
      ['teacher at Revere Middle or High School', 'Middle and high school teachers',
        f => secondaryCampuses.some(campus => teachingAt(f, campus))],
      ['staff member at Revere Middle or High School', 'Middle and high school staff',
        inSecondarySchool]
    ];
    for (const [label, category, atSchool] of campusScopes) {
      staff('staff-secondary', category, 'easy', atSchool, 'a ' + label);
      for (const [low, high] of [['a', 'm'], ['n', 'z'], ['a', 'h'], ['i', 'r'], ['s', 'z']]) {
        const range = low.toUpperCase() + ' through ' + high.toUpperCase();
        staff('staff-secondary', category, 'medium', f => atSchool(f) && startingBetween(f.name, low, high),
          'a ' + label + ' whose first name starts with ' + range);
        staff('staff-secondary', category, 'medium', f => atSchool(f) && startingBetween(f.surname, low, high),
          'a ' + label + ' whose last name starts with ' + range);
      }
      for (const [low, high] of [[3, 5], [6, 8], [7, 12]]) {
        staff('staff-secondary', category, 'hard', f => atSchool(f) &&
          letters(f.surname).length >= low && letters(f.surname).length <= high,
        'a ' + label + ' with ' + low + ' to ' + high + ' letters in their last name', 5, 'freshman');
      }
      for (const cutoff of [5, 6, 7]) {
        staff('staff-secondary', category, 'hard', f => atSchool(f) && letters(f.name.split(' ')[0]).length >= cutoff,
          'a ' + label + ' with at least ' + cutoff + ' letters in their first name', 5, 'freshman');
      }
    }
  }
  for (const [i, [campus, label]] of campusNames.entries()) {
    for (const [other, otherLabel] of campusNames.slice(i + 1)) {
      staff('staff-paired-schools', 'Teachers', 'easy',
        f => teachingAt(f, campus) || teachingAt(f, other),
        'a teacher at either ' + label + ' or ' + otherLabel);
      staff('staff-paired-support', 'School staff', 'medium',
        f => !isTeacher(f) && (f.campuses.includes(campus) || f.campuses.includes(other)),
        'someone on staff at ' + label + ' or ' + otherLabel + ' whose job title leaves out “teacher”', 5, 'freshman');
      for (const [low, high] of [['a', 'm'], ['n', 'z']]) {
        staff('staff-paired-initials', 'Teacher names', 'medium',
          f => (teachingAt(f, campus) || teachingAt(f, other)) && startingBetween(f.surname, low, high),
          'a teacher at ' + label + ' or ' + otherLabel + ' whose last name starts with ' + low.toUpperCase() + ' through ' + high.toUpperCase());
      }
      for (const [low, high] of [[4, 6], [7, 10]]) {
        staff('staff-paired-name-length', 'Teacher names', 'hard',
          f => (teachingAt(f, campus) || teachingAt(f, other)) && letters(f.surname).length >= low && letters(f.surname).length <= high,
          'a teacher at ' + label + ' or ' + otherLabel + ' with ' + low + ' to ' + high + ' letters in their last name', 5, 'freshman');
      }
    }
    for (const [low, high] of [['a', 'm'], ['n', 'z'], ['a', 'h'], ['i', 'r'], ['s', 'z']]) {
      staff('staff-school-initials', 'Teacher names', 'medium',
        f => teachingAt(f, campus) && startingBetween(f.surname, low, high),
        'a ' + label + ' teacher whose last name starts with ' + low.toUpperCase() + ' through ' + high.toUpperCase());
    }
    for (const [low, high] of [[4, 6], [7, 10]]) {
      staff('staff-school-name-length', 'Teacher names', 'hard',
        f => teachingAt(f, campus) && letters(f.surname).length >= low && letters(f.surname).length <= high,
        'a ' + label + ' teacher with ' + low + ' to ' + high + ' letters in their last name', 5, 'freshman');
    }
  }
  for (const [omitted] of campusNames) {
    const elsewhere = f => campusNames.some(([school]) => school !== omitted && f.campuses.includes(school));
    const listedSchools = campusNames.filter(([campus]) => campus !== omitted).map(([, label]) => label);
    const schools = listedSchools.slice(0, -1).join(', ') + ', or ' + listedSchools.at(-1);
    staff('staff-three-schools', 'Teachers', 'easy', f => isTeacher(f) && elsewhere(f), 'a teacher at ' + schools);
    staff('staff-three-support', 'School staff', 'medium', f => !isTeacher(f) && elsewhere(f),
      'someone on staff at ' + schools + ' whose job title leaves out “teacher”', 5, 'freshman');
  }
  for (const [lo, hi] of [[1, 2], [2, 3], [3, 4], [4, 5], [6, 7], [7, 8], [1, 3], [3, 5], [6, 8],
    [1, 4], [2, 5], [1, 5]]) {
    const gradeTitle = new RegExp('(?:' + Array.from({ length: hi - lo + 1 }, (_, i) => (i + lo) + '(?:st|nd|rd|th)').join('|') + ') grade.*teacher', 'i');
    const grades = lo + (hi - lo === 1 ? ' or ' : ' through ') + hi;
    staff('staff-grade-range', 'District classrooms', 'easy', role(gradeTitle),
      'a Revere teacher who teaches grade ' + grades);
  }
  staff('staff-grade-range', 'District classrooms', 'easy', role(/kindergarten teacher|1st grade.*teacher/i),
    'a kindergarten or first-grade teacher');
  staff('staff-grade-range', 'District classrooms', 'easy', role(/kindergarten teacher|[12](?:st|nd) grade.*teacher/i),
    'a kindergarten, first-grade, or second-grade teacher');
  staff('staff-grade-range', 'District classrooms', 'easy', role(/kindergarten teacher|[1-3](?:st|nd|rd) grade.*teacher/i),
    'a Revere teacher who teaches kindergarten through third grade');
  for (const [low, high] of [['a', 'c'], ['d', 'f'], ['g', 'i'], ['j', 'l'], ['m', 'o'], ['p', 'r'],
    ['s', 'v'], ['w', 'z'], ['a', 'f'], ['g', 'm'], ['n', 's'], ['t', 'z']]) {
    staff('staff-wide-initials', 'Name challenge', 'medium',
      f => isTeacher(f) && startingBetween(f.surname, low, high),
      'a Revere teacher whose last name starts with ' + low.toUpperCase() + ' through ' + high.toUpperCase());
  }
  for (const [low, high] of [[4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [4, 6], [8, 12]]) {
    staff('staff-wide-name-length', 'Name challenge', 'hard',
      f => isTeacher(f) && letters(f.surname).length >= low && letters(f.surname).length <= high,
      'a teacher with ' + low + ' to ' + high + ' letters in their last name', 5, 'freshman');
  }
  for (const [count, inclusive] of [[6, false], [7, true], [6, true], [8, true]]) {
    staff('staff-wide-length-limit', 'Name challenge', 'hard',
      f => isTeacher(f) && (inclusive ? letters(f.surname).length >= count : letters(f.surname).length < count),
      'a Revere teacher with ' + (inclusive ? 'at least ' : 'fewer than ') + count + ' letters in their last name',
      5, 'freshman');
  }
  for (const [pattern, wording] of [
    [/(?:secretary|assistant.*(?:office|administrat)|administrat.*assistant)/i, 'a Revere secretary or administrative assistant'],
    [/bus driver|cafeteria|cook|food service/i, 'a Revere bus driver or someone with a food service job title'],
    [/custodian|maintenance|grounds/i, 'someone at Revere whose title includes custodian, maintenance, or grounds'],
    [/intervention specialist|school counselor|psychologist/i, 'a Revere intervention specialist, school counselor, or school psychologist'],
    [/school counselor|psychologist|therapist|pathologist/i, 'a Revere counselor, psychologist, therapist, or speech pathologist'],
    [/principal|director|coordinator/i, 'a Revere principal, director, or coordinator'],
    [/aide|instructional assistant|intervention assistant/i, 'someone with aide or instructional assistant in their job title'],
    [/bus driver|custodian/i, 'a Revere bus driver or custodian']
  ]) {
    staff('staff-job-families', 'District staff', 'medium', role(pattern), wording, 5, 'freshman');
  }

  const subjectGroups = [
    [['English language arts', 'social studies'], 'English or social studies'],
    [['math', 'science'], 'math or science'],
    [['art', 'music'], 'art or music'],
    [['business', 'STEM and technology education', 'career academy'], 'business, tech, or the Career Academy'],
    [['science', 'health and physical education'], 'science, health, or gym'],
    [['English language arts', 'world language'], 'English or world language'],
    [['math', 'business', 'STEM and technology education'], 'math, business, or tech'],
    [['art', 'English electives', 'music'], 'art, optional English, or music'],
    [['social studies', 'world language'], 'social studies or world language'],
    [['art', 'family and consumer sciences', 'STEM and technology education'], 'art, family and consumer sciences, or tech'],
    [['math', 'science', 'English language arts'], 'English, math, or science'],
    [['business', 'family and consumer sciences', 'health and physical education'], 'business, family and consumer sciences, health, or gym'],
    [['English language arts', 'social studies', 'world language'], 'English, social studies, or world language'],
    [['math', 'science', 'STEM and technology education'], 'math, science, or tech'],
    [['art', 'music', 'health and physical education'], 'art, music, health, or gym'],
    [['math', 'science', 'business', 'STEM and technology education'], 'math, science, business, or tech'],
    [['science', 'social studies', 'English language arts'], 'science, social studies, or English']
  ];
  const regular = f => !(f.ap || f.ccp || f.honors);
  for (const [subjects, label] of subjectGroups) {
    const inSubjects = f => subjects.includes(f.department);
    course('course-paired-subjects', 'Course subjects', 'easy', inSubjects, 'a class in ' + label);
    course('course-regular-subjects', 'Regular classes', 'medium', f => inSubjects(f) && regular(f),
      'a regular-level class in ' + label + '. No AP, Honors, or College Credit Plus', { example: 'freshman' });
    course('course-paired-length', 'Course length', 'medium', f => inSubjects(f) && f.semesters === 2,
      'a full-year class in ' + label);
    course('course-younger-subjects', 'Course pathways', 'medium', f => inSubjects(f) && f.grades.includes(9),
      'a class in ' + label + ' that ninth graders can take');
    course('course-older-subjects', 'Course pathways', 'medium', f => inSubjects(f) && f.grades.includes(11),
      'a class in ' + label + ' that eleventh graders can take');
    course('course-paired-name', 'Class names', 'hard', f => inSubjects(f) && titleWords(f.name).length >= 2,
      'a class in ' + label + ' with two or more words in its name. Skip “the”', { example: 'freshman' });
  }
  for (const grade of [9, 10, 11, 12]) {
    const atGrade = f => f.grades.includes(grade);
    course('course-grade-semester', 'Course length', 'medium', f => atGrade(f) && f.semesters === 1,
      'a one-semester class that grade ' + grade + ' can take');
    course('course-grade-regular', 'Regular classes', 'easy', f => atGrade(f) && regular(f),
      'a regular-level class that grade ' + grade + ' can take. No AP, Honors, or College Credit Plus', { example: 'freshman' });
    course('course-grade-names', 'Class names', 'hard', f => atGrade(f) && titleWords(f.name).length >= 3,
      'a class grade ' + grade + ' can take that has three or more words in its name. Skip “the”', { example: 'freshman' });
    course('course-grade-first', 'Class names', 'hard', f => atGrade(f) && /^[a-m]/.test(letters(f.name)),
      'a class grade ' + grade + ' can take whose name starts with A through M');
    course('course-grade-first', 'Class names', 'hard', f => atGrade(f) && /^[n-z]/.test(letters(f.name)),
      'a class grade ' + grade + ' can take whose name starts with N through Z');
    course('course-grade-names', 'Class names', 'hard', f => atGrade(f) && titleWords(f.name).length === 2,
      'a class grade ' + grade + ' can take that has exactly two words in its name. Skip “the”', { example: 'freshman' });
    course('course-grade-credit', 'Course length', 'medium', f => atGrade(f) && f.credit === .5,
      'a half-credit class that grade ' + grade + ' can take');
  }
  for (const [low, high] of [[9, 10], [10, 11], [11, 12], [9, 12]]) {
    const both = f => f.grades.includes(low) && f.grades.includes(high);
    course('course-shared-grades', 'Course pathways', 'medium', both, 'a class open to both grade ' + low + ' and grade ' + high);
    course('course-shared-length', 'Course length', 'medium', f => both(f) && f.semesters === 1,
      'a one-semester class open to both grade ' + low + ' and grade ' + high);
    course('course-shared-subjects', 'Regular classes', 'medium', f => both(f) && regular(f),
      'a regular-level class open to both grade ' + low + ' and grade ' + high + '. No AP, Honors, or College Credit Plus',
      { example: 'freshman' });
  }
  for (const [lo, hi] of [['a', 'f'], ['g', 'm'], ['n', 's'], ['t', 'z'], ['a', 'm'], ['n', 'z']]) {
    course('course-alphabet', 'Class names', 'medium', f => startingBetween(f.name, lo, hi),
      'a class whose name starts with ' + lo.toUpperCase() + ' through ' + hi.toUpperCase());
  }
  course('course-credit-wide', 'Course length', 'easy', f => f.credit === .5, 'a class worth half a credit');
  course('course-credit-wide', 'Course length', 'easy', f => f.credit === 1, 'a class worth one credit');
  course('course-credit-wide', 'Course length', 'easy', f => f.semesters === 1, 'a class that lasts one semester');
  course('course-credit-wide', 'Course length', 'easy', f => f.semesters === 2, 'a class that lasts the whole school year');

  for (const [topics, wording] of [
    [['leadership', 'service', 'wellbeing'], 'a club about leadership, service, or student support'],
    [['academics', 'competition', 'games', 'media'], 'a club about school subjects, competition, games, or media'],
    [['culture', 'arts', 'performance', 'media'], 'an activity about culture, art, music, theatre, or media'],
    [['leadership', 'academics', 'competition'], 'a group about student leadership, a school subject, or academic competition'],
    [['service', 'wellbeing', 'culture'], 'a group about helping people, student wellbeing, or shared culture'],
    [['leadership', 'service', 'wellbeing', 'media'], 'a club about leading, volunteering, wellbeing, or media'],
    [['arts', 'performance', 'games', 'recreation', 'culture'], 'a group about art, performances, games, recreation, or culture'],
    [['culture', 'academics', 'competition', 'media'], 'a group about culture, a school subject, competition, or media'],
    [['leadership', 'culture', 'service'], 'a group about leadership, culture, or community service'],
    [['wellbeing', 'games', 'academics', 'competition'], 'a group about wellbeing, games, academics, or competition']
  ]) {
    activity('clubs-broad-topics', 'medium', f => topics.includes(f.topic), wording, 15, 'freshman');
  }
  for (const [low, high] of [['a', 'h'], ['i', 'r'], ['a', 'm'], ['n', 'z'], ['a', 'p'], ['i', 'z']]) {
    activity('clubs-wide-initials', 'medium', f => startingBetween(titleWords(f.name)[0], low, high),
      'a Revere activity whose name starts with ' + low.toUpperCase() + ' through ' + high.toUpperCase() + '. Skip “the”', 15, 'freshman', 'Club names');
  }
  for (const [lo, hi] of [[1, 2], [2, 3], [1, 3], [3, Infinity], [2, Infinity]]) {
    activity('clubs-wide-length', 'hard', f => titleWords(f.name).length >= lo && titleWords(f.name).length <= hi,
      (hi === Infinity ? 'a Revere activity with at least ' + lo + ' words' : 'a Revere activity with ' + lo + ' to ' + hi + ' words') +
      ' in its name. Skip “the”', 15, 'freshman', 'Club names');
  }
  const clubList = f => f.kind === 'activity' && f.edition === '2024–25';
  const sportsList = f => f.kind === 'sport' && f.onActivitiesList;
  const broadTrivia = (group, category, difficulty, kinds, filter, prompt, context) =>
    add(group, category, difficulty, kinds, filter, prompt, { min: 15, context });
  broadTrivia('sports-roundup', 'Athletics', 'easy', ['sport', 'fall-opponent'],
    f => f.kind === 'fall-opponent' || f.roundup,
    'Name a sport or an opposing school in The Lantern’s fall sports roundup.', 'The Lantern’s sports roundup · Fall 2025');
  broadTrivia('athletics-school-opponents', 'Revere opponents', 'medium', ['opponent', 'fall-opponent'],
    f => f.kind === 'fall-opponent' || f.tags.includes('boys') || f.tags.includes('girls'),
    'Name a school Revere played in the fall 2025 sports recap or was set to play in varsity basketball in December 2026.',
    'The Lantern’s fall recap and Revere’s basketball calendar');
  broadTrivia('league-overview', 'District history', 'hard', 'league', () => true,
    'Name a school listed in Revere’s Suburban League history.', 'Revere’s Suburban League history');
  broadTrivia('sports-and-coaches', 'Athletics', 'easy', ['sport', 'coach'], f => f.kind === 'coach' || sportsList(f),
    'Name a Revere High sport or one of its coaches on the 2024–25 activities list.', activityContext);
  broadTrivia('sports-and-coaches', 'Athletics', 'medium', ['sport', 'coach'],
    f => f.kind === 'sport' ? sportsList(f) && f.ball : /football|soccer|baseball|basketball|golf|lacrosse|tennis|volley|softball/i.test(f.team),
    'Name a sport Revere High played with a ball or a listed coach of one of those sports.', activityContext);
  broadTrivia('sports-and-coaches', 'Athletics', 'medium', ['sport', 'coach'],
    f => f.kind === 'sport' ? sportsList(f) && f.boys : /boys/i.test(f.team),
    'Name a sport with a Revere High boys’ team or a listed coach of one of those teams.', activityContext);
  broadTrivia('sports-and-coaches', 'Athletics', 'medium', ['sport', 'coach'],
    f => f.kind === 'sport' ? sportsList(f) && f.girls : /girls/i.test(f.team),
    'Name a sport with a Revere High girls’ team or a listed coach of one of those teams.', activityContext);
  broadTrivia('sports-and-competition', 'Athletics', 'medium', ['sport', 'activity'],
    f => sportsList(f) || clubList(f) && f.topic === 'competition',
    'Name a Revere High sport or a club that competes in another activity.', activityContext);
  broadTrivia('sports-and-arts', 'Athletics', 'medium', ['sport', 'activity'],
    f => sportsList(f) || clubList(f) && ['arts', 'performance'].includes(f.topic),
    'Name a Revere High sport or an art, music, or theatre group.', activityContext);
  broadTrivia('clubs-and-partners', 'District life', 'easy', ['activity', 'partner'], f => f.kind === 'partner' || clubList(f),
    'Name a club on Revere High’s activities list or a group on the district’s partner list.', 'Revere activities and community partners');
  broadTrivia('clubs-and-events', 'School events', 'easy', ['activity', 'event'], f => f.kind === 'event' || clubList(f),
    'Name a Revere High club or an event on a Revere school’s December 2026 calendar.', 'Revere activities and school calendars');
  broadTrivia('leaders-and-partners', 'District life', 'medium', ['activity', 'partner'],
    f => f.kind === 'partner' || clubList(f) && ['leadership', 'service'].includes(f.topic),
    'Name a Revere High leadership or service group, or a group on the district’s partner list.', 'Revere activities and community partners');
  broadTrivia('school-concerts-and-groups', 'School events', 'medium', ['activity', 'event'],
    f => f.kind === 'event' ? f.tags.includes('performance') : clubList(f) && ['arts', 'performance', 'media', 'culture'].includes(f.topic),
    'Name a December 2026 school performance or a Revere High group about art, performance, media, or culture.',
    'Revere activities and December school calendars');
  broadTrivia('school-community', 'School events', 'medium', ['event', 'partner'], () => true,
    'Name an event on a Revere school’s December 2026 calendar or a group on the district’s partner list.',
    'Revere school calendars and community partners');
  broadTrivia('opponents-and-league', 'Revere opponents', 'medium', ['league', 'opponent'],
    f => f.kind === 'league' || f.tags.includes('boys') || f.tags.includes('girls'),
    'Name a school in Revere’s Suburban League history or on its December 2026 varsity basketball schedule.',
    'Revere’s league history and basketball calendar');
  broadTrivia('opponents-and-league', 'Revere opponents', 'hard', ['league', 'fall-opponent'], () => true,
    'Name a school in Revere’s Suburban League history or one it played in The Lantern’s fall 2025 roundup.',
    'Revere’s league history and The Lantern’s fall sports roundup');
  return output;
}
