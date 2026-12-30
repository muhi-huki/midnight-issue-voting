import { createPrivateKey, createPublicKey, sign as cryptoSign } from 'node:crypto';

export const DEFAULT_DARIA_ORIGIN = 'https://night.dariait.com';
export const FEB_1_2027_UTC_UNIX_SEC = 1_801_440_000; // 2027-02-01T00:00:00.000Z
export const FEB_8_2027_UTC_UNIX_SEC = 1_802_044_800; // 2027-02-08T00:00:00.000Z
export const ISSUE_VOTING_CONTRACT_SPEC = 'daria.midnight.issue-voting.v1';
export const ISSUE_VOTING_ROUNDS_SCHEMA = 'daria.midnight.issue-voting.rounds.v1';
export const ISSUE_VOTING_SOURCE_SHA256 =
  '545d2ed265a7eadde38d58c00620310cbf92d0b7966394101039f85af15791c9';
export const DEFAULT_BALLOT_TITLE =
  'Beat the Devil Out of the Night — Game #1 (Until 1 Feb 2027)';
export const DEFAULT_CANONICAL_DOMAIN = 'https://night.dariait.com';
export const DEFAULT_SCOPE_REPO_URL = 'https://github.com/muhi-huki/midnight-issue-voting';

export type MidnightNetwork = 'mainnet' | 'preview';

export interface OfficialCompetitionRoundEntry {
  readonly roundNumber: number;
  readonly slug?: string;
  readonly title: string;
  readonly network: MidnightNetwork;
  readonly contractAddress: string;
  readonly announcedAt: string;
  readonly votingDeadlineIso: string;
  readonly status?: 'ACTIVE' | 'FINALIZED';
}

export interface OfficialRoundsManifest {
  readonly schema: string;
  readonly canonicalDomain: string;
  readonly repository: string;
  readonly officialRoundCount: number;
  readonly officialRounds: readonly OfficialCompetitionRoundEntry[];
  readonly previewTestBallots: ReadonlyArray<{
    readonly roundNumber: 0;
    readonly label: string;
    readonly network: 'preview';
    readonly contractAddress: string;
    readonly votingDeadlineIso: string;
  }>;
}

export interface BallotOfficialRegistryStatus {
  readonly isOfficial: boolean;
  readonly onChainRoundNumber: number;
  readonly officialRoundCount: number;
  readonly registryStatus: 'OFFICIAL_ANNOUNCED' | 'UNANNOUNCED_TEST' | 'UNLISTED_CONTRACT';
  readonly announcedAt: string | null;
}

export interface BallotContractHeaderView {
  readonly contractSpec: string;
  readonly expectedContractSpec: string;
  readonly specMatches: boolean;
  readonly roundNumber: number;
  readonly ballotTitle: string;
  readonly canonicalDomain: string;
  readonly scopeRepoUrl: string;
  readonly sourceCodeSha256: string;
  readonly expectedSourceCodeSha256: string;
  readonly sourceCodeVerified: boolean;
  readonly adminCommitmentHex: string;
  readonly voteAttesterCommitmentHex?: string;
}

export interface BallotIssueView {
  readonly rank: number;
  readonly podiumPlace?: 1 | 2 | 3 | null;
  readonly prizeCnight?: 100 | 50 | null;
  readonly isTied?: boolean;
  readonly issueNumber: number;
  readonly repoSlug: string | null;
  readonly description: string;
  readonly githubUrl: string;
  readonly votes: number;
  readonly canceledVotes: number;
  readonly disqualified: boolean;
  readonly moderationNote: string;
  readonly voteSharePercent: number;
  readonly isLeading: boolean;
  readonly isWinner: boolean;
  readonly hasVoted?: boolean;
}

