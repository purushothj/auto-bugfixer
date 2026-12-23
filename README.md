# Auto Bug Fixer

Two equivalent CLI implementations orchestrate a bug-fix workflow:

- `python-agent/` is an implementation using only the Python standard library.
- `node-agent/` is an implementation using only Node.js built-in modules.

Both variants:

1. Read a GitHub issue.
2. Clone the repository and create a fix branch.
3. Generate a strict bug-fix prompt.
4. Run a configurable code-editing command.
5. Run configurable verification commands.
6. Commit and push the change.
7. Open a pull request.

The editor command is deliberately configurable. The agent prompt is converted into an executable orchestration pipeline, but the implementation does not bundle or claim to be a proprietary language model.

See each implementation's README for usage and requirements.
