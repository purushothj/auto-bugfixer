#!/usr/bin/env python3

import argparse
import json
import shlex
import shutil
import subprocess
import tempfile
from pathlib import Path


class AgentError(RuntimeError):
    pass


def run(command, cwd=None, capture=False, env=None):
    result = subprocess.run(
        command,
        cwd=cwd,
        env=env,
        text=True,
        capture_output=capture,
        check=False,
    )
    if result.returncode != 0:
        message = result.stderr.strip() if capture else ""
        raise AgentError(f"Command failed ({result.returncode}): {' '.join(command)}{(': ' + message) if message else ''}")
    return result.stdout if capture else ""


def fetch_issue(repo, issue_number):
    output = run([
        "gh", "issue", "view", str(issue_number), "--repo", repo,
        "--json", "number,title,body,url",
    ], capture=True)
    issue = json.loads(output)
    if not issue.get("title"):
        raise AgentError("GitHub issue returned no title")
    return issue


def build_prompt(issue):
    return f"""Fix the following GitHub issue in this repository.

Issue #{issue['number']}: {issue['title']}
URL: {issue['url']}

Description:
{issue.get('body') or '(No description provided)'}

Workflow:
1. Read the relevant code and reproduce the bug.
2. Find the root cause and add or update a failing regression test.
3. Make the smallest code change that fixes the root cause.
4. Follow existing style and do not refactor unrelated code.
5. Do not weaken or delete tests.
6. Do not add dependencies or edit deployment configuration unless explicitly required.
7. Preserve existing behavior and run the available tests and linters.
"""


def clone_repository(repo, destination):
    run(["gh", "repo", "clone", repo, str(destination)])


def ensure_clean_checkout(workspace):
    status = run(["git", "status", "--porcelain"], cwd=workspace, capture=True)
    if status.strip():
        raise AgentError("Refusing to edit a checkout with uncommitted changes")


def create_branch(workspace, issue_number):
    branch = f"bugfix/issue-{issue_number}"
    run(["git", "checkout", "-B", branch], cwd=workspace)
    return branch


def invoke_editor(command, prompt_file, workspace):
    if not command:
        raise AgentError("--editor is required")
    argv = shlex.split(command) + [str(prompt_file)]
    env = dict(__import__("os").environ)
    env["BUGFIX_PROMPT_FILE"] = str(prompt_file)
    run(argv, cwd=workspace, env=env)


def verify(workspace, verification):
    for command in verification:
        run(shlex.split(command), cwd=workspace)


def commit_and_push(workspace, issue, branch):
    diff = run(["git", "status", "--porcelain"], cwd=workspace, capture=True)
    if not diff.strip():
        raise AgentError("The editor made no changes")
    run(["git", "add", "--all"], cwd=workspace)
    run(["git", "commit", "-m", f"Fix issue #{issue['number']}: {issue['title']}"], cwd=workspace)
    run(["git", "push", "-u", "origin", branch], cwd=workspace)


def open_pull_request(repo, issue, branch, base):
    body = f"Fixes #{issue['number']}\n\n## Summary\n\n{build_prompt(issue)}\n\n## Verification\n\nRun the configured verification commands."
    run(["gh", "pr", "create", "--repo", repo, "--base", base, "--head", branch,
         "--title", f"Fix #{issue['number']}: {issue['title']}", "--body", body])


def main():
    parser = argparse.ArgumentParser(description="Run a configurable bug-fix agent")
    parser.add_argument("--repo", required=True)
    parser.add_argument("--issue", required=True, type=int)
    parser.add_argument("--editor", required=True)
    parser.add_argument("--verify", action="append", default=[])
    parser.add_argument("--workspace")
    parser.add_argument("--base", default="main")
    parser.add_argument("--keep-worktree", action="store_true")
    parser.add_argument("--no-pr", action="store_true")
    args = parser.parse_args()

    issue = fetch_issue(args.repo, args.issue)
    temp_root = None
    workspace = args.workspace
    try:
        if workspace:
            workspace = str(Path(workspace).resolve())
        else:
            temp_root = tempfile.mkdtemp(prefix="auto-bugfixer-")
            workspace = str(Path(temp_root) / "repository")
            clone_repository(args.repo, workspace)

        ensure_clean_checkout(workspace)
        branch = create_branch(workspace, args.issue)

        prompt_file = Path(tempfile.mkdtemp(prefix="bugfix-prompt-")) / "prompt.md"
        prompt_file.write_text(build_prompt(issue), encoding="utf-8")
        invoke_editor(args.editor, prompt_file, workspace)
        verify(workspace, args.verify)
        commit_and_push(workspace, issue, branch)
        if not args.no_pr:
            open_pull_request(args.repo, issue, branch, args.base)
    finally:
        if temp_root and not args.keep_worktree:
            shutil.rmtree(temp_root, ignore_errors=True)


if __name__ == "__main__":
    try:
        main()
    except (AgentError, json.JSONDecodeError, FileNotFoundError) as error:
        raise SystemExit(f"Bug-fixer error: {error}")
