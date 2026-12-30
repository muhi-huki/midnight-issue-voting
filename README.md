# `midnight-issue-voting`

**Zero-DUST On-Chain GitHub Issue Voting Smart Contract (`Compact v3`), Live Leaderboard Chart & TypeScript CLI/SDK on Midnight Network** — open for voting until **1 February 2027 00:00:00 UTC**, powered by [DARIA](https://night.dariait.com/#project-issue-voting).

- **Live Interactive Chart & Wallet Voting UI:** [https://night.dariait.com/#project-issue-voting](https://night.dariait.com/#project-issue-voting)
- **Smart Contract:** [`contracts/issue_voting.compact`](./contracts/issue_voting.compact) (Compact `>= 0.23` / Ledger 9)
- **Runtime Dependencies:** `0` (pure Node.js `>= 22` built-in `crypto` + `fetch`, MIT licensed)

---

## How It Works on Midnight Network

1. **On-Chain Deadline Enforcement (`1 Feb 2027 00:00 UTC`):**
   Every write circuit (`registerIssue`, `updateIssueMetadata`, `castVote`) asserts `blockTimeLt(votingDeadlineUnixSec)` inside the zero-knowledge circuit (`1801440000` Unix seconds = `2027-02-01T00:00:00Z`). Once Midnight block time reaches 1 Feb 2027 UTC, the contract trustlessly rejects further votes and locks the winning issues permanently.
2. **Connected Midnight Wallet + In-Circuit Attester Gate + Unlinkable ZK Nullifier (`1 vote per wallet per issue`):**
   Voters sign a header-bound canonical challenge via Midnight DApp Connector v4 `api.signData` (`Lace` BIP-340 Schnorr or `1AM` Ed25519) with **zero local proof server** and **`0 DUST`** network fee (auto-sponsored by DARIA). Inside `castVote(issueNumber)`, the circuit verifies `computeVoteAttesterCommitment(localVoteAttesterSecret()) == voteAttesterCommitment` (preventing direct local proof stuffing that skips wallet signature verification) and computes:
   ```compact
   computeVoteNullifier(localVoterSecret(), issueNumber)
   ```
   asserting `!usedVoteNullifiers.member(nullifier)` so no wallet can vote twice on the same issue while keeping voter public keys unlinkable on the public Midnight ledger.
3. **ZK Preimage Admin Ballot Curation, Transparent Anti-Sybil Moderation & Top-3 Symbolic Podium:**
   Instead of relying on `ownPublicKey()` (which would authenticate the fee-sponsor wallet), ballot administration authenticates via a zero-knowledge SHA-256 preimage witness (`computeAdminCommitment(localAdminSecret()) == adminCommitment`). Exploitative or automated Sybil voting can be paused (`setBallotPaused`) or canceled (`cancelExploitativeVotes` — strictly deductive, never additive, bounded by a 7-day post-cutoff audit window until `2027-02-08T00:00:00Z`), permanently recording `canceledVotes` and the public `moderationNote` on the Midnight ledger. Standard competition `1224` tie-ranking determines the Top-3 podium (**1st: 100 cNIGHT** · **2nd: 50 cNIGHT** · **3rd: 50 cNIGHT**).
4. **Immutable Contract Authenticity Verification:**
   Verify the exact Compact source hash stored on-chain in `sourceCodeSha256`:
   ```bash
   sha256sum contracts/issue_voting.compact
   # 545d2ed265a7eadde38d58c00620310cbf92d0b7966394101039f85af15791c9  contracts/issue_voting.compact
   ```

---

## Quickstart (CLI & SDK)

```bash
git clone https://github.com/muhi-huki/midnight-issue-voting.git
cd midnight-issue-voting
npm install
npm test
```

### View the Live On-Chain Leaderboard Chart (Terminal)

```bash
npx tsx src/cli.ts chart --network preview
```

### Query the Public REST Leaderboard Directly (`curl`)

```bash
curl -fsSL https://night.dariait.com/api/preview/voting/ballot
```

### Cast a `0 DUST` Vote

- **Browser Wallet (`Lace` or `1AM`):** Open [https://night.dariait.com/#project-issue-voting](https://night.dariait.com/#project-issue-voting) and click **`Vote (0 DUST)`** next to any GitHub issue.
- **Headless / Agent CLI (Ed25519 key):**
  ```bash
  npx tsx src/cli.ts vote --network preview --issue 1 --ed25519-seed <64_HEX_PRIVATE_SEED>
  ```

---

## License

MIT © Daria IT ([https://dariait.com](https://dariait.com))
