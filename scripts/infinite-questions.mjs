import { normalize } from '../src/match.js';

export const infiniteSources = {
  lanternSignings: {
    url: 'https://reverelantern.com/special-feature/2026/05/27/senior-athletic-signings-2026/',
    label: 'The Lantern’s 2026 athletic signings', verified: '2026-12-04'
  }
};

export const signingColleges = [
  ['Ohio State University', 6, ['Ohio State', 'OSU']], ['Kent State University', 5, ['Kent State', 'KSU']],
  ['University of Akron', 5, ['Akron', 'Akron University']], ['Baldwin Wallace University', 4, ['Baldwin Wallace', 'BW']],
  ['Ohio Northern University', 4, ['Ohio Northern', 'ONU']], ['University of Rochester', 3, ['Rochester']],
  ['Walsh University', 3, ['Walsh']], ['Malone University', 3, ['Malone']],
  ['Slippery Rock University', 2, ['Slippery Rock', 'SRU']], ['Gannon University', 2, ['Gannon']],
  ['Hillsdale College', 2, ['Hillsdale']]
].map(([name, familiarity, aliases]) => ({
  id: 'signing-college:' + normalize(name).replaceAll(' ', '-'), kind: 'signing-college',
  name, familiarity, aliases, source: 'lanternSignings'
}));

export function addInfiniteQuestions({ add, course, staff, activity }) {
  const newCourse = (topic, filter, wording) =>
    course('infinite-course', topic, 'medium', filter, wording, { min: 6, example: 'freshman' });
  const newStaff = (topic, filter, wording) =>
    staff('infinite-staff', topic, 'medium', filter, wording, 6, 'freshman');
  const newActivity = (topic, filter, wording) =>
    activity('infinite-activity', 'medium', filter, wording, 6, 'freshman', topic);
  const newPrompt = (topic, kind, filter, prompt, context) =>
    add('infinite-trivia', topic, 'medium', kind, filter, prompt, { min: 6, context, example: 'freshman' });

  newPrompt('The Lantern', 'signing-college', () => true,
    'Name a college that a Revere athlete signed with in The Lantern’s 2026 signing gallery.', 'The Lantern · May 2026');
  newCourse('Art classes', f => ['Painting: Watercolor', 'Painting: Acrylic', 'Digital Art & Design',
    'Drawing & Design: Objective', 'Drawing & Design: Life Drawing', '3D Art', 'Advanced 3D Art', 'Art Connections'].includes(f.name),
  'an art class that lists Elements of Art as a prerequisite');
  newStaff('Student support', f => /school counselor|speech\s*\/?\s*language pathologist|intervention specialist/i.test(f.role),
    'a Revere school counselor, speech-language pathologist, or intervention specialist');
  newActivity('Clubs & activities', f => ['service', 'wellbeing'].includes(f.topic),
    'a group on Revere High’s activities list focused on service or student wellbeing');
  newPrompt('Community partners', 'partner', f => /\b(?:revere|bath)\b/i.test(f.name),
    'Name a district community partner with “Revere” or “Bath” in its name.', 'Revere Local Schools’ partner list');
  newCourse('Business classes', f => ['business', 'career academy'].includes(f.department) || /\beconomics\b/i.test(f.name),
    'a business class, economics class, or Minutemen Career Academy class');
  newPrompt('League history', 'league', f => f.period === 'later' || f.period === '1958',
    'Name a school that joined the Suburban League after it was founded.', 'Revere’s Suburban League history');

  newCourse('Science classes', f => f.department === 'science' && f.grades.includes(11) &&
    ['Environmental Science', 'Astronomy', 'Geology', 'Forensics', 'Zoology', 'Physics', 'Honors Anatomy & Physiology'].includes(f.name),
  'an 11th-grade science option besides biology, chemistry, physical science, and AP classes');
  newCourse('Language classes', f => f.department === 'world language' && /\b(?:French|Spanish)\b/.test(f.name) && !f.ap,
    'a French or Spanish class that is below AP level');
  newCourse('Media & design', f => ['Digital Art & Design', 'Graphic Design', 'Yearbook Production', 'Media Productions I',
    'Media Productions II', 'Lantern Production'].includes(f.name), 'a class in digital art, graphic design, or school media production');
  newCourse('Engineering & technology', f => f.department === 'STEM and technology education' && !/Graphic Design/.test(f.name),
    'a class in Revere’s STEM and technology catalog section, other than Graphic Design');
  newCourse('Performing arts', f => f.department === 'music' || f.name === 'Drama', 'a music class or the drama elective');
  newCourse('Course pathways', f => f.semesters === 2 && f.grades.includes(9) &&
    ['English language arts', 'world language'].includes(f.department), 'a full-year English or language class open to 9th graders');
  newCourse('Course names', f => /\b(?:American|United States|Government|Politics)\b/i.test(f.name) && f.department === 'social studies',
    'a social studies class with “American,” “United States,” “Government,” or “Politics” in its name');
  newCourse('Math classes', f => f.department === 'math' && /\b(?:Algebra|Geometry)\b/.test(f.name) && !f.honors,
    'an algebra or geometry class outside the honors track');
  newCourse('Health & lifestyle', f => ['family and consumer sciences', 'health and physical education'].includes(f.department) && f.semesters === 1,
    'a one-semester class in family and consumer sciences, health, or physical education');
  newStaff('Elementary teachers', f => /kindergarten teacher|[45](?:th) grade.*teacher/i.test(f.role),
    'a Revere kindergarten, fourth-grade, or fifth-grade teacher');
  newStaff('School offices', f => /secretary|administrat.*assistant|principal/i.test(f.role),
    'a Revere principal, secretary, or administrative assistant');
  newStaff('Arts teachers', f => /\b(?:art|music|band|orchestra|choir|choral)\b.*teacher/i.test(f.role) ||
    /teacher.*\b(?:art|music|band|orchestra|choir|choral)\b/i.test(f.role),
  'a Revere teacher with art, music, band, orchestra, or choir in their job title');
  newActivity('Club names', f => /\b(?:club|society|team)\b/i.test(f.name),
    'a group on Revere High’s activities list with “Club,” “Society,” or “Team” in its name');
  newActivity('Student life', f => ['performance', 'media', 'arts'].includes(f.topic),
    'a group on Revere High’s activities list for the arts, performances, or school media');
  newPrompt('School events', 'event', f => f.tags.some(tag => tag === 'music' || tag === 'community'),
    'Name a music concert or community event on Revere’s December 2026 school calendars.', 'Revere school calendars · December 2026');
  newPrompt('The Lantern', 'sport', f => ['Track & Field', 'Cross Country', 'Baseball', 'Softball', 'Soccer', 'Lacrosse', 'Golf', 'Football'].includes(f.name),
    'Name a sport in The Lantern’s 2026 gallery of Revere athletes signing with colleges.', 'The Lantern · May 2026');
}
