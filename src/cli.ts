#!/usr/bin/env node
import {
  buildVoteSignChallenge,
  castSponsoredIssueVote,
  DEFAULT_DARIA_ORIGIN,
  fetchIssueBallot,
  fetchOfficialRounds,
  formatAsciiLeaderboardChart,
  moderateBallot,
  signVoteWithEd25519Seed,
  upsertBallotIssue,
  type MidnightNetwork,
} from './index.js';

function readFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cmd = args[0] ?? 'chart';
  const rawNet = (readFlag(args, '--network') ?? 'preview').toLowerCase();
  const network: MidnightNetwork = rawNet === 'mainnet' ? 'mainnet' : 'preview';
  const origin = readFlag(args, '--origin') ?? DEFAULT_DARIA_ORIGIN;
  const contractAddress = readFlag(args, '--contract');
  const apiToken = readFlag(args, '--token') ?? process.env.DARIA_API_TOKEN;
  const jsonOut = args.includes('--json');

  if (cmd === 'rounds') {
    const manifest = await fetchOfficialRounds({ network, origin });
    if (jsonOut) {
      console.log(JSON.stringify(manifest, null, 2));
      return;
    }
    console.log(`Official Competitions Announced: ${manifest.officialRoundCount}`);
    if (manifest.officialRounds.length === 0) {
      console.log('No official competition rounds announced yet (only Preview Round #0 test ballots).');
    } else {
      for (const r of manifest.officialRounds) {
        console.log(
          `  Round #${r.roundNumber} [${r.network.toUpperCase()}] ${r.contractAddress} — ${r.title} (deadline ${r.votingDeadlineIso})`,
        );
      }
    }
    if (manifest.previewTestBallots.length > 0) {
      console.log('\nPreview Test Ballots (Unannounced · Round #0):');
      for (const t of manifest.previewTestBallots) {
        console.log(`  Round #0 [PREVIEW] ${t.contractAddress} — ${t.label}`);
      }
    }
    return;
  }

  if (cmd === 'chart' || cmd === 'ballot') {
    const ballot = await fetchIssueBallot({
      network,
      origin,
      ...(contractAddress ? { contractAddress } : {}),
    });
    console.log(jsonOut ? JSON.stringify(ballot, null, 2) : formatAsciiLeaderboardChart(ballot));
    return;
  }

  if (cmd === 'register') {
    const issueNumber = Number(readFlag(args, '--issue') ?? 0);
    const description = readFlag(args, '--desc') ?? '';
    const githubUrl = readFlag(args, '--url') ?? '';
    const adminSecret = readFlag(args, '--admin-secret') ?? process.env.VOTE_ADMIN_SECRET ?? '';
    if (!issueNumber || !description || !githubUrl || !adminSecret) {
      throw new Error(
        'Usage: midnight-issue-voting register --issue <nr> --desc "<text>" --url https://github.com/<owner>/<repo>/issues/<nr> --admin-secret <64-hex>',
      );
    }
    const res = await upsertBallotIssue({
      network,
      origin,
      adminSecret,
      issueNumber,
      description,
      githubUrl,
      ...(contractAddress ? { contractAddress } : {}),
      ...(apiToken ? { apiToken } : {}),
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'moderate') {
    const adminSecret = readFlag(args, '--admin-secret') ?? process.env.VOTE_ADMIN_SECRET ?? '';
    const reason = readFlag(args, '--reason') ?? '';
    const pauseFlag = readFlag(args, '--pause');
    if (!adminSecret || !reason) {
      throw new Error(
        'Usage: midnight-issue-voting moderate (--issue <nr> --cancel-votes <n> [--disqualify] | --pause true|false) --reason "<text>" --admin-secret <64-hex>',
      );
    }
    if (pauseFlag !== undefined) {
      const res = await moderateBallot({
        network,
        origin,
        adminSecret,
        action: 'set_paused',
        paused: pauseFlag === 'true',
        reason,
        ...(contractAddress ? { contractAddress } : {}),
        ...(apiToken ? { apiToken } : {}),
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    const issueNumber = Number(readFlag(args, '--issue') ?? 0);
    const votesToCancel = Number(readFlag(args, '--cancel-votes') ?? 0);
    const disqualify = args.includes('--disqualify');
    const res = await moderateBallot({
      network,
      origin,
      adminSecret,
      action: 'cancel_votes',
      issueNumber,
      votesToCancel,
      disqualify,
      reason,
      ...(contractAddress ? { contractAddress } : {}),
      ...(apiToken ? { apiToken } : {}),
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'vote') {
    const issueNumber = Number(readFlag(args, '--issue') ?? 0);
    const seed = readFlag(args, '--ed25519-seed') ?? process.env.VOTER_ED25519_SEED ?? '';
    if (!issueNumber || !seed) {
      throw new Error(
        'Usage: midnight-issue-voting vote --issue <nr> --ed25519-seed <64-hex> [--network preview|mainnet]',
      );
    }
    const ballot = await fetchIssueBallot({
      network,
      origin,
      ...(contractAddress ? { contractAddress } : {}),
    });
    if (!ballot.contractAddress) {
      throw new Error(`No voting contract is deployed on ${network} yet`);
    }
    const issueObj = ballot.issues.find((i) => i.issueNumber === issueNumber);
    if (!issueObj) {
      throw new Error(`Issue #${issueNumber} is not registered on this ballot`);
    }
    const hdr = ballot.contractHeader;
    const challenge = buildVoteSignChallenge({
      network: ballot.network,
      contractAddress: ballot.contractAddress,
      issueNumber,
      roundNumber: hdr?.roundNumber ?? 0,
      githubUrl: issueObj.githubUrl,
      ...(hdr
        ? {
            contractSpec: hdr.contractSpec,
            ballotTitle: hdr.ballotTitle,
            canonicalDomain: hdr.canonicalDomain,
          }
        : {}),
      votingDeadlineIso: ballot.votingDeadlineIso,
    });
    const signed = signVoteWithEd25519Seed(seed, challenge);
    const res = await castSponsoredIssueVote({
      network,
      origin,
      issueNumber,
      challenge,
      signature: signed.signature,
      verifyingKey: signed.verifyingKey,
      scheme: signed.scheme,
      contractAddress: ballot.contractAddress,
      ...(apiToken ? { apiToken } : {}),
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  console.log(
    [
      'midnight-issue-voting — Zero-DUST On-Chain GitHub Issue Voting on Midnight Network',
      '',
      'Commands:',
      '  chart                                  Fetch & display live on-chain leaderboard chart',
      '  rounds                                 List official announced competition rounds & count',
      '  vote --issue <nr> --ed25519-seed <hex> Sign & submit a 0-DUST ZK vote on Midnight',
      '  register --issue <nr> --desc "..." --url <github-url> --admin-secret <hex>',
      '  moderate --issue <nr> --cancel-votes <n> --reason "..." --admin-secret <hex>',
      '',
      'Options:',
      '  --network preview|mainnet              Target Midnight network (default: preview)',
      '  --origin https://night.dariait.com           DARIA gateway origin',
      '  --json                                 Output raw JSON for chart/rounds',
    ].join('\n'),
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
