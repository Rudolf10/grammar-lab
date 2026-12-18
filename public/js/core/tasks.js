// One entry point for every AI task: build the prompt, get the answer from Claude
// (or from the demo content), validate it against the schema and clean it.

import { buildPrompt } from './prompts.js';
import { callClaude } from './claude.js';
import { mockTask } from './mock.js';
import { validate } from './schemas.js';
import { sanitizeItems } from './postprocess.js';
import { slugify } from './tracker.js';

/** Id prefix and number of items for each exercise task. */
const ITEM_TASKS = {
  review: { prefix: 'R', count: 3 },
  exercises: { prefix: 'E', count: 10 },
  extra: { prefix: 'X', count: 5 },
  test: { prefix: 'T', count: 20 },
};

/**
 * @param {'explanation'|'exercises'|'review'|'extra'|'test'|'adjudicate'} task
 * @param {object} input  see the builders in prompts.js
 * @param {{demo?:boolean, apiKey?:string, model?:string, fetchImpl?:typeof fetch, mockDelayMs?:number}} options
 */
export async function runTask(task, input, { demo = false, apiKey, model, fetchImpl, mockDelayMs } = {}) {
  const prompt = buildPrompt(task, input);
  const raw = demo
    ? await mockTask(task, input, { delayMs: mockDelayMs })
    : await callClaude(prompt, { apiKey, model, fetchImpl });
  let output;
  try {
    output = validate(prompt.schema, raw);
  } catch (err) {
    console.error(err);
    throw new Error('Claude returned data that does not match the expected format. Please try again.');
  }

  if (ITEM_TASKS[task]) return { items: sanitizeItems(output.items, ITEM_TASKS[task]) };
  if (task === 'adjudicate') {
    const asked = new Set(input.items.map((i) => i.id));
    return {
      results: output.results
        .filter((r) => asked.has(r.id))
        .map((r) => ({ ...r, rule_id: slugify(r.rule_id || r.rule_label) })),
      handbook_updates: output.handbook_updates,
    };
  }
  return output;
}
