import { createHash, createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  buildVoteSignChallenge,
  castSponsoredIssueVote,
  FEB_1_2027_UTC_UNIX_SEC,
  fetchIssueBallot,
  formatAsciiLeaderboardChart,
  ISSUE_VOTING_CONTRACT_SPEC,
  ISSUE_VOTING_SOURCE_SHA256,
  signVoteWithEd25519Seed,
} from '../src/index.js';

describe('midnight-issue-voting SDK', () => {
  it('locks the canonical voting cutoff to 2027-02-01T00:00:00.000Z and verifies issue_voting.compact SHA-256', () => {
    expect(new Date(FEB_1_2027_UTC_UNIX_SEC * 1000).toISOString()).toBe('2027-02-01T00:00:00.000Z');
    const src = readFileSync(
      fileURLToPath(new URL('../contracts/issue_voting.compact', import.meta.url)),
    );
    expect(createHash('sha256').update(src).digest('hex')).toBe(ISSUE_VOTING_SOURCE_SHA256);
  });

  it('produces verifiable Ed25519 signatures over header-bound canonical vote challenges', () => {
    const contractAddress = 'ab'.repeat(32);
    const challenge = buildVoteSignChallenge({
      network: 'preview',
      contractAddress,
      issueNumber: 7,
      githubUrl: 'https://github.com/muhi-huki/midnight-guard/issues/7',
    });
    expect(challenge).toContain(ISSUE_VOTING_CONTRACT_SPEC);
    expect(challenge).toContain('Domain: https://night.dariait.com');

    const signed = signVoteWithEd25519Seed('11'.repeat(32), challenge);
    expect(signed.verifyingKey).toHaveLength(64);
    expect(signed.signature).toHaveLength(128);

    const spki = Buffer.concat([
      Buffer.from('302a300506032b6570032100', 'hex'),
      Buffer.from(signed.verifyingKey, 'hex'),
    ]);
    const pubKey = createPublicKey({ key: spki, format: 'der', type: 'spki' });
    expect(
      cryptoVerify(null, Buffer.from(challenge, 'utf8'), pubKey, Buffer.from(signed.signature, 'hex')),
    ).toBe(true);
  });

  it('renders an ASCII horizontal vote chart with verified contract headers', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            enabled: true,
            network: 'preview',
            contractAddress: 'cd'.repeat(32),
            contractHeader: {
              contractSpec: ISSUE_VOTING_CONTRACT_SPEC,
              expectedContractSpec: ISSUE_VOTING_CONTRACT_SPEC,
              specMatches: true,
              roundNumber: 1,
              ballotTitle: 'Beat the Devil Out of the Night — Game #1 (Until 1 Feb 2027)',
              canonicalDomain: 'https://night.dariait.com',
              scopeRepoUrl: 'https://github.com/muhi-huki/midnight-issue-voting',
              sourceCodeSha256: ISSUE_VOTING_SOURCE_SHA256,
              expectedSourceCodeSha256: ISSUE_VOTING_SOURCE_SHA256,
              sourceCodeVerified: true,
              adminCommitmentHex: 'ee'.repeat(32),
              voteAttesterCommitmentHex: 'ff'.repeat(32),
            },
            votingDeadlineUnixSec: FEB_1_2027_UTC_UNIX_SEC,
            votingDeadlineIso: '2027-02-01T00:00:00.000Z',
            moderationDeadlineIso: '2027-02-08T00:00:00.000Z',
            votingOpen: true,
            ballotPaused: false,
            ballotStatusNote: '',
            secondsRemaining: 2_900_000,
            phase: 'VOTING_OPEN',
            totalIssues: 1,
            totalVotesCast: 3,
            totalCanceledVotes: 1,
            winners: [
              {
                rank: 1,
                podiumPlace: 1,
                prizeCnight: 100,
                isTied: false,
                issueNumber: 1,
                repoSlug: 'muhi-huki/midnight-issue-voting',
                description: 'Hardware wallet prompt inspection',
                githubUrl: 'https://github.com/muhi-huki/midnight-issue-voting/issues/1',
                votes: 3,
                canceledVotes: 1,
                disqualified: false,
                moderationNote: 'Sybil bot vote removed',
                voteSharePercent: 100,
                isLeading: true,
                isWinner: false,
              },
            ],
            issues: [
              {
                rank: 1,
                podiumPlace: 1,
                prizeCnight: 100,
                isTied: false,
                issueNumber: 1,
                repoSlug: 'muhi-huki/midnight-issue-voting',
                description: 'Hardware wallet prompt inspection',
                githubUrl: 'https://github.com/muhi-huki/midnight-issue-voting/issues/1',
                votes: 3,
                canceledVotes: 1,
                disqualified: false,
                moderationNote: 'Sybil bot vote removed',
                voteSharePercent: 100,
                isLeading: true,
                isWinner: false,
              },
            ],
            asOf: '2026-12-27T22:15:00.000Z',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'submitted',
            network: 'preview',
            contractAddress: 'cd'.repeat(32),
            issueNumber: 1,
            nullifierHex: 'ef'.repeat(32),
            transactionId: 'tx-999',
          }),
          { status: 201 },
        ),
      );

    const ballot = await fetchIssueBallot({ network: 'preview', fetchImpl: mockFetch as any });
    const chart = formatAsciiLeaderboardChart(ballot, 12);
    expect(chart).toContain('✓ VERIFIED ON-CHAIN');
    expect(chart).toContain(ISSUE_VOTING_SOURCE_SHA256);
    expect(chart).toContain('[1ST · 100 cNIGHT]');
    expect(chart).toContain('Issue #1');

    const voteRes = await castSponsoredIssueVote({
      network: 'preview',
      issueNumber: 1,
      challenge: 'test',
      signature: '00'.repeat(64),
      verifyingKey: '11'.repeat(32),
      fetchImpl: mockFetch as any,
    });
    expect(voteRes.transactionId).toBe('tx-999');
  });
});
