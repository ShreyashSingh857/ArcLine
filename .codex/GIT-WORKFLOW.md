# Git and worktree workflow

## Branches
- `main` represents stable releases.
- `develop` is the integration branch for completed features.
- Create a feature branch from the current `develop` for each major feature. Use `feature/<name>` or `fix/<name>` for focused changes.
- Check the current branch, worktree status and existing branches before creating anything. Preserve user changes.

## Parallel agents
- The coordinator defines task ownership, dependencies and shared interfaces before assigning work.
- When parallel work warrants isolation, create a separate Git worktree and temporary branch for each agent from the feature branch. Never check out the same branch in multiple worktrees.
- Each agent edits, tests and commits only in its assigned worktree and branch. Use descriptive commits and omit AI co-author trailers.
- Agents read the shared guidelines and coordinate interface changes through the coordinator. The coordinator supplies the primary worktree's local memory location if ignored `.codex` files are absent in a new worktree.
- Record progress in the primary worktree's `.codex/AGENT-COMMS.md` under distinct agent sections or send updates directly to the coordinator. Avoid concurrent edits to the same section.

## Integration
- Review each agent branch and run relevant tests before integrating it into the feature branch. Resolve conflicts deliberately and retest the combined result.
- Merge a completed feature branch into `develop` only when the user approves or explicitly delegates that integration.
- Merge `develop` into `main` at a stable release point with user approval and passing verification.
- Do not push, rewrite shared history, delete branches or remove worktrees without authorization. Clean up temporary worktrees after confirming their commits are integrated and no uncommitted work remains.

## Scope
These rules apply to the coordinator and all sub-agents. Existing user branches remain untouched unless the user requests integration.
