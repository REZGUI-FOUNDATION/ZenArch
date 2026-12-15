import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { branchFromHead, readBranch } from "../src/core/git-branch.ts";

test("branchFromHead reads a branch, a detached commit, or nothing", () => {
  assert.equal(branchFromHead("ref: refs/heads/main\n"), "main");
  assert.equal(branchFromHead("ref: refs/heads/feat/a-b"), "feat/a-b");
  assert.equal(branchFromHead("ref: refs/remotes/x"), "refs/remotes/x");
  assert.equal(branchFromHead(`${"a1b2c3d4e5".repeat(4)}\n`), "a1b2c3d");
  for (const bad of [undefined, "", "ref: ", "ref: refs/heads/", "garbage", "ref: a b", `ref: refs/heads/${"x".repeat(256)}`]) {
    assert.equal(branchFromHead(bad), undefined, String(bad));
  }
});

test("readBranch finds the nearest .git folder or .git file above the folder", () => {
  const root = mkdtempSync(path.join(tmpdir(), "zen-branch-"));
  try {
    const repo = path.join(root, "repo");
    mkdirSync(path.join(repo, ".git"), { recursive: true });
    mkdirSync(path.join(repo, "src", "deep"), { recursive: true });
    writeFileSync(path.join(repo, ".git", "HEAD"), "ref: refs/heads/feat/x\n");
    assert.equal(readBranch(repo), "feat/x");
    assert.equal(readBranch(path.join(repo, "src", "deep")), "feat/x", "a subfolder uses the repository above it");
    // A worktree: .git is a file that points to the real git folder, here with a relative path.
    const tree = path.join(root, "tree");
    mkdirSync(path.join(repo, ".git", "worktrees", "t"), { recursive: true });
    writeFileSync(path.join(repo, ".git", "worktrees", "t", "HEAD"), "ref: refs/heads/other\n");
    mkdirSync(tree);
    writeFileSync(path.join(tree, ".git"), "gitdir: ../repo/.git/worktrees/t\n");
    assert.equal(readBranch(tree), "other");
    writeFileSync(path.join(tree, ".git"), "not a pointer\n");
    assert.equal(readBranch(tree), undefined, "a broken .git file stops the search");
    const plain = path.join(root, "plain");
    mkdirSync(plain);
    assert.equal(readBranch(plain), readBranch(root), "no .git here: the search goes on above");
    assert.equal(readBranch("relative/dir"), undefined);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