export interface BallotLeaderboardResponse {
  readonly enabled: boolean;
  readonly network: string;
  readonly contractAddress: string | null;
  readonly contractHeader: BallotContractHeaderView | null;
  readonly officialRegistry?: BallotOfficialRegistryStatus;
  readonly votingDeadlineUnixSec: number;
  readonly votingDeadlineIso: string;
  readonly moderationDeadlineIso?: string;
  readonly votingOpen: boolean;
  readonly ballotPaused: boolean;
  readonly ballotStatusNote: string;
  readonly secondsRemaining: number;
  readonly phase:
    | 'VOTING_OPEN'
    | 'BALLOT_PAUSED'
    | 'AUDIT_REVIEW'
    | 'WINNERS_FINALIZED'
    | 'NOT_DEPLOYED';
  readonly totalIssues: number;
  readonly totalVotesCast: number;
  readonly totalCanceledVotes: number;
  readonly winners: readonly BallotIssueView[];
  readonly issues: readonly BallotIssueView[];
  readonly asOf: string;
}

export interface VoteSubmissionResponse {
  readonly status: 'submitted';
  readonly network: string;
  readonly contractAddress: string;
  readonly issueNumber: number;
  readonly nullifierHex: string;
  readonly transactionId: string;
}

export interface IssueUpsertResponse {
  readonly status: 'submitted';
  readonly network: string;
  readonly contractAddress: string;
  readonly issueNumber: number;
  readonly description: string;
  readonly githubUrl: string;
  readonly updated: boolean;
  readonly transactionId: string;
}

export interface BallotModerationResponse {
  readonly status: 'submitted';
  readonly network: string;
  readonly contractAddress: string;
  readonly action: 'cancel_votes' | 'set_paused';
  readonly issueNumber?: number;
  readonly votesCanceled?: number;
  readonly disqualified?: boolean;
  readonly paused?: boolean;
  readonly reason: string;
  readonly transactionId: string;
}

const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

export function resolveDariaApiBase(
  network: MidnightNetwork = 'preview',
  origin = DEFAULT_DARIA_ORIGIN,
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return network === 'preview' ? `${cleanOrigin}/api/preview` : `${cleanOrigin}/api`;
}

export function buildVoteSignChallenge(params: {
  network: string;
  contractAddress: string;
  issueNumber: number;
  roundNumber?: number;
  githubUrl?: string;
  contractSpec?: string;
  ballotTitle?: string;
  canonicalDomain?: string;
  votingDeadlineIso?: string;
}): string {
  const spec = (params.contractSpec ?? ISSUE_VOTING_CONTRACT_SPEC).trim();
  const roundNum = params.roundNumber ?? 0;
  const roundLine = roundNum > 0 ? `Round: #${roundNum}` : 'Round: #0 (Test)';
  const title = (params.ballotTitle ?? DEFAULT_BALLOT_TITLE).trim();
  const domain = (params.canonicalDomain ?? DEFAULT_CANONICAL_DOMAIN).trim();
  const cutoff = (
    params.votingDeadlineIso ?? new Date(FEB_1_2027_UTC_UNIX_SEC * 1000).toISOString()
  ).trim();
  const issueLine = params.githubUrl
    ? `Issue: #${params.issueNumber} (${params.githubUrl.trim()})`
    : `Issue: #${params.issueNumber}`;
  return [
    `DARIA Midnight GitHub Issue Vote (${spec})`,
    roundLine,
    `Ballot: ${title}`,
    `Domain: ${domain}`,
    `Network: ${params.network.trim().toLowerCase()}`,
    `Contract: ${params.contractAddress.trim().toLowerCase()}`,
    issueLine,
    `Cutoff: ${cutoff}`,
  ].join('\n');
}

export function signVoteWithEd25519Seed(
  seedHex: string,
  challenge: string,
): { signature: string; verifyingKey: string; scheme: 'ed25519' } {
  const clean = seedHex.trim().replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error('Ed25519 seed must be a 64-character hexadecimal string (32 bytes)');
  }
  const privKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(clean, 'hex')]),
    format: 'der',
    type: 'pkcs8',
  });
  const pubDer = createPublicKey(privKey).export({ format: 'der', type: 'spki' }) as Buffer;
  const verifyingKey = pubDer.subarray(pubDer.length - 32).toString('hex');
  const signature = cryptoSign(null, Buffer.from(challenge, 'utf8'), privKey).toString('hex');
  return { signature, verifyingKey, scheme: 'ed25519' };
}

