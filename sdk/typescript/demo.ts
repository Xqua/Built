/**
 * Built SDK — comprehensive demo script
 *
 * Exercises every exported function from @built/client against two live
 * Built instances (A: localhost:8001, B: localhost:8002).
 *
 * Run:  npm run demo
 * Exit: 0 all pass  /  1 any failure
 */

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — demo lives outside tsconfig rootDir; tsx compiles it directly
import {
  // federation
  getNodeInfo,
  getWebFinger,
  // actors
  signup,
  login,
  getActorJson,
  getActorAP,
  getFollowers,
  getFollowing,
  followActor,
  getOutbox,
  getBuiltList,
  // models
  createModel,
  getModel,
  getModelAP,
  getModelVersion,
  listModelVersions,
  publishVersion,
  submitBuilt,
  pinModel,
  createRemix,
  // search
  searchModels,
} from './src/index.js';

// ── Configuration ──────────────────────────────────────────────────────────────
const BASE_A = 'http://localhost:8001';
const BASE_B = 'http://localhost:8002';
const INSTANCE_DOMAIN_A = 'a.built.local:8000';

// Timestamp suffix so re-runs don't clash
const ts = Date.now().toString().slice(-6);
const usernameA = `sdkleo${ts}`;
const usernameB = `sdktest${ts}`;
const password = 'SdkDemo!2024';

// ── Counters ───────────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;

