'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPrompt, parseArgs } = require('../bug-fixer');

test('buildPrompt includes the issue and workflow', () => {
  const prompt = buildPrompt({
    number: 42,
    title: 'Crash on empty input',
    body: 'The parser crashes.',
    url: 'https://github.com/example/project/issues/42',
  });

  assert.match(prompt, /Issue #42/);
  assert.match(prompt, /Crash on empty input/);
  assert.match(prompt, /smallest code change/);
  assert.match(prompt, /Do not weaken or delete tests/);
});

test('parseArgs validates required options', () => {
  assert.throws(
    () => parseArgs(['--repo', 'owner/repo']),
    /Missing required option/,
  );
});