export async function fetchOfficialRounds(options?: {
  network?: MidnightNetwork;
  origin?: string;
  fetchImpl?: typeof fetch;
}): Promise<OfficialRoundsManifest> {
  const f = options?.fetchImpl ?? fetch;
  const base = resolveDariaApiBase(options?.network ?? 'preview', options?.origin);
  const res = await f(`${base}/voting/rounds`);
  const body = (await res.json()) as OfficialRoundsManifest & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `Failed to fetch rounds manifest (HTTP ${res.status})`);
  }
  return body;
}

export async function fetchIssueBallot(options?: {
  network?: MidnightNetwork;
  origin?: string;
  contractAddress?: string;
  fetchImpl?: typeof fetch;
}): Promise<BallotLeaderboardResponse> {
  const f = options?.fetchImpl ?? fetch;
  const base = resolveDariaApiBase(options?.network ?? 'preview', options?.origin);
  const qs = new URLSearchParams();
  if (options?.contractAddress) qs.set('contract', options.contractAddress);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await f(`${base}/voting/ballot${suffix}`);
  const body = (await res.json()) as BallotLeaderboardResponse & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `Failed to fetch ballot (HTTP ${res.status})`);
  }
  return body;
}

export async function castSponsoredIssueVote(params: {
  issueNumber: number;
  challenge: string;
  signature: string;
  verifyingKey: string;
  scheme?: string;
  contractAddress?: string;
  apiToken?: string;
  network?: MidnightNetwork;
  origin?: string;
  fetchImpl?: typeof fetch;
}): Promise<VoteSubmissionResponse> {
  const f = params.fetchImpl ?? fetch;
  const base = resolveDariaApiBase(params.network ?? 'preview', params.origin);
  const res = await f(`${base}/voting/vote`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(params.apiToken ? { Authorization: `Bearer ${params.apiToken}` } : {}),
    },
    body: JSON.stringify({
      issueNumber: params.issueNumber,
      challenge: params.challenge,
      signature: params.signature,
      verifyingKey: params.verifyingKey,
      ...(params.scheme ? { scheme: params.scheme } : {}),
      ...(params.contractAddress ? { contractAddress: params.contractAddress } : {}),
    }),
  });
  const body = (await res.json()) as VoteSubmissionResponse & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `Vote submission failed (HTTP ${res.status})`);
  }
  return body;
}

export async function upsertBallotIssue(params: {
  adminSecret: string;
  issueNumber: number;
  description: string;
  githubUrl: string;
  update?: boolean;
  contractAddress?: string;
  apiToken?: string;
  network?: MidnightNetwork;
  origin?: string;
  fetchImpl?: typeof fetch;
}): Promise<IssueUpsertResponse> {
  const f = params.fetchImpl ?? fetch;
  const base = resolveDariaApiBase(params.network ?? 'preview', params.origin);
  const res = await f(`${base}/voting/issues`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(params.apiToken ? { Authorization: `Bearer ${params.apiToken}` } : {}),
    },
    body: JSON.stringify({
      adminSecret: params.adminSecret,
      issueNumber: params.issueNumber,
      description: params.description,
      githubUrl: params.githubUrl,
      ...(params.update ? { update: true } : {}),
      ...(params.contractAddress ? { contractAddress: params.contractAddress } : {}),
    }),
  });
  const body = (await res.json()) as IssueUpsertResponse & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `Issue registration failed (HTTP ${res.status})`);
  }
  return body;
}

