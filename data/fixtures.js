import { rankAnswers } from '../src/game.js';

const topics = [
  ['Athletics', 'Name a sport in this development sample.', [['Basketball', 'bsk'], ['Wrestling'], ['Volleyball'], ['Swimming'], ['Gymnastics']]],
  ['Academics', 'Name an AP course in this development sample.', [['AP Calculus'], ['AP Chemistry'], ['AP Statistics'], ['AP Physics'], ['AP Art History']]],
  ['Clubs', 'Name a club in this development sample.', [['National Honor Society', 'NHS'], ['Chess Club'], ['Baking Club'], ['Environmental Club'], ['Mu Alpha Theta']]],
  ['Staff', 'Name a fictional staff member from the Rivera family.', [['Lena Rivera', 'Lena', 'Rivera'], ['Alex Rivera', 'Alex'], ['Mina Rivera', 'Mina'], ['Sonia Rivera', 'Sonia'], ['Kai Rivera', 'Kai']]],
  ['District', 'Name a place in this Ohio development sample.', [['Akron'], ['Bath'], ['Hudson'], ['Richfield'], ['Peninsula']]],
  ['Courses', 'Name a world language in this development sample.', [['Spanish'], ['French'], ['German'], ['Latin'], ['Japanese']]],
  ['Activities', 'Name an instrument in this development sample.', [['Trumpet'], ['Clarinet'], ['Trombone'], ['Flute'], ['Timpani']]]
];

export const fixture = {
  id: 'fixture-1',
  number: 1,
  preview: true,
  fixture: true,
  questions: topics.map(([category, prompt, answers], i) => ({
    id: 'fixture-' + i, category, prompt,
    answers: rankAnswers(answers.map(([name, ...aliases]) => ({ name, aliases })))
  }))
};
