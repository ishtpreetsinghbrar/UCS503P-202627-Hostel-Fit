import { cpSync, mkdirSync } from 'node:fs';
import { URL } from 'node:url';
import console from 'node:console';

const source = new URL('../../../ml/reference/', import.meta.url);
const target = new URL('../dist/mealrank-reference/', import.meta.url);

mkdirSync(new URL('v0.1/', target), { recursive: true });

cpSync(new URL('v0.1/model.json', source), new URL('v0.1/model.json', target));

cpSync(
  new URL('experimental-v02/', source),
  new URL('experimental-v02/', target),
  { recursive: true },
);

console.log('MealRank artifacts packaged successfully.');
