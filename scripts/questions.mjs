import { createHash } from 'node:crypto';
import { normalize } from '../src/match.js';

const letters = name => normalize(name).replace(/[^a-z]/g, '');
const words = name => normalize(name).split(' ');
const titleWords = name => words(name).filter(word => word !== 'the');
const any = (value, options) => options.includes(value);

export function questionsFrom(facts) {
  const output = [];
  const seenAnswers = new Set();
  const seenPrompts = new Set();
  const gates = new Set();

  function add(group, category, difficulty, kind, filter, prompt, { min = 5, prefer = [] } = {}) {
    const names = new Set();
    const answers = facts.filter(fact => fact.kind === kind && filter(fact) && !names.has(normalize(fact.name)) && names.add(normalize(fact.name)));
    const answerSet = answers.map(fact => normalize(fact.name)).sort().join('|');
    const signature = [kind, group, createHash('sha256').update(answerSet).digest('hex')].join('|');
    const fingerprint = normalize(prompt);
    if (answers.length < min || seenAnswers.has(answerSet) || seenPrompts.has(fingerprint) || gates.has(signature)) return;
    seenAnswers.add(answerSet);
    seenPrompts.add(fingerprint);
    gates.add(signature);
    output.push({ group, category, difficulty, prompt, fingerprint, signature, answers, prefer });
  }

  const course = (group, category, difficulty, filter, condition, options) =>
    add(group, category, difficulty, 'course', filter, 'In Revere’s 2026–27 catalog, name ' + condition + '.', options);

  const departments = [
    ['art', 'visual arts'], ['business', 'business'], ['family and consumer sciences', 'family and consumer sciences'],
    ['music', 'music'], ['health and physical education', 'health or physical education'],
    ['STEM and technology education', 'STEM or technology education'], ['English electives', 'English elective'],
    ['English language arts', 'English language arts'], ['math', 'math'], ['science', 'science'],
    ['social studies', 'social studies'], ['world language', 'world language']
  ];
  for (const [key, label] of departments) {
    const inDept = f => f.department === key;
    const noun = key === 'English electives' ? 'an English elective' : (/^[aeiou]/i.test(label) ? 'an ' : 'a ') + label + ' course';
    const track = any(key, ['art', 'business', 'family and consumer sciences', 'music', 'health and physical education', 'STEM and technology education', 'English electives']) ? 'Electives' : 'Academics';
    course('course-department', track, 'easy', inDept, noun);
    course('course-length', track, 'medium', f => inDept(f) && f.semesters === 1, noun + ' that lasts one semester');
    course('course-length', track, 'medium', f => inDept(f) && f.semesters === 2, noun + ' that lasts two semesters');
    course('course-access', track, 'medium', f => inDept(f) && f.grades.includes(9), noun + ' freshmen can take according to its grade listing');
    course('course-access', track, 'hard', f => inDept(f) && f.grades.length > 0 && f.grades.every(g => g >= 11),
      noun + ' whose grade listing is restricted to juniors, seniors, or both');
    course('course-standard', track, 'medium', f => inDept(f) && !f.honors && !f.ap && !f.ccp,
      noun + ' outside the AP, Honors, and College Credit Plus tracks');
    course('course-title', track, 'hard', f => inDept(f) && titleWords(f.name).length === 1, noun + ' with a one-word title');
    course('course-title', track, 'hard', f => inDept(f) && titleWords(f.name).length >= 3, noun + ' with at least three words in its title, ignoring the word “the”');
  }

  for (const [tag, label] of [['ap', 'AP'], ['honors', 'honors'], ['ccp', 'College Credit Plus']]) {
    const noun = tag === 'ccp' ? 'a ' : 'an ';
    const cat = tag === 'ap' ? 'Advanced Placement' : tag === 'honors' ? 'Honors' : 'College Credit Plus';
    const clause = noun + label + ' course';
    course('course-level', cat, 'easy', f => f[tag], clause, tag === 'ap' ? { prefer: ['AP United States History', 'AP Chemistry', 'AP Psychology', 'AP Calculus', 'AP English Language and Composition'] } : {});
    for (const [key, label] of departments) {
      course('course-level-subject', cat, 'medium', f => f[tag] && f.department === key, clause + ' in ' + label);
    }
    course('course-level-subject', cat, 'medium', f => f[tag] && !any(f.department, ['math', 'science', 'STEM and technology education']), clause + ' outside math, science, and technology');
    course('course-level-subject', cat, 'medium', f => f[tag] && any(f.department, ['math', 'science', 'STEM and technology education']), clause + ' in math, science, or technology', { min: 3 });
    course('course-level-subject', cat, 'medium', f => f[tag] && f.department !== 'science', clause + ' outside the science department');
    course('course-level-length', cat, 'hard', f => f[tag] && f.semesters === 1, clause + ' listed as one semester');
    course('course-level-access', cat, 'hard', f => f[tag] && f.grades.includes(9), clause + ' that lists freshmen as eligible');
    course('course-level-access', cat, 'medium', f => f[tag] && f.grades.length && f.grades.every(g => g >= 11), clause + ' open only to juniors, seniors, or both');
  }

  const crossCourses = [
    ['easy', 'a class focused on performance in the music department', f => f.department === 'music' && !/Foundations|Theory/.test(f.name)],
    ['medium', 'an elective centered on cooking, baking, nutrition, or food preparation', f =>
      f.department === 'family and consumer sciences' && /Food|Cuisine|Culinary/.test(f.name), 3],
    ['medium', 'a language course whose title uses the numeral II', f => f.department === 'world language' && /\bII\b/.test(f.name)],
    ['hard', 'a world language course with “Honors” in the title', f => f.department === 'world language' && f.name.startsWith('Honors')],
    ['medium', 'a course with “design” in its title', f => words(f.name).includes('design')],
    ['medium', 'a course with “history” in its title', f => words(f.name).includes('history')],
    ['medium', 'a course with “science” in its title', f => words(f.name).includes('science')],
    ['hard', 'a course with “introduction” in its title', f => words(f.name).includes('introduction')],
    ['medium', 'a math course whose title includes “geometry” or “algebra”', f => words(f.name).some(word => any(word, ['algebra', 'geometry']))],
    ['medium', 'a course whose title contains “art” or “painting”', f => words(f.name).some(word => any(word, ['art', 'painting']))],
    ['hard', 'a course worth exactly a quarter credit', f => f.credit === .25, 3],
    ['hard', 'a one-semester class worth a full high-school credit', f => f.semesters === 1 && f.credit === 1],
    ['easy', 'a full-year course whose grade listing allows sophomores', f => f.semesters === 2 && f.grades.includes(10)],
    ['medium', 'a half-credit course that still lasts two semesters', f => f.semesters === 2 && f.credit === .5, 3],
    ['medium', 'a half-credit elective from the art or music department', f => f.credit === .5 && any(f.department, ['art', 'music'])],
    ['easy', 'a class with “English” in the title that freshmen can take', f => f.grades.includes(9) && words(f.name).includes('english')],
    ['hard', 'a listed math class with “probability” or “statistics” in the name', f => /probability|statistics/i.test(f.name), 3],
    ['medium', 'an English elective about speaking, stage performance, or media production', f => f.department === 'English electives' && /speech|drama|production/i.test(f.name)],
    ['hard', 'a course whose title ends with the Roman numeral I', f => /\bI(?:\s*[:(]|$)/.test(f.name)],
    ['hard', 'a course whose title identifies it as level III or IV', f => /\b(?:III|IV)\b/.test(f.name)],
    ['medium', 'an elective from either the business or the career academy section', f => any(f.department, ['business', 'career academy'])]
  ];
  for (const [difficulty, label, filter, min] of crossCourses) {
    course('course-cross-catalog', 'Course catalog', difficulty, filter, label, { min });
  }

  const campusNames = [
    ['High School', 'Revere High School'], ['Middle School', 'Revere Middle School'],
    ['Bath', 'Bath Elementary'], ['Richfield', 'Richfield Elementary']
  ];
  const isTeacher = f => /teacher/i.test(f.role);
  const role = pattern => f => pattern.test(f.role);
  const staff = (group, category, difficulty, filter, wording, min = 5) =>
    add(group, category, difficulty, 'staff', filter, 'From Revere’s staff directory, name ' + wording + '.', { min });

  for (const [campus, label] of campusNames) {
    const at = f => f.campuses.includes(campus);
    staff('staff-campus', 'Teachers', 'easy', f => at(f) && isTeacher(f), 'a teacher at ' + label);
    staff('staff-campus', 'School staff', 'medium', f => at(f) && !isTeacher(f), 'a staff member at ' + label + ' whose listed title does not include “teacher”');
    staff('staff-roles', 'School staff', 'medium', f => at(f) && /intervention specialist/i.test(f.role), 'an intervention specialist at ' + label);
    staff('staff-roles', 'School staff', 'medium', f => at(f) && /custodian|custodial/i.test(f.role), 'a custodian at ' + label, 3);
    staff('staff-roles', 'School staff', 'hard', f => at(f) && /cafeteria|cook|food service/i.test(f.role), 'someone at ' + label + ' with a cafeteria or food service job in their title', 3);
    staff('staff-cross-campus', 'School staff', 'hard', f => at(f) && campusNames.filter(([key]) => f.campuses.includes(key)).length >= 2,
      'someone listed at ' + label + ' and at least one of the other three school buildings');
    for (const count of [5, 6, 7, 8]) {
      staff('staff-surname-length', 'Name challenge', 'hard', f => at(f) && isTeacher(f) && letters(f.surname).length === count,
        'a ' + label + ' teacher with exactly ' + count + ' letters in their surname');
    }
    for (const group of ['A–F', 'G–M', 'N–S', 'T–Z']) {
      const lo = group[0].toLowerCase();
      const hi = group.at(-1).toLowerCase();
      staff('staff-surname-range', 'Name challenge', 'medium', f => at(f) && isTeacher(f) && letters(f.surname)[0] >= lo && letters(f.surname)[0] <= hi,
        'a ' + label + ' teacher whose surname starts with a letter in ' + group);
    }
  }

  const departmentRoles = [
    ['math', /math.*teacher/i], ['science', /science.*teacher/i], ['social studies', /social studies.*teacher/i],
    ['English language arts', /English.*teacher/i], ['world language', /world language.*teacher/i],
    ['art', /\bart teacher/i], ['music', /music teacher/i], ['PE or health', /physical education.*teacher|health.*teacher/i],
    ['STEM or technology', /STEM.*teacher|technology.*teacher/i]
  ];
  for (const [label, pattern] of departmentRoles) {
    const article = /^[aeiou]/i.test(label) ? 'an ' : 'a ';
    staff('staff-subject', 'Teachers', 'easy', role(pattern), article + label + ' teacher anywhere in the district');
    for (const campus of ['High School', 'Middle School']) {
      staff('staff-department-campus', 'Teachers', 'medium', f => f.campuses.includes(campus) && pattern.test(f.role),
        'a Revere ' + campus + ' ' + label + ' teacher', 4);
    }
  }

  const staffRoles = [
    ['easy', /\bprincipal\b/i, 'a principal or assistant principal at one of the four schools'],
    ['easy', /school counselor/i, 'a school counselor'],
    ['medium', /applicat|tech(?:nology)? special|technology supervisor/i, 'a technology specialist or supervisor', 3],
    ['medium', /\bbus driver\b/i, 'someone whose job title includes bus driver'],
    ['medium', /speech.+pathologist/i, 'a speech-language pathologist', 3],
    ['medium', /school resource officer/i, 'a school resource officer', 3],
    ['medium', /intervention specialist/i, 'an intervention specialist at any Revere school'],
    ['medium', /educational aide|instructional assistant|instructional aide/i, 'an educational aide or instructional assistant'],
    ['hard', /occupational therapist|physical therapist/i, 'an occupational or physical therapist', 3],
    ['hard', /(?:payroll|treasurer|accounting|finance)/i, 'a staff member with a payroll, treasury, accounting, or finance role', 3],
    ['hard', /\bdirector\b/i, 'a staff member with “director” in their title'],
    ['hard', /\bcustodian\b/i, 'someone whose role is head custodian or custodian'],
    ['medium', /media specialist/i, 'a school media specialist', 3]
  ];
  for (const [difficulty, pattern, wording, min] of staffRoles) {
    staff('staff-district-role', 'District staff', difficulty, role(pattern), wording, min);
  }
  for (const [grade, pattern] of [
    ['kindergarten', /kindergarten teacher/i], ['first-grade', /1st grade teacher/i],
    ['second-grade', /2nd grade teacher/i], ['third-grade', /3rd grade teacher/i], ['fourth-grade', /4th grade teacher/i],
    ['fifth-grade', /5th grade teacher/i], ['sixth-grade', /6th grade.*teacher/i], ['seventh-grade', /7th grade.*teacher/i],
    ['eighth-grade', /8th grade.*teacher/i]
  ]) {
    staff('staff-grade', 'District classrooms', 'medium', role(pattern), (grade === 'eighth-grade' ? 'an ' : 'a ') + grade + ' teacher');
  }

  for (const n of [4, 5, 6, 7, 8, 9, 10]) {
    staff('staff-district-surname-length', 'Name challenge', 'hard', f => isTeacher(f) && letters(f.surname).length === n,
      'a teacher anywhere in the district with exactly ' + n + ' letters in their surname');
  }
  for (const n of [1, 2, 3, 4]) {
    staff('staff-vowels', 'Name challenge', 'hard', f => isTeacher(f) && (letters(f.surname).match(/[aeiou]/g) ?? []).length === n,
      'a teacher with exactly ' + n + ' ' + (n === 1 ? 'vowel' : 'vowels') + ' in their surname, counting A, E, I, O, and U');
  }
  for (const starts of ['A', 'B', 'C', 'D', 'G', 'H', 'K', 'L', 'M', 'P', 'R', 'S', 'W']) {
    staff('staff-initial', 'Name challenge', 'medium', f => isTeacher(f) && letters(f.surname).startsWith(starts.toLowerCase()),
      'a Revere teacher whose surname starts with ' + starts);
  }
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && letters(f.name)[0] === letters(f.surname)[0],
    'a Revere teacher whose first and last names start with the same letter');
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && /([a-z])\1/.test(letters(f.surname)),
    'a teacher whose surname has the same letter twice in a row');
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && /^[aeiou].*[aeiou]$/.test(letters(f.surname)),
    'a teacher whose surname starts and ends with a vowel, counting A, E, I, O, and U');
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && ['son', 'sen'].some(end => letters(f.surname).endsWith(end)),
    'a teacher whose surname ends in “son” or “sen”');
  staff('staff-wordplay', 'Name challenge', 'hard', f => isTeacher(f) && letters(f.name.split(' ')[0]).length === letters(f.surname).length,
    'a teacher whose first and last names have the same number of letters');

  const activity = (group, difficulty, filter, wording, min = 5) =>
    add(group, 'Clubs & activities', difficulty, 'activity', f => f.edition === '2024–25' && filter(f),
      'From Revere High’s 2024–25 activities guide, name ' + wording + '.', { min });
  activity('clubs-overview', 'easy', () => true, 'a non-varsity club or activity');
  for (const [topics, name, min] of [
    [['leadership'], 'a student leadership organization or class council', 5],
    [['service'], 'a service or advocacy group', 5],
    [['wellbeing'], 'a group focused on wellness, peer support, or school climate', 4],
    [['arts', 'performance'], 'an activity related to visual arts, theatre, or music', 5],
    [['academics', 'competition'], 'an academic group or competition team', 5],
    [['media'], 'an activity involving school publishing, writing, or media', 4],
    [['culture'], 'an activity centered on a language, culture, or affinity community', 4],
    [['performance'], 'a music or theatre group', 4]
  ]) {
    activity('clubs-topics', 'medium', f => topics.includes(f.topic), name, min);
  }
  activity('clubs-courses', 'medium', f => f.catalogEquivalent, 'a group or publication also represented by a class in the 2026–27 Revere catalog');
  activity('clubs-words', 'easy', f => words(f.name).includes('club'), 'an activity with “club” in its name');
  activity('clubs-words', 'hard', f => !words(f.name).includes('club') && f.topic !== 'performance', 'a non-performance activity whose name does not contain “club”');
  activity('clubs-words', 'medium', f => titleWords(f.name).length === 2, 'an activity with exactly two words in its title, ignoring “the”');
  activity('clubs-words', 'medium', f => titleWords(f.name).length >= 4, 'an activity with at least four words in its title, ignoring “the”');
  activity('clubs-words', 'medium', f => words(f.name).some(w => any(w, ['national', 'society', 'revere'])), 'an activity with “national,” “society,” or “Revere” in its name');
  activity('clubs-letters', 'medium', f => /^[aeiou]/.test(titleWords(f.name)[0]), 'an activity whose name begins with A, E, I, O, or U, ignoring “the”');
  activity('clubs-letters', 'hard', f => /^[m-p]/.test(titleWords(f.name)[0]), 'an activity whose name begins with M, N, O, or P, ignoring “the”');
  activity('clubs-letters', 'medium', f => /^[r-s]/.test(titleWords(f.name)[0]), 'an activity whose name begins with R or S, ignoring “the”');
  add('clubs-historical', 'Clubs & activities', 'easy', 'activity', f => f.edition === '2026–27' && f.campus !== 'independent',
    'Name a Revere student club publicized by the district or the Lantern in fall 2026.');

  const sport = (group, difficulty, filter, wording, min = 5) =>
    add(group, 'Athletics', difficulty, 'sport', filter, 'Name ' + wording + '.', { min });
  sport('athletics-list', 'easy', f => f.onActivitiesList, 'a sport listed in Revere High’s 2024–25 activities guide');
  sport('athletics-play', 'medium', f => !f.ball, 'a sport in Revere High’s 2024–25 guide that does not use a ball');
  sport('athletics-play', 'easy', f => f.ball, 'a sport in Revere High’s 2024–25 guide that uses a ball');
  sport('athletics-play', 'medium', f => any(f.venue, ['court', 'field', 'diamond']), 'a sport in Revere High’s 2024–25 guide played on a court, field, or diamond');
  sport('athletics-calendar', 'easy', f => f.roundup, 'a Revere sport in the Lantern’s fall 2025 season roundup');
  sport('athletics-calendar', 'hard', f => f.roundup && f.ball, 'a ball sport from the Lantern’s Revere fall 2025 season roundup');
  sport('athletics-teams', 'medium', f => f.boys && f.girls, 'a sport with both boys’ and girls’ teams in Revere High’s 2024–25 guide');
  sport('athletics-teams', 'medium', f => f.girls && f.ball, 'a ball sport with a girls’ team in Revere High’s 2024–25 guide');
  sport('athletics-teams', 'medium', f => f.boys && f.ball, 'a ball sport with a boys’ team in Revere High’s 2024–25 guide');
  sport('athletics-name', 'hard', f => letters(f.name).length >= 10, 'a sport in Revere High’s 2024–25 guide with at least ten letters in its name');

  sport('athletics-equipment', 'medium', f => any(f.name, ['Baseball', 'Softball', 'Golf', 'Lacrosse']),
    'a sport in Revere High’s 2024–25 guide that uses a bat, a golf club, or a lacrosse stick', 4);
  sport('athletics-equipment', 'medium', f => any(f.name, ['Cross Country', 'Track & Field', 'Swimming']),
    'a sport in Revere High’s 2024–25 guide in which athletes compete in races', 3);

  for (const [difficulty, pattern, phrase, min] of [
    ['easy', /./, 'an athletic coach', 5],
    ['medium', /boys/i, 'a coach listed for a boys’ team', 5],
    ['medium', /girls/i, 'a coach listed for a girls’ team', 5],
    ['medium', /basketball|tennis|volleyball/i, 'a coach of a court sport', 5],
    ['hard', /soccer|football|lacrosse|baseball|softball/i, 'a coach of a sport played on a field or diamond', 5],
    ['medium', /cross country|golf|tennis/i, 'a coach of cross country, golf, or tennis', 5],
    ['medium', /cross country|track/i, 'a coach involved in track or cross country', 3],
    ['hard', /cross country|track|wrestling|swim|cheerleading/i, 'a coach of a sport that does not use a ball', 5]
  ]) {
    add('coaches', 'Coaches', difficulty, 'coach', f => pattern.test(f.team),
      'From Revere High’s 2024–25 activities guide, name ' + phrase + '.', { min });
  }

  const district = (group, category, difficulty, kind, filter, prompt, min = 5) =>
    add(group, category, difficulty, kind, filter, prompt, { min });
  district('district-schools', 'District life', 'easy', 'school', () => true, 'Name one of Revere Local Schools’ four school buildings.', 4);
  district('district-schools', 'District life', 'medium', 'school', f => f.level === 'elementary', 'Name one of Revere’s elementary schools.', 2);
  district('district-geography', 'District life', 'medium', 'road', () => true, 'Name a road with one of Revere’s four school street addresses.', 4);
  district('district-geography', 'District history', 'medium', 'place', () => true, 'Name a community or city named in the introduction to Revere’s district history.', 4);
  district('district-geography', 'District history', 'easy', 'place', f => any(f.name, ['Bath', 'Richfield']), 'Name one of the two communities that originally combined to form Revere Local Schools.', 2);
  district('district-vision', 'District life', 'medium', 'vision', () => true, 'Name one of the six competencies in Revere’s Vision of a Minuteman.');
  district('district-vision', 'District life', 'hard', 'vision', f => titleWords(f.name).length >= 3, 'Name a competency in Revere’s Vision of a Minuteman with at least three words, ignoring the ampersand.', 4);
  district('district-partners', 'District life', 'easy', 'partner', () => true, 'Name one organization on the district’s Partner Organizations page.');
  district('district-partners', 'District life', 'medium', 'partner', f => ['education', 'boosters'].includes(f.topic), 'Name one of Revere’s listed partner organizations centered on education, school arts, or athletics.');
  district('district-partners', 'District life', 'hard', 'partner', f => ['support', 'safety'].includes(f.topic), 'Name a listed Revere partner focused on community support or school safety.');
  district('district-partners', 'District life', 'medium', 'partner', f => words(f.name).includes('revere'), 'Name a listed partner organization with “Revere” in its name.');
  district('district-partners', 'District life', 'hard', 'partner', f => !words(f.name).includes('revere'), 'Name an organization on the district partner list without “Revere” in its name.');

  district('revere-opponents', 'Revere opponents', 'easy', 'opponent', f => any('boys', f.tags) || any('girls', f.tags),
    'Name a high school Revere was scheduled to face in basketball on the district’s December 2026 calendar.');
  district('revere-opponents', 'Revere opponents', 'medium', 'opponent', f => f.tags.includes('boys'),
    'Name a boys’ varsity basketball opponent on Revere’s December 2026 calendar.');
  district('revere-opponents', 'Revere opponents', 'medium', 'opponent', f => f.tags.includes('girls'),
    'Name a girls’ varsity basketball opponent on Revere’s December 2026 calendar.', 4);
  district('revere-opponents', 'Revere opponents', 'hard', 'opponent', f => f.tags.includes('away') && (f.tags.includes('boys') || f.tags.includes('girls')),
    'Name a high school Revere was scheduled to visit in varsity basketball in December 2026.');
  district('fall-opponents', 'Revere opponents', 'medium', 'fall-opponent', f => f.sports.some(sport => sport !== 'tennis'),
    'Name a football, boys’ soccer, or volleyball opponent in the Lantern’s Revere fall 2025 roundup.');
  district('fall-opponents', 'Revere opponents', 'hard', 'fall-opponent', f => f.playoffs,
    'Name an opponent Revere faced in a playoff or postseason match described in the Lantern’s fall 2025 roundup.');
  district('league-history', 'District history', 'medium', 'league', f => f.period === 'founding',
    'Name an original Suburban League member from 1949, before Revere joined.');
  district('league-history', 'District history', 'hard', 'league', f => f.period === '1958',
    'Besides Revere, name a school that joined the Suburban League in 1958.', 3);
  district('league-history', 'District history', 'hard', 'league', f => f.period === 'later',
    'Name a school that moved into the Suburban League after Revere joined in 1958, as listed in the district’s league history.');
  district('district-events', 'School events', 'easy', 'event', () => true,
    'Name a club meeting, concert, or community activity on Revere’s December 2026 school calendars.');
  district('district-events', 'School events', 'medium', 'event', f => f.tags.includes('performance'),
    'Name a student performance or performance audition on a Revere school calendar in December 2026.');
  district('district-events', 'School events', 'medium', 'event', f => any(f.campus, ['bath', 'richfield']),
    'Name a PTA event, audition, or fundraiser on a Revere elementary school calendar in December 2026.');
  district('district-events', 'School events', 'medium', 'event', f => f.campus === 'middle',
    'Name a concert, club, or community event on Revere Middle School’s December 2026 calendar.');
  district('district-events', 'School events', 'hard', 'event', f => f.tags.includes('community'),
    'Name a community event or PTA gathering on a Revere school calendar in December 2026.');
  district('math-events', 'School events', 'hard', 'contest', () => true,
    'Name a math competition on Revere’s Mu Alpha Theta contest practice page.');
  district('hall-of-fame', 'Athletic history', 'medium', 'hall', () => true,
    'Name a sport represented in Revere’s 2026 Athletic Hall of Fame class.');
  district('archive-sports', 'Athletic history', 'easy', 'archive-sport', () => true,
    'Name a sport with its own section in Revere’s Suburban League archives.');
  district('archive-sports', 'Athletic history', 'medium', 'archive-sport', f => f.both,
    'Name a sport listed for both boys and girls in the table of contents of Revere’s Suburban League archives.');
  return output;
}
