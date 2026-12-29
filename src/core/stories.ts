import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { slugify } from '../workspace.js';

export interface CareerStory {
  id: string;
  title: string;
  tags: string[];
  situation: string;
  task: string;
  action: string;
  result: string;
  updatedAt: string;
}

export function saveStory(storiesDir: string, story: Omit<CareerStory, 'id' | 'updatedAt'> & { id?: string }): CareerStory {
  mkdirSync(storiesDir, { recursive: true });
  const id = story.id ?? slugify(story.title);
  const full: CareerStory = {
    ...story,
    id,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  writeFileSync(join(storiesDir, `${id}.json`), JSON.stringify(full, null, 2) + '\n', 'utf8');
  return full;
}

export function searchStories(storiesDir: string, query?: string, tag?: string): CareerStory[] {
  if (!existsSync(storiesDir)) return [];
  const stories: CareerStory[] = [];
  for (const file of readdirSync(storiesDir)) {
    if (!file.endsWith('.json')) continue;
    try {
      stories.push(JSON.parse(readFileSync(join(storiesDir, file), 'utf8')) as CareerStory);
    } catch {
      // skip malformed files
    }
  }
  const q = query?.trim().toLowerCase();
  const t = tag?.trim().toLowerCase();
  return stories.filter((s) => {
    const tagMatch = !t || s.tags.some((st) => st.toLowerCase() === t);
    const queryMatch =
      !q ||
      s.title.toLowerCase().includes(q) ||
      s.situation.toLowerCase().includes(q) ||
      s.action.toLowerCase().includes(q) ||
      s.result.toLowerCase().includes(q) ||
      s.tags.some((st) => st.toLowerCase().includes(q));
    return tagMatch && queryMatch;
  });
}