// ── Helpers ────────────────────────────────────────────────────────────────────
function section(msg: string) {
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${msg}`);
  console.log('─'.repeat(60));
}

function pass(msg: string, detail?: unknown) {
  passed++;
  const suffix = detail !== undefined ? `  → ${JSON.stringify(detail)}` : '';
  console.log(`  ✓  ${msg}${suffix}`);
}

function fail(msg: string, detail?: unknown) {
  failed++;
  const suffix = detail !== undefined ? `  → ${JSON.stringify(detail)}` : '';
  console.error(`  ✗  ${msg}${suffix}`);
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Assert helper — returns false (and calls fail) if condition is not met. */
function assert(condition: boolean, msgPass: string, msgFail: string, detail?: unknown): boolean {
  if (condition) {
    pass(msgPass, detail);
    return true;
  }
  fail(msgFail, detail);
  return false;
}

// ── State carried between sections ────────────────────────────────────────────
let tokenA = '';
let tokenB = '';
let modelSlug = '';
let modelApUrl = '';
let actorApUrlA = '';

// ── MAIN ───────────────────────────────────────────────────────────────────────
async function main() {
  console.log('\nBuilt TypeScript SDK — demo');
  console.log(`Instance A : ${BASE_A}  (${INSTANCE_DOMAIN_A})`);
  console.log(`Instance B : ${BASE_B}`);
  console.log(`Username A : ${usernameA}`);
  console.log(`Username B : ${usernameB}`);

  // ── Section 1: Federation discovery ────────────────────────────────────────
  section('1 · Federation discovery');

  {
    const { data, error } = await getNodeInfo(BASE_A);
    assert(
      !error && !!data && data.software !== undefined,
      `getNodeInfo(A) → software="${(data?.software as Record<string, unknown>)?.name}"`,
      'getNodeInfo(A) failed',
      error ?? undefined,
    );
  }

  {
    const { data, error } = await getNodeInfo(BASE_B);
    assert(
      !error && !!data && data.software !== undefined,
      `getNodeInfo(B) → software="${(data?.software as Record<string, unknown>)?.name}"`,
      'getNodeInfo(B) failed',
      error ?? undefined,
    );
  }

  {
    const resource = `acct:leo@${INSTANCE_DOMAIN_A}`;
    const { data, error } = await getWebFinger(BASE_A, resource);
    assert(
      !error && !!data,
      `getWebFinger(A, "${resource}") → subject="${data?.subject}"`,
      `getWebFinger(A, "${resource}") failed`,
      error ?? undefined,
    );
  }

  // ── Section 2: Auth ─────────────────────────────────────────────────────────
  section('2 · Auth — signup & login');

  {
    const { data, error } = await signup(BASE_A, {
      username: usernameA,
      display_name: `SDK Leo ${ts}`,
      password,
      email: `${usernameA}@example.com`,
    });
    if (assert(!error && !!data?.access_token, `signup(A, ${usernameA})`, `signup(A, ${usernameA}) failed`, error ?? undefined)) {
      tokenA = data!.access_token;
    }
  }

  {
    const { data, error } = await signup(BASE_B, {
      username: usernameB,
      display_name: `SDK Test ${ts}`,
      password,
      email: `${usernameB}@example.com`,
    });
    if (assert(!error && !!data?.access_token, `signup(B, ${usernameB})`, `signup(B, ${usernameB}) failed`, error ?? undefined)) {
      tokenB = data!.access_token;
    }
  }

  {
    const { data, error } = await login(BASE_A, { username: usernameA, password });
    assert(
      !error && !!data?.access_token,
      `login(A, ${usernameA}) — credentials verified`,
      `login(A, ${usernameA}) failed`,
      error ?? undefined,
    );
    if (data?.access_token) tokenA = data.access_token;
  }

  {
    const { data, error } = await login(BASE_B, { username: usernameB, password });
    assert(
      !error && !!data?.access_token,
      `login(B, ${usernameB}) — credentials verified`,
      `login(B, ${usernameB}) failed`,
      error ?? undefined,
    );
    if (data?.access_token) tokenB = data.access_token;
  }

  // ── Section 3: Actor read ───────────────────────────────────────────────────
  section('3 · Actor read');

  {
    const { data, error } = await getActorJson(usernameA, BASE_A);
    if (assert(!error && !!data, `getActorJson(A, ${usernameA})`, `getActorJson(A, ${usernameA}) failed`, error ?? undefined)) {
      // Save AP URL for follow step
      actorApUrlA = (data as Record<string, unknown>).ap_url as string ?? `${BASE_A}/users/${usernameA}`;
    }
  }

  {
    const { data, error } = await getActorAP(usernameA, BASE_A);
    const hasPublicKey = !!data && typeof (data as Record<string, unknown>).publicKey === 'object';
    assert(
      !error && !!data && (data as Record<string, unknown>).type === 'Person',
      `getActorAP(A, ${usernameA}) — type=Person, publicKey=${hasPublicKey}`,
      `getActorAP(A, ${usernameA}) failed`,
      error ?? undefined,
    );
    // Grab canonical AP id for follow step
    if (data?.id) actorApUrlA = data.id as string;
  }

  {
    const { data, error } = await getFollowers(usernameA, BASE_A);
    const total = (data as Record<string, unknown> | undefined)?.totalItems;
    assert(!error && !!data, `getFollowers(A, ${usernameA}) — totalItems=${total}`, `getFollowers(A) failed`, error ?? undefined);
  }

  {
    const { data, error } = await getFollowing(usernameA, BASE_A);
    const total = (data as Record<string, unknown> | undefined)?.totalItems;
    assert(!error && !!data, `getFollowing(A, ${usernameA}) — totalItems=${total}`, `getFollowing(A) failed`, error ?? undefined);
  }

  {
    const { data, error } = await getOutbox(usernameA, BASE_A);
    const total = (data as Record<string, unknown> | undefined)?.totalItems;
    assert(!error && !!data, `getOutbox(A, ${usernameA}) — totalItems=${total} (expect 0)`, `getOutbox(A) failed`, error ?? undefined);
  }

  {
    const { data, error } = await getBuiltList(usernameA, BASE_A);
    const total = (data as Record<string, unknown> | undefined)?.totalItems;
    assert(!error && !!data, `getBuiltList(A, ${usernameA}) — totalItems=${total} (expect 0)`, `getBuiltList(A) failed`, error ?? undefined);
  }

  // ── Section 4: Follow ───────────────────────────────────────────────────────
  section('4 · Follow');

  if (tokenB && actorApUrlA) {
    // Build the actor AP URL for A (use the id we got from getActorAP, or construct it)
    const targetUrl = actorApUrlA.startsWith('http') ? actorApUrlA : `${BASE_A}/users/${usernameA}`;
    const { data, error } = await followActor(BASE_B, usernameB, targetUrl, tokenB);
    assert(!error, `followActor(B→A: ${usernameB} follows ${usernameA})`, `followActor failed`, error ?? undefined);

    console.log('    (waiting 8 s for federation delivery queue…)');
    await sleep(8000);

    const { data: fData, error: fErr } = await getFollowers(usernameA, BASE_A);
    const total = Number((fData as Record<string, unknown> | undefined)?.totalItems ?? 0);
    assert(!fErr && total >= 1, `getFollowers(A) after follow — totalItems=${total} (expect ≥1)`, `getFollowers(A) after follow — expected ≥1, got ${total}`, fErr ?? undefined);
  } else {
    fail('followActor skipped — missing token or actorApUrl');
  }

  // ── Section 5: Model publish ────────────────────────────────────────────────
  section('5 · Model publish');

  if (tokenA) {
    const fileContent = Buffer.from('FAKE_FCSTD_CONTENT_FOR_SDK_DEMO_V1');
    const file = new File([fileContent], 'demo.fcstd', { type: 'application/x-freecad' });

    const { data, error } = await createModel(
      BASE_A,
      usernameA,
      {
        name: 'SDK Demo Bracket',
        description: 'A demo model created by the TypeScript SDK',
        license: 'CC-BY-SA-4.0',
        format: 'FCStd',
        tags: 'sdk,demo,bracket',
        file: file as unknown as string,
      },
      tokenA,
    );

    if (assert(!error && !!data, `createModel(A) — "SDK Demo Bracket"`, `createModel(A) failed`, error ?? undefined)) {
      modelSlug = (data as Record<string, unknown>).url?.toString().split('/').pop() as string;
      // URL looks like /users/username/model-slug — slug is the last segment
      const urlParts = ((data as Record<string, unknown>).url as string ?? '').split('/');
      modelSlug = urlParts[urlParts.length - 1] ?? modelSlug;
      pass(`  model slug resolved: "${modelSlug}"`);
    }
  } else {
    fail('createModel skipped — no tokenA');
  }

  if (modelSlug) {
    const { data, error } = await getModel(BASE_A, usernameA, modelSlug);
    const fmt = (data as Record<string, unknown> | undefined)?.format;
    const lic = (data as Record<string, unknown> | undefined)?.license;
    assert(
      !error && !!data && fmt === 'FCStd' && lic === 'CC-BY-SA-4.0',
      `getModel(A) — format=${fmt}, license=${lic}`,
      `getModel(A) failed or wrong fields`,
      error ?? undefined,
    );
  }

  if (modelSlug) {
    const { data, error } = await getModelAP(BASE_A, usernameA, modelSlug);
    const typeArr = (data as Record<string, unknown> | undefined)?.type;
    const hasAttachment = Array.isArray((data as Record<string, unknown> | undefined)?.attachment);
    assert(
      !error && !!data && Array.isArray(typeArr) && (typeArr as string[]).includes('Model'),
      `getModelAP(A) — type includes "Model", attachment=${hasAttachment}`,
      `getModelAP(A) failed`,
      error ?? undefined,
    );
    if (data?.id) modelApUrl = data.id as string;
  }

  // ── Section 6: Versioning ───────────────────────────────────────────────────
  section('6 · Versioning');

  if (modelSlug) {
    const { data, error } = await getModelVersion(BASE_A, usernameA, modelSlug, 1);
    const ver = (data as Record<string, unknown> | undefined)?.version;
    assert(!error && !!data && ver === 1, `getModelVersion(A, v1) — version=${ver}`, `getModelVersion(A, v1) failed`, error ?? undefined);
  }

  if (modelSlug) {
    const { data, error } = await listModelVersions(BASE_A, usernameA, modelSlug);
    const d = data as Record<string, unknown> | undefined;
    const total = Number(d?.totalItems ?? (Array.isArray(data) ? data.length : 0));
    assert(!error && !!data, `listModelVersions(A) — totalItems=${total} (expect ≥1)`, `listModelVersions(A) failed`, error ?? undefined);
  }

  if (modelSlug && tokenA) {
    const fileV2 = new File(
      [Buffer.from('FAKE_FCSTD_CONTENT_FOR_SDK_DEMO_V2_UPDATED')],
      'demo-v2.fcstd',
      { type: 'application/x-freecad' },
    );
    const { data, error } = await publishVersion(
      BASE_A,
      usernameA,
      modelSlug,
      {
        body: { changelog: 'Version 2 — SDK demo update' },
        file: fileV2 as unknown as string,
      },
      tokenA,
    );
    const ver = (data as Record<string, unknown> | undefined)?.version;
    assert(!error && !!data && ver === 2, `publishVersion(A, v2) — version=${ver}`, `publishVersion(A, v2) failed`, error ?? undefined);
  }

  if (modelSlug) {
    const { data, error } = await listModelVersions(BASE_A, usernameA, modelSlug);
    const d = data as Record<string, unknown> | undefined;
    const total = Number(d?.totalItems ?? (Array.isArray(data) ? data.length : 0));
    assert(!error && !!data && total >= 2, `listModelVersions(A) after v2 — totalItems=${total} (expect ≥2)`, `listModelVersions(A) v2 failed or <2 versions`, error ?? undefined);
  }

  if (modelSlug) {
    const { data, error } = await getModelVersion(BASE_A, usernameA, modelSlug, 2);
    const ver = (data as Record<string, unknown> | undefined)?.version;
    assert(!error && !!data && ver === 2, `getModelVersion(A, v2) — version=${ver}`, `getModelVersion(A, v2) failed`, error ?? undefined);
  }

  // ── Section 7: Social ───────────────────────────────────────────────────────
  section('7 · Social (submitBuilt, pinModel)');

  if (tokenA && modelApUrl) {
    const now = new Date().toISOString();
    // The actor in the activity can be from any instance; auth is validated by the
    // model's instance (A). We use tokenA since the /built endpoint is on instance A.
    const actorUrl = `${BASE_B}/users/${usernameB}`;
    const { data, error } = await submitBuilt(
      BASE_A,
      usernameA,
      modelSlug,
      {
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://built.xqua.org/ns/v1',
        ],
        id: `${actorUrl}/built/${now}`,
        actor: actorUrl,
        published: now,
        type: ['Object', 'Built'],
        object: modelApUrl,
        notes: 'Printed with the SDK demo script',
      },
      tokenA,
    );
    assert(!error, `submitBuilt(A, ${usernameA}/${modelSlug})`, `submitBuilt failed`, error ?? undefined);
  } else {
    fail(`submitBuilt skipped — tokenA=${!!tokenA}, modelApUrl="${modelApUrl}"`);
  }

  if (tokenA && modelSlug) {
    const { data, error } = await pinModel(BASE_A, usernameA, modelSlug, tokenA);
    assert(!error, `pinModel(A, ${usernameA}/${modelSlug})`, `pinModel failed`, error ?? undefined);

    console.log('    (waiting 4 s for IPFS pin + Mirror activity…)');
    await sleep(4000);
  } else {
    fail(`pinModel skipped — tokenB=${!!tokenB}`);
  }

  // ── Section 8: Remix ────────────────────────────────────────────────────────
  section('8 · Remix');

  let remixSlug = '';
  // createRemix posts to the source model's instance.
  // The endpoint constructs parent_model_url from its own base URL + username/slug,
  // so we call it on A (where the source model lives) to get a correct derived_from.
  if (tokenA && modelSlug) {
    const remixFile = new File(
      [Buffer.from('FAKE_FCSTD_REMIX_CONTENT_FOR_SDK_DEMO')],
      'demo-remix.fcstd',
      { type: 'application/x-freecad' },
    );
    const { data, error } = await createRemix(
      BASE_A,
      usernameA,
      modelSlug,
      {
        body: {
          name: 'SDK Demo Bracket Remix',
          description: 'A remix created by the TypeScript SDK demo',
          license: 'CC-BY-SA-4.0',
          format: 'FCStd',
          tags: ['sdk', 'remix', 'demo'],
        },
        file: remixFile as unknown as string,
      },
      tokenA,
    );

    if (assert(!error && !!data, `createRemix(A, ${usernameA})`, `createRemix failed`, error ?? undefined)) {
      const urlParts = ((data as Record<string, unknown>).url as string ?? '').split('/');
      remixSlug = urlParts[urlParts.length - 1];
      const derivedFrom = (data as Record<string, unknown>).derived_from;
      assert(
        !!derivedFrom,
        `createRemix — derived_from="${derivedFrom}"`,
        `createRemix — derived_from is not set`,
      );
    }
  } else {
    fail(`createRemix skipped — tokenA=${!!tokenA}`);
  }

  if (remixSlug) {
    const { data, error } = await getModel(BASE_A, usernameA, remixSlug);
    const derivedFrom = (data as Record<string, unknown> | undefined)?.derived_from;
    assert(
      !error && !!derivedFrom,
      `getModel(remix on A) — derived_from="${derivedFrom}"`,
      `getModel(remix) failed or derived_from missing`,
      error ?? undefined,
    );
  }

  // ── Section 9: Search ───────────────────────────────────────────────────────
  section('9 · Search');
  // Wait briefly for the search index to be updated after model creation.
  console.log('    (waiting 2 s for search index…)');
  await sleep(2000);

  {
    const { data, error } = await searchModels(BASE_A, 'SDK Demo');
    // Search response uses "results" or "items" key; total may be "total" or "totalItems"
    const d = data as Record<string, unknown> | undefined;
    const results = (d?.results ?? d?.items) as unknown[] | undefined;
    const total = Number(d?.total ?? d?.totalItems ?? 0);
    const count = Array.isArray(results) ? results.length : total;
    const expectAtLeastOne = !!modelSlug;
    assert(
      !error && !!data && (!expectAtLeastOne || total >= 1),
      `searchModels(A, "SDK Demo") — total=${total}${expectAtLeastOne ? ' (expect ≥1)' : ''}`,
      `searchModels(A, "SDK Demo") failed${expectAtLeastOne ? ' or 0 results' : ''}`,
      error ?? undefined,
    );
  }

  {
    const { data, error } = await searchModels(BASE_A, 'SDK Demo', { format: 'FCStd' });
    const d = data as Record<string, unknown> | undefined;
    const total = Number(d?.total ?? d?.totalItems ?? 0);
    assert(
      !error && !!data,
      `searchModels(A, "SDK Demo", format=FCStd) — total=${total}`,
      `searchModels format filter failed`,
      error ?? undefined,
    );
  }

  {
    const { data, error } = await searchModels(BASE_A, 'SDK Demo', { license: 'CC-BY-SA-4.0' });
    const d = data as Record<string, unknown> | undefined;
    const total = Number(d?.total ?? d?.totalItems ?? 0);
    assert(
      !error && !!data,
      `searchModels(A, "SDK Demo", license=CC-BY-SA-4.0) — total=${total}`,
      `searchModels license filter failed`,
      error ?? undefined,
    );
  }

  // ── Section 10: Post-social actor state ────────────────────────────────────
  section('10 · Post-social actor state');

  {
    const { data, error } = await getFollowers(usernameA, BASE_A);
    const total = Number((data as Record<string, unknown> | undefined)?.totalItems ?? 0);
    // Only assert ≥1 if we successfully ran followActor (i.e. tokenB was set)
    const followRan = !!tokenB;
    assert(
      !error && (!followRan || total >= 1),
      `getFollowers(A, ${usernameA}) — totalItems=${total}${followRan ? ' (expect ≥1)' : ''}`,
      `getFollowers post-social failed`,
      error ?? undefined,
    );
  }

  {
    const { data, error } = await getFollowing(usernameB, BASE_B);
    const total = Number((data as Record<string, unknown> | undefined)?.totalItems ?? 0);
    // B's following count may lag if the AP Accept hasn't been processed yet.
    // We accept 0 or ≥1 — the key check is that the endpoint responds without error.
    assert(
      !error && !!data,
      `getFollowing(B, ${usernameB}) — totalItems=${total} (federation may lag)`,
      `getFollowing(B) endpoint error`,
      error ?? undefined,
    );
  }

  {
    const { data, error } = await getOutbox(usernameA, BASE_A);
    const total = Number((data as Record<string, unknown> | undefined)?.totalItems ?? 0);
    assert(!error && !!data, `getOutbox(A, ${usernameA}) — totalItems=${total}`, `getOutbox post-social failed`, error ?? undefined);
  }

  {
    const { data, error } = await getBuiltList(usernameA, BASE_A);
    const total = Number((data as Record<string, unknown> | undefined)?.totalItems ?? 0);
    assert(!error && !!data, `getBuiltList(A, ${usernameA}) — totalItems=${total}`, `getBuiltList post-social failed`, error ?? undefined);
  }

  // ── Summary ─────────────────────────────────────────────────────────────────
  console.log(`\n${'═'.repeat(60)}`);
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  console.log('═'.repeat(60));

  if (failed > 0) {
    console.error('\nDemo FAILED — see ✗ lines above.\n');
    process.exit(1);
  } else {
    console.log('\nDemo PASSED — all SDK functions exercised successfully.\n');
    process.exit(0);
  }
}

main().catch((err: unknown) => {
  console.error('Unexpected error in demo:', err);
  process.exit(1);
});
