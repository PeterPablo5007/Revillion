import { readFileSync } from 'node:fs';
import { normalize } from '../src/match.js';

const { courses: courseAccess } = JSON.parse(readFileSync(new URL('../data/course-access.json', import.meta.url), 'utf8'));

export function legendaryAnswerKey(name) {
  return normalize(name.replaceAll('&', ' and '));
}

const coreCourseDepartments = new Set(['English language arts', 'math', 'science', 'social studies']);

export function isCoreCourse(fact) {
  return fact?.kind === 'course' && coreCourseDepartments.has(fact.department);
}

export function courseTrack(fact) {
  if (fact.ccp) return 'College Credit Plus';
  if (fact.ap) return 'AP';
  if (fact.honors) return 'Honors';
  return 'Regular';
}

// Listed from most to least likely to come to mind for a Revere High player.
const sports = [
  'Football', 'Basketball', 'Soccer', 'Track & Field', 'Wrestling', 'Baseball', 'Volleyball',
  'Cheerleading', 'Swimming', 'Cross Country', 'Softball', 'Golf', 'Tennis', 'Lacrosse'
];
const nonBallSports = ['Track & Field', 'Swimming', 'Wrestling', 'Cross Country', 'Cheerleading'];
const opponents = [
  'Copley', 'Highland', 'Hudson', 'Twinsburg', 'Aurora', 'Nordonia', 'Wadsworth', 'Green', 'Firestone',
  'Brecksville-Broadview Heights', 'Tallmadge', 'Norton', 'Barberton', 'Mayfield', 'Strongsville',
  'Bay', 'Coventry', 'Lake', 'Woodridge', 'Mogadore', 'Manchester', 'Rocky River', 'Westlake',
  'Kenston', 'Avon', 'Cloverleaf', 'Garfield Heights', 'Field', 'Jackson', 'Alliance', 'John Marshall', 'Marlington'
];
const familiarNames = {
  activity: [
    'Student Council', 'Band', 'The Lantern', 'National Honor Society', 'Yearbook', 'Revere Players',
    'Senior Class Council', 'Orchestra', 'Choir & A Cappella', 'Junior Class Council', 'Sophomore Class Council',
    'Academic Challenge', 'Speech and Debate', 'Key Club', 'Mock Trial', 'Model UN', 'Art Club', 'Mu Alpha Theta',
    'Chess Club', 'Ski Club', 'Spanish Club', 'Science Club', 'HOSA', 'Investing Club', 'Coding Club',
    'Dungeons & Dragons Club', 'Gaming Club', 'National Art Honor Society', 'Active Minds', 'Red Cross Club',
    'International Club', 'Pickleball Club', 'Recycling Club', 'American Sign Language Club', 'Teen Institute',
    'Revere Fellowship of Christian Students', 'Write On', 'Students Demand Action', 'Empower Women',
    'League of Leaders', 'R Leadership Club', 'Project Love', 'Spectrum', 'Minute Mentoring', 'Revere Student Voices',
    'Strong Teens Activity Nights', 'Restorative Justice Club', 'Student Support Group'
  ],
  school: ['Revere High School', 'Revere Middle School', 'Bath Elementary', 'Richfield Elementary'],
  road: ['Everett Road', 'Spring Valley Road', 'Cleveland-Massillon Road', 'Revere Road'],
  place: ['Bath', 'Richfield', 'Akron', 'Cleveland'],
  partner: [
    'The Heart of Revere', 'Athletic Boosters', 'Cuyahoga Valley Career Center', 'Revere Council of PTAs',
    'Revere Music Parents Association', 'Revere Power Pack', 'Revere Schools Foundation',
    'Bath Volunteers for Service', 'Revere Alumni Association', 'Revere Community C.A.R.E.',
    'District School Safety Partnership', 'Status Solutions'
  ],
  event: [
    'HS Band Concert', 'Orchestra Concert', 'RMS Band Holiday Concert', 'RMS Holiday Choir Concert',
    'Pancakes with Principals', 'Popcorn Friday', 'Science Club', 'Gaming Club', 'Variety Show Auditions',
    'PTA Meeting', 'Dewey’s Pizza Fundraiser', 'PTA Executive Board Meeting'
  ],
  contest: [
    'Ohio Math League', 'American Mathematics Competitions', 'MathCON', 'Mu Alpha Theta Log1',
    'Rocket City Math League', 'American Scholastic Mathematics Association'
  ]
};
const orderedMathClasses = [
  'Comprehensive Algebra I', 'Comprehensive Geometry', 'Algebra II', 'Comprehensive Algebra II',
  'Honors Geometry', 'Honors Algebra II', 'AP Statistics', 'AP Calculus', 'Pre-Calculus', 'Calculus',
  'Probability and Statistics', 'Honors Pre-Calculus', 'Trigonometry', 'Honors Trigonometry',
  'Algebra I Plus', 'Geometry Plus', 'Comprehensive Probability and Statistics'
];
const schoolwideStaff = new Set([
  'Doug Faris', 'Tiffany George', 'Dan Oberhauser', 'Dan Fry', 'Kirk Pavelich', 'Angela Smith',
  'Ben Kobus', 'Elizabeth Long', 'Nick DePompei', 'Emily Rion', 'Cody Lemke', 'Dean Rahas', 'Dan Mosher',
  'Kevin Somerville', 'Tom Chiera', 'Diane Gerspacher', 'Joe Silvestri'
]);
const addedCoachVisibility = new Set(['Dean Rahas', 'Nick DePompei', 'Dan Mosher', 'Kevin Somerville']);
const campusVisibility = { 'High School': 5, 'Middle School': 4, Bath: 3, Richfield: 2 };
const highSchoolAudience = { 'High School': 48, 'Middle School': 22, Bath: 4, Richfield: 4 };
// Revere's course maps and graduation requirements identify the regular core courses.
const corePathway = new Set([
  'English 9', 'English 10', 'English 11', 'English 12', 'Comprehensive Algebra I', 'Comprehensive Geometry',
  'Algebra II', 'Comprehensive Algebra II', 'Physical Science', 'Biology', 'American History', 'World History',
  'American Government', 'Health', 'Personal Finance'
]);
const otherCoreOptions = new Set([
  'Comp English 9', 'Comp English 10', 'Comp English 11', 'Comp English 12',
  'Chemistry', 'Pre-Calculus', 'Physical Education I: Fundamentals of Fitness & Wellness',
  'Physical Education II: Maintaining Fitness & Wellness'
]);

