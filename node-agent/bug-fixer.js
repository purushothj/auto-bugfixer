#!/usr/bin/env node

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

class AgentError extends Error {}

function parseArgs(argv) {
  const options = {
    verify: [],
    base: 'main',
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--verify') {
      options.verify.push(argv[++index]);
    } else if (argument === '--no-pr') {
      options.noPr = true;
    } else if (argument === '--keep-worktree') {
      options.keepWorktree = true;
    } else if (argument.startsWith('--')) {
      const key = argument.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      options[key] = argv[++index];
    } else {
      throw new AgentError(`Unexpected argument: ${argument}`);
    }
  }

  for (const required of ['repo', 'issue', 'editor']) {
    if (!options[required]) {
      throw new AgentError(`Missing required option: --${required.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`);
    }
  }

  options.issue = Number(options.issue);
  if (!Number.isInteger(options.issue) || options.issue <= 0) {
    throw new AgentError('--issue must be a positive integer');
  }

  return options;
}

function run(command, cwd, capture = false) {
  const result = spawnSync(command, {
    cwd,
    encoding: 'utf8',
    shell: true,
  });

  if (result.error) {
    throw new AgentError(result.error.message);
  }
  if (result.status !== 0) {
    const message = capture && result.stderr ? `: ${result.stderr.trim()}` : '';
    throw new AgentError(`Command failed (${result.status}): ${command}${message}`);
  }

  return capture ? result.stdout : '';
}

function fetchIssue(repo, issueNumber) {
  const output = run(
    `gh issue view ${issueNumber} --repo ${repo} --json number,title,body,url`,
    process.cwd(),
    true,
  );
  const issue = JSON.parse(output);
  if (!issue.title) {
    throw new AgentError('GitHub issue returned no title');
  }
  return issue;
}

function buildPrompt(issue) {
  return `Fix the following GitHub issue in this repository.

Issue #${issue.number}: ${issue.title}
URL: ${issue.url}

Description:
${issue.body || '(No description provided)'}

Workflow:
1. Read the relevant code and reproduce the bug.
2. Find the root cause and add or update a failing regression test.
3. Make the smallest code change that fixes the root cause.
4. Follow existing style and do not refactor unrelated code.
5. Do not weaken or delete tests.
6. Do not add dependencies or edit deployment configuration unless explicitly required.
7. Preserve existing behavior and run the available tests and linters.
`;
}

function cloneRepository(repo, destination) {
  run(`gh repo clone ${repo} ${destination}`, process.cwd());
}

function ensureCleanCheckout(workspace) {
  const status = run('git status --porcelain', workspace, true);
  if (status.trim()) {
    throw new AgentError('Refusing to edit a checkout with uncommitted changes');
  }
}

function createBranch(workspace, issueNumber) {
  const branch = `bugfix/issue-${issueNumber}`;
  run(`git checkout -B ${branch}`, workspace);
  return branch;
}

function invokeEditor(command, promptFile, workspace) {
  run(`${command} ${JSON.stringify(promptFile)}`, workspace);
}

function verify(workspace, verificationCommands) {
  for (const command of verificationCommands) {
    run(command, workspace);
  }
}

function commitAndPush(workspace, issue, branch) {
  const diff = run('git status --porcelain', workspace, true);
  if (!diff.trim()) {
    throw new AgentError('The editor made no changes');
  }

  run('git add --all', workspace);
  run(`git commit -m ${JSON.stringify(`Fix issue #${issue.number}: ${issue.title}`)}`, workspace);
  run(`git push -u origin ${branch}`, workspace);
}

function openPullRequest(repo, issue, branch, base) {
  const body = `Fixes #${issue.number}\n\n## Summary\n\n${buildPrompt(issue)}\n\n## Verification\n\nRun the configured verification commands.`;
  run(
    `gh pr create --repo ${repo} --base ${base} --head ${branch} --title ${JSON.stringify(`Fix #${issue.number}: ${issue.title}`)} --body ${JSON.stringify(body)}`,
    process.cwd(),
  );
}

function removeDirectory(directory) {
  fs.rmSync(directory, { recursive: true, force: true });
}

function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const issue = fetchIssue(options.repo, options.issue);
  let temporaryRoot;
  let workspace = options.workspace ? path.resolve(options.workspace) : null;

  try {
    if (!workspace) {
      temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-bugfixer-'));
      workspace = path.join(temporaryRoot, 'repository');
      cloneRepository(options.repo, workspace);
    }

    ensureCleanCheckout(workspace);
    const branch = createBranch(workspace, options.issue);

    const promptDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'bugfix-prompt-'));
    const promptFile = path.join(promptDirectory, 'prompt.md');
    fs.writeFileSync(promptFile, buildPrompt(issue), 'utf8');

    process.env.BUGFIX_PROMPT_FILE = promptFile;
    invokeEditor(options.editor, promptFile, workspace);
    verify(workspace, options.verify);
    commitAndPush(workspace, issue, branch);

    if (!options.noPr) {
      openPullRequest(options.repo, issue, branch, options.base);
    }

    removeDirectory(promptDirectory);
  } finally {
    if (temporaryRoot && !options.keepWorktree) {
      removeDirectory(temporaryRoot);
    }
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`Bug-fixer error: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { AgentError, buildPrompt, parseArgs };