export async function moderateBallot(params: {
  adminSecret: string;
  action: 'cancel_votes' | 'set_paused';
  reason: string;
  issueNumber?: number;
  votesToCancel?: number;
  disqualify?: boolean;
  paused?: boolean;
  contractAddress?: string;
  apiToken?: string;
  network?: MidnightNetwork;
  origin?: string;
  fetchImpl?: typeof fetch;
}): Promise<BallotModerationResponse> {
  const f = params.fetchImpl ?? fetch;
  const base = resolveDariaApiBase(params.network ?? 'preview', params.origin);
  const res = await f(`${base}/voting/moderate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(params.apiToken ? { Authorization: `Bearer ${params.apiToken}` } : {}),
    },
    body: JSON.stringify({
      adminSecret: params.adminSecret,
      action: params.action,
      reason: params.reason,
      ...(params.issueNumber !== undefined ? { issueNumber: params.issueNumber } : {}),
      ...(params.votesToCancel !== undefined ? { votesToCancel: params.votesToCancel } : {}),
      ...(params.disqualify !== undefined ? { disqualify: params.disqualify } : {}),
      ...(params.paused !== undefined ? { paused: params.paused } : {}),
      ...(params.contractAddress ? { contractAddress: params.contractAddress } : {}),
    }),
  });
  const body = (await res.json()) as BallotModerationResponse & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `Ballot moderation failed (HTTP ${res.status})`);
  }
  return body;
}

export function formatAsciiLeaderboardChart(ballot: BallotLeaderboardResponse, barWidth = 20): string {
  const lines: string[] = [];
  const net = ballot.network.toUpperCase();
  const hdr = ballot.contractHeader;
  const reg = ballot.officialRegistry;
  lines.push(hdr ? `${hdr.ballotTitle} (${net})` : `Midnight On-Chain GitHub Issue Voting (${net})`);
  lines.push(`Contract : ${ballot.contractAddress ?? 'not deployed'}`);
  if (hdr) {
    const status =
      hdr.specMatches && hdr.sourceCodeVerified ? '✓ VERIFIED ON-CHAIN' : '⚠ HEADER MISMATCH';
    const roundDesc = reg?.isOfficial
      ? `Official Round #${hdr.roundNumber}`
      : `Round #${hdr.roundNumber} (Unannounced Test)`;
    lines.push(`Round    : ${roundDesc} | Official Competitions Announced: ${reg?.officialRoundCount ?? 0}`);
    lines.push(`Spec     : ${hdr.contractSpec} (${status})`);
    lines.push(`Domain   : ${hdr.canonicalDomain} | Scope: ${hdr.scopeRepoUrl}`);
    lines.push(`SrcSHA256: ${hdr.sourceCodeSha256}`);
  }
  lines.push(`Deadline : ${ballot.votingDeadlineIso} (${ballot.phase})`);
  if (ballot.ballotPaused && ballot.ballotStatusNote) {
    lines.push(`Paused   : ${ballot.ballotStatusNote}`);
  }
  const canceledStr =
    ballot.totalCanceledVotes > 0 ? ` (${ballot.totalCanceledVotes} exploitative vote(s) canceled)` : '';
  lines.push(`Tally    : ${ballot.totalVotesCast} valid vote(s)${canceledStr} across ${ballot.totalIssues} issue(s)`);
  lines.push('─'.repeat(78));

  if (ballot.issues.length === 0) {
    lines.push('No GitHub issues registered on this ballot yet.');
    return lines.join('\n');
  }

  for (const item of ballot.issues) {
    const filled = Math.round((Math.max(0, Math.min(100, item.voteSharePercent)) / 100) * barWidth);
    const bar = `${'█'.repeat(filled)}${'░'.repeat(Math.max(0, barWidth - filled))}`;
    const podiumStr =
      item.podiumPlace === 1
        ? ` [1ST · ${item.prizeCnight ?? 100} cNIGHT${item.isTied ? ' TIED' : ''}]`
        : item.podiumPlace === 2
          ? ` [2ND · ${item.prizeCnight ?? 50} cNIGHT${item.isTied ? ' TIED' : ''}]`
          : item.podiumPlace === 3
            ? ` [3RD · ${item.prizeCnight ?? 50} cNIGHT${item.isTied ? ' TIED' : ''}]`
            : '';
    const badge = item.disqualified
      ? ' [DISQUALIFIED]'
      : podiumStr ||
        (item.isWinner
          ? ' [WINNER]'
          : item.isLeading
            ? ' [LEADING]'
            : '');
    const rankStr = item.rank > 0 ? `#${item.rank}` : '— ';
    lines.push(
      `${rankStr} | Issue #${String(item.issueNumber).padEnd(5)} | ${bar} ${String(item.votes).padStart(4)} (${item.voteSharePercent.toFixed(1)}%)${badge}`,
    );
    lines.push(`   ${item.description}`);
    lines.push(`   ${item.githubUrl}`);
    if (item.canceledVotes > 0 || item.moderationNote) {
      lines.push(
        `   [Moderation] ${item.canceledVotes} canceled vote(s)${item.moderationNote ? `: ${item.moderationNote}` : ''}`,
      );
    }
  }
  return lines.join('\n');
}