export function highSchoolFamiliarity(fact) {
  if (fact.kind === 'staff') {
    const campus = Math.max(0, ...fact.campuses.map(name => highSchoolAudience[name] ?? 0));
    return campus + (fact.familiarity ?? 2) * 3 + (schoolwideStaff.has(fact.name) ? 6 : 0);
  }
  const pathway = corePathway.has(fact.name) ? 70 : otherCoreOptions.has(fact.name) ? 35 : 0;
  const advanced = fact.ap || fact.ccp || fact.honors ? 8 : 0;
  return pathway + fact.familiarity * 5 + fact.grades.length + (fact.semesters === 2 ? 2 : 0) - advanced;
}

const establishedPathwayOptions = new Set([
  ...otherCoreOptions, 'Physics', 'Probability and Statistics', 'Comprehensive Probability and Statistics',
  'Honors Geometry', 'Honors Algebra II', 'Honors Trigonometry', 'Honors Pre-Calculus'
]);
const courseGatePenalty = { placement: 5, selective: 10, participation: 12 };

// Estimate relative exposure. Standard core prerequisites are shared by much of
// a cohort, while each step in an optional sequence narrows the pool.
export function courseFamiliarity(fact) {
  const { sequence = 0, gate } = courseAccess[fact.id.slice('course:'.length)] ?? {};
  const pathway = corePathway.has(fact.name) ? 70 : establishedPathwayOptions.has(fact.name) ? 35 : 0;
  const catalogExposure = Math.max(1, fact.grades.length) * 2;
  const universityEnrollment = fact.ccp ? 12 : 0;
  return pathway + fact.familiarity * 5 + catalogExposure + (fact.semesters === 2 ? 2 : 0)
    - sequence * 8 - (courseGatePenalty[gate] ?? 0) - universityEnrollment;
}

function orderScore(name, order) {
  const index = order.indexOf(name);
  return index === -1 ? undefined : 100 + order.length - index;
}

function staffFamiliarity(fact) {
  const campus = Math.max(0, ...fact.campuses.map(name => campusVisibility[name] ?? 0));
  const widerRole = Math.min(3, Math.max(0, fact.campuses.length - 1));
  const publicRole = schoolwideStaff.has(fact.name) ? 6 : 0;
  return fact.familiarity * 10 + campus + widerRole + publicRole;
}

function coachFamiliarity(fact) {
  const team = fact.team.replace(/(?:Boys |Girls )/g, '').split(' / ')[0];
  const sport = { Track: 'Track & Field', Swim: 'Swimming' }[team] ?? team;
  return (orderScore(sport, sports) ?? fact.familiarity * 10) + (addedCoachVisibility.has(fact.name) ? 5 : 0);
}

export function familiarityFor(fact, question) {
  switch (fact.kind) {
    case 'sport':
    case 'hall':
    case 'archive-sport': {
      const name = { 'Track and Field': 'Track & Field', 'Swimming and Diving': 'Swimming' }[fact.name] ?? fact.name;
      const sportOrder = question.signature.startsWith('sport|athletics-play|') && question.answers.every(answer => !answer.ball)
        ? nonBallSports : sports;
      return orderScore(name, sportOrder) ?? fact.familiarity * 10;
    }
    case 'opponent':
    case 'fall-opponent':
    case 'league':
      return orderScore(fact.name, opponents) ?? fact.familiarity * 10;
    case 'staff':
      return staffFamiliarity(fact);
    case 'coach':
      return coachFamiliarity(fact);
    case 'course': {
      const courseOrder = fact.department === 'math' ? orderScore(fact.name, orderedMathClasses) : undefined;
      const mentionInMoreGrades = fact.grades.length;
      const advanced = /^(?:advanced |honors |intermediate )/.test(normalize(fact.name));
      return courseOrder ?? (fact.familiarity * 10 + mentionInMoreGrades + (fact.semesters === 2 ? 2 : 0) - (advanced ? 2 : 0));
    }
    default:
      return orderScore(fact.name, familiarNames[fact.kind] ?? []) ?? fact.familiarity * 10;
  }
}
