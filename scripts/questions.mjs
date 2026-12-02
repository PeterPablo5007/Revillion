import { createHash } from 'node:crypto';
import { normalize } from '../src/match.js';

const letters = name => normalize(name).replace(/[^a-z]/g, '');
const words = name => normalize(name).split(' ');
const titleWords = name => words(name).filter(word => word !== 'the');
const any = (value, options) => options.includes(value);
const ruleExample = (guess, text) => ({ guess, text });
const sampleWords = ['Wolf', 'Cloud', 'Rocket', 'Penguin', 'Sunshine', 'Moonlight', 'Strawberry'];
const threeWordName = ruleExample('The Big Blue Boat', '“The Big Blue Boat” has 3 words when you skip “the.”');

export function questionsFrom(facts, staffDirectory) {
  const output = [];
  const seenAnswers = new Set();
  const seenPrompts = new Set();
  const gates = new Set();

  function add(group, category, difficulty, kind, filter, prompt, { min = 5, prefer = [], context, example, verifiedStaff } = {}) {
    const names = new Set();
    const answers = facts.filter(fact => fact.kind === kind && filter(fact) && !names.has(normalize(fact.name)) && names.add(normalize(fact.name)));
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
  const activity = (group, difficulty, filter, wording, min = 5, example) =>
    add(group, 'Clubs & activities', difficulty, 'activity', f => f.edition === '2024–25' && filter(f),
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
  return output;
}
