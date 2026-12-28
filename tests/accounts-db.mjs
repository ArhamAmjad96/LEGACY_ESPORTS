// Isolated PostgreSQL check of the scoped role model. It builds the old
// 3-role staff data with the first migration, applies the role migration on
// top of it, then checks every role boundary. Nothing touches a real database.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const people = {
  founder: id(1),
  admin: id(2),
  organizer: id(3),
  organizerTwo: id(4),
  fan: id(5),
  leader: id(10),
  p1: id(11),
  p2: id(12),
  p3: id(13),
  p4: id(14),
  ta: id(20),
  referee: id(21),
};
const email = (who) => `${who.toLowerCase()}@legacy.test`;
const migration = (name) =>
  readFile(
    new URL(`../packages/database/migrations/${name}/migration.sql`, import.meta.url),
    "utf8",
  );
const rows = async (sql, params) => (await db.query(sql, params)).rows;
const value = async (sql, params) => Object.values((await rows(sql, params))[0])[0];

async function as(who) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [people[who]]);
  await db.exec("set role authenticated");
}
async function asVisitor() {
  await db.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
}
async function asOperator() {
  await db.exec("reset role; select set_config('request.jwt.claim.sub','',false)");
}

try {
  // Supabase-like auth schema.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role auth_service;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon, authenticated, auth_service;
    grant insert on auth.users to auth_service;
  `);
  for (const who of ["founder", "admin", "organizer", "organizerTwo", "fan"])
    await db.query("insert into auth.users(id,email) values ($1,$2)", [people[who], email(who)]);

  // ---------- Old 3-role data ----------
  await db.exec(await migration("202612190001_accounts"));
  await db.query(
    "insert into public.staff_accounts(user_id,email,display_name,role) values ($1,$2,'Founder','super_admin')",
    [people.founder, email("founder")],
  );
  await as("founder");
  await db.query("select public.manage_staff('assign',$1,$2,'Lead Admin','admin')", [people.admin, email("admin")]);
  await db.query("select public.manage_staff('assign',$1,$2,'Main Organizer','organizer')", [people.organizer, email("organizer")]);
  await db.query("select public.manage_staff('assign',$1,$2,'Guest Organizer','organizer')", [people.organizerTwo, email("organizerTwo")]);

  await as("organizer");
  const legacyPlayers = ["zain", "bilal", "hamza", "ali", "umar"];
  for (const [i, handle] of legacyPlayers.entries())
    await db.query("select public.save_player($1,$2,$2,'Roam','',$3,'1234','')", [handle, handle.toUpperCase(), String(100000 + i)]);
  const abyss = await value("select public.create_squad('abyss','Abyss','ABY','')");
  for (const handle of legacyPlayers)
    await db.query("select public.manage_squad($1,'add',$2,'player','starter')", [abyss, handle]);
  const legacyArena = await value("select public.create_organization('legacy-arena','Legacy Arena','Official host')");
  const winterCup = await value(
    "select public.save_tournament('winter-cup','Winter Cup',$1,'Mobile Legends: Bang Bang','Registration Open','',16,'2026-12-28','',true)",
    [legacyArena],
  );
  await db.query(
    "select public.save_tournament('secret-draft','Secret Draft',$1,'Mobile Legends: Bang Bang','Upcoming','',16,null,'',false)",
    [legacyArena],
  );

  await asOperator();
  const auditBefore = await value("select count(*)::int from public.audit_logs");

  // ---------- Role migration ----------
  await db.exec(await migration("202612270001_scoped_roles"));

  // Old roles mapped, nothing deleted.
  assert.deepEqual(
    await rows("select user_id, role, permissions from public.platform_roles order by role desc"),
    [
      { user_id: people.founder, role: "super_admin", permissions: [] },
      { user_id: people.admin, role: "platform_staff", permissions: ["users", "organizations", "tournaments", "players", "audit"] },
    ],
  );
  assert.deepEqual(
    await rows("select organization_id, user_id, role from public.organization_members"),
    [{ organization_id: legacyArena, user_id: people.organizer, role: "org_admin" }],
  );
  assert.equal(
    await value("select count(*)::int from public.tournament_staff where user_id = $1 and role = 'tournament_admin'", [people.organizer]),
    2,
  );
  assert.deepEqual(await rows("select squad_id, user_id from public.squad_leaders"), [{ squad_id: abyss, user_id: people.organizer }]);
  assert.equal(await value("select count(*)::int from public.accounts"), 5, "every auth user has an account");
  assert.equal(await value("select legacy_staff_role from public.accounts where user_id = $1", [people.organizer]), "organizer");
  assert.equal(await value("select created_by from public.organizations where id = $1", [legacyArena]), people.organizer);
  assert.equal(await value("select count(*)::int from public.audit_logs"), auditBefore, "audit history kept");
  assert.equal(await value("select count(*)::int from public.tournaments"), 2);
  assert.equal(await value("select count(*)::int from public.player_profiles"), 5);
  assert.equal(
    await value(`select count(*)::int from information_schema.columns
                 where table_schema = 'public' and (column_name ilike '%owner%' or table_name ilike '%owner%')`),
    0,
    "no owner columns remain",
  );
  assert.equal(
    await value(`select count(*)::int from pg_constraint c join pg_namespace n on n.oid = c.connamespace
                 where n.nspname = 'public' and pg_get_constraintdef(c.oid) ilike '%organizer%'`),
    0,
    "no constraint allows the retired organizer role",
  );

  // ---------- New sign-ups become Players, never platform roles ----------
  await db.exec("set role auth_service");
  for (const who of ["leader", "p1", "p2", "p3", "p4", "ta", "referee"])
    await db.query("insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3)", [
      people[who],
      email(who),
      JSON.stringify({ display_name: who.toUpperCase(), role: "super_admin", permissions: ["users"] }),
    ]);
  await asOperator();
  assert.equal(await value("select count(*)::int from public.accounts"), 12);
  assert.equal(await value("select count(*)::int from public.platform_roles"), 2);
  await as("leader");
  const leaderAccess = await value("select public.my_access()");
  assert.equal(leaderAccess.platform_role, null);
  assert.deepEqual(leaderAccess.organizations, []);
  assert.equal(leaderAccess.display_name, "LEADER");

  // ---------- Nobody can promote themselves ----------
  await assert.rejects(db.query("select public.set_platform_staff($1,array['users'],'grant')", [email("leader")]), /Super Admin access required/);
  await assert.rejects(db.query("insert into public.platform_roles(user_id,role) values ($1,'super_admin')", [people.leader]), /permission denied/);
  await assert.rejects(db.query("insert into public.organization_members(organization_id,user_id) values ($1,$2)", [legacyArena, people.leader]), /permission denied/);
  await assert.rejects(db.query("update public.accounts set suspended = false"), /permission denied/);
  await assert.rejects(db.query("select public.manage_org_admin($1,$2,'add')", [legacyArena, email("leader")]), /Organization Admin access required/);
  await assert.rejects(db.query("select public.account_name('x',null)"), /permission denied/);
  await as("admin");
  await assert.rejects(db.query("select public.set_platform_staff($1,array['users'],'grant')", [email("p1")]), /Super Admin access required/);
  await as("founder");
  await assert.rejects(db.query("select public.set_platform_staff($1,array['users'],'grant')", [email("founder")]), /own platform role/);
  await assert.rejects(db.query("select public.set_platform_staff($1,array['root'],'grant')", [email("fan")]), /Unknown permission/);

  // ---------- Organization Admin, hosting entitlements and isolation ----------
  await as("organizer");
  const springCup = [null, "spring-cup", "Spring Cup", legacyArena, "Mobile Legends: Bang Bang", "Registration Open", "", 16, null, "", true];
  const saveTournament = "select public.save_tournament($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)";
  await assert.rejects(db.query(saveTournament, springCup), /No hosting entitlement left/);
  await assert.rejects(db.query(saveTournament, [null, "own-cup", "Own Cup", null, "MLBB", "Upcoming", "", 8, null, "", false]), /Only the Super Admin or Platform Staff/);
  const request = await value("select public.request_hosting($1,'Spring Cup','Weekend event')", [legacyArena]);
  await as("p1");
  await assert.rejects(db.query("select public.review_hosting($1,'approve')", [request]), /Hosting permission required/);
  await as("founder");
  await db.query("select public.review_hosting($1,'approve')", [request]);
  await as("organizer");
  const spring = await value(saveTournament, springCup);
  await assert.rejects(db.query(saveTournament, [null, "summer-cup", "Summer Cup", legacyArena, "MLBB", "Upcoming", "", 16, null, "", false]), /No hosting entitlement left/);
  assert.equal(await value("select tournament_id from public.hosting_entitlements"), spring);

  await as("organizerTwo");
  const rival = await value("select public.create_organization('rival-org','Rival Org','')");
  await assert.rejects(db.query("select public.update_organization($1,'Hijacked','')", [legacyArena]), /Organization Admin access required/);
  await assert.rejects(db.query("select public.manage_org_admin($1,$2,'add')", [legacyArena, email("organizerTwo")]), /Organization Admin access required/);
  await assert.rejects(db.query(saveTournament, [null, "stolen", "Stolen", legacyArena, "MLBB", "Upcoming", "", 16, null, "", false]), /Organization Admin access required/);
  await assert.rejects(db.query(saveTournament, [winterCup, "winter-cup", "Hijacked", legacyArena, "MLBB", "Upcoming", "", 16, null, "", true]), /Tournament access required/);
  await assert.rejects(db.query("select * from public.scope_people('organization',$1)", [legacyArena]), /Access denied/);
  assert.deepEqual(await rows("select organization_id from public.organization_members"), [{ organization_id: rival }]);
  assert.equal(await value("select count(*)::int from public.hosting_requests"), 0);
  assert.deepEqual(await rows("select slug from public.tournaments order by slug"), [{ slug: "spring-cup" }, { slug: "winter-cup" }]);

  // Last active Organization Admin is protected.
  await as("organizer");
  await assert.rejects(db.query("select public.manage_org_admin($1,$2,'remove')", [legacyArena, email("organizer")]), /at least one active Organization Admin/);
  await db.query("select public.manage_org_admin($1,$2,'add')", [legacyArena, email("ta")]);
  await assert.rejects(db.query("select public.manage_org_admin($1,$2,'add')", [legacyArena, email("ta")]), /Already an Organization Admin/);
  await db.query("select public.manage_org_admin($1,$2,'remove')", [legacyArena, email("ta")]);
  await as("admin");
  await assert.rejects(db.query("select public.set_account_suspension($1,true)", [email("organizer")]), /last active Organization Admin/);
  await assert.rejects(db.query("select public.set_account_suspension($1,true)", [email("founder")]), /Super Admin account is protected/);

  // ---------- Tournament Admin ----------
  await as("organizer");
  await db.query("select public.assign_tournament_staff($1,$2,'tournament_admin','add')", [spring, email("ta")]);
  await as("ta");
  assert.equal((await value("select public.my_access()")).tournaments[0].role, "tournament_admin");
  await db.query(saveTournament, [spring, "spring-cup", "Spring Cup 2027", legacyArena, "Mobile Legends: Bang Bang", "Registration Open", "", 16, null, "", true]);
  await assert.rejects(db.query(saveTournament, [spring, "spring-cup", "Moved", rival, "MLBB", "Upcoming", "", 16, null, "", true]), /move a tournament/);
  await assert.rejects(db.query("select public.assign_tournament_staff($1,$2,'tournament_admin','add')", [spring, email("p1")]), /Only an Organization Admin/);
  await assert.rejects(db.query(saveTournament, [winterCup, "winter-cup", "Hijacked", legacyArena, "MLBB", "Upcoming", "", 16, null, "", true]), /Tournament access required/);
  await db.query("select public.assign_tournament_staff($1,$2,'referee','add')", [spring, email("referee")]);

  // ---------- Players, Squad Leaders, invites and registrations ----------
  const profile = "select public.save_my_profile($1,$2,$2,'Jungle','',$3,'5555','')";
  for (const [i, who] of ["leader", "p1", "p2", "p3", "p4"].entries()) {
    await as(who);
    await db.query(profile, [who + "-mlbb", who.toUpperCase(), String(900000 + i)]);
  }
  await as("leader");
  const nova = await value("select public.create_squad('nova','Nova','NOV','')");
  assert.deepEqual((await value("select public.my_access()")).squads.map((s) => s.slug), ["nova"]);
  const invites = {};
  for (const who of ["p1", "p2", "p3", "p4"])
    invites[who] = await value("select public.invite_player($1,$2,'starter')", [nova, who + "-mlbb"]);
  await assert.rejects(db.query("select public.invite_player($1,'zain','starter')", [nova]), /no account yet/);
  await assert.rejects(db.query("select public.invite_player($1,'p1-mlbb','starter')", [nova]), /pending invite/);
  await assert.rejects(db.query("select public.manage_roster($1,'add','zain','player','starter')", [nova]), /Invite the player instead/);
  await as("p2");
  await assert.rejects(db.query("select public.invite_player($1,'zain','starter')", [nova]), /Squad Leader access required/);
  await assert.rejects(db.query("select public.respond_invite($1,true)", [invites.p1]), /Pending invite not found/);
  for (const who of ["p1", "p2", "p3", "p4"]) {
    await as(who);
    await db.query("select public.respond_invite($1,true)", [invites[who]]);
  }
  assert.equal(await value("select count(*)::int from public.squad_memberships where squad_id = $1 and left_at is null", [nova]), 5);

  await as("leader");
  await assert.rejects(db.query("select public.register_squad($1,$2)", [winterCup, abyss]), /Squad Leader access required/);
  const novaReg = await value("select public.register_squad($1,$2)", [spring, nova]);
  await assert.rejects(db.query("select public.register_squad($1,$2)", [spring, nova]), /already registered/);
  await as("organizer");
  const abyssReg = await value("select public.register_squad($1,$2)", [spring, abyss]);
  await as("p1");
  await assert.rejects(db.query("select public.review_registration($1,'approve')", [novaReg]), /Tournament Admin access required/);
  await as("ta");
  await db.query("select public.review_registration($1,'approve')", [novaReg]);
  await db.query("select public.review_registration($1,'approve')", [abyssReg]);
  const match = await value("select public.save_match($1,null,'Final',$2,$3,null)", [spring, nova, abyss]);
  await assert.rejects(db.query("select public.save_match($1,null,'Bad',$2,$2,null)", [spring, nova]), /two different squads/);

  // ---------- Private IDs follow scope ----------
  await as("referee");
  assert.equal(await value("select count(*)::int from public.player_private_ids"), 10);
  await as("ta");
  assert.equal(await value("select count(*)::int from public.player_private_ids"), 10);
  await as("p1");
  assert.equal(await value("select count(*)::int from public.player_private_ids"), 1);
  await as("fan");
  assert.equal(await value("select count(*)::int from public.player_private_ids"), 0);
  await as("organizerTwo");
  assert.equal(await value("select count(*)::int from public.player_private_ids"), 0);

  // ---------- Referee and independent verification ----------
  await as("p1");
  await assert.rejects(db.query("select public.referee_action($1,'checkin_a')", [match]), /Referee access required/);
  await as("referee");
  await db.query("select public.referee_action($1,'checkin_a')", [match]);
  await db.query("select public.referee_action($1,'checkin_b')", [match]);
  await assert.rejects(db.query("select public.referee_action($1,'submit',2,1,'http://insecure')", [match]), /match_results_evidence_url_check/);
  await db.query("select public.referee_action($1,'submit',2,1,'https://example.com/proof.png')", [match]);
  await db.query("select public.referee_action($1,'dispute',null,null,'','Late check-in by Abyss')", [match]);
  await assert.rejects(db.query("select public.review_match_result($1,'verify')", [match]), /Tournament Admin access required/);
  await as("ta");
  await assert.rejects(db.query("select public.review_match_result($1,'publish')", [match]), /Verify the result/);
  await db.query("select public.review_match_result($1,'verify')", [match]);
  await db.query("select public.review_match_result($1,'publish')", [match]);
  const rematch = await value("select public.save_match($1,null,'Showmatch',$2,$3,null)", [spring, nova, abyss]);
  await db.query("select public.referee_action($1,'submit',1,0)", [rematch]);
  await assert.rejects(db.query("select public.review_match_result($1,'verify')", [rematch]), /independent verification/);

  await asVisitor();
  assert.deepEqual(await rows("select score_a, score_b, result_published from public.matches where id = $1", [match]), [
    { score_a: 2, score_b: 1, result_published: true },
  ]);
  assert.equal(await value("select count(*)::int from public.tournament_registrations where status = 'approved'"), 2);
  await assert.rejects(db.query("select * from public.match_results"), /permission denied/);
  await assert.rejects(db.query("select * from public.platform_roles"), /permission denied/);
  await assert.rejects(db.query("select * from public.organization_members"), /permission denied/);
  await assert.rejects(db.query("select * from public.accounts"), /permission denied/);
  await assert.rejects(db.query("select * from public.player_private_ids"), /permission denied/);
  await assert.rejects(db.query("select public.create_squad('anon','Anon','ANN','')"), /permission denied/);
  await assert.rejects(db.query("select public.my_access()"), /permission denied/);
  assert.deepEqual(await rows("select slug from public.tournaments order by slug"), [{ slug: "spring-cup" }, { slug: "winter-cup" }]);

  // ---------- Squad leadership transfer ----------
  await as("leader");
  await db.query("select public.manage_squad_leader($1,$2,'transfer')", [nova, email("p1")]);
  await assert.rejects(db.query("select public.update_squad($1,'Nova','NOV','')", [nova]), /Squad Leader access required/);
  await as("p1");
  await db.query("select public.update_squad($1,'Nova Prime','NOV','')", [nova]);
  await assert.rejects(db.query("select public.manage_squad_leader($1,$2,'remove')", [nova, email("p1")]), /at least one Squad Leader/);

  // ---------- Suspension ----------
  await as("admin");
  await db.query("select public.set_account_suspension($1,true)", [email("p2")]);
  await as("p2");
  await assert.rejects(db.query("select public.leave_squad()"), /Active account required/);
  assert.equal(await value("select count(*)::int from public.player_private_ids"), 0);
  await as("admin");
  await db.query("select public.set_account_suspension($1,false)", [email("p2")]);
  await as("founder");
  await db.query("select public.set_account_suspension($1,true)", [email("organizer")]);
  await as("organizer");
  await assert.rejects(db.query("select public.update_organization($1,'Legacy Arena','')", [legacyArena]), /Active account required/);
  assert.equal(await value("select count(*)::int from public.organization_members"), 0);
  await as("founder");
  await db.query("select public.set_account_suspension($1,false)", [email("organizer")]);

  // ---------- Platform Staff permissions are explicit ----------
  await db.query("select public.set_platform_staff($1,array['support'],'grant')", [email("fan")]);
  await as("fan");
  assert.equal(await value("select count(*)::int from public.audit_logs"), 0, "no audit permission");
  await assert.rejects(db.query("select public.set_account_suspension($1,true)", [email("p3")]), /Users permission required/);
  await as("admin");
  assert.ok((await value("select count(*)::int from public.audit_logs where action like 'role:%'")) >= 8, "role changes are audited");
  await as("organizer");
  assert.equal(await value("select count(*)::int from public.audit_logs"), 0);
  await as("founder");
  await db.query("select public.set_platform_staff($1,null,'revoke')", [email("fan")]);
  assert.deepEqual((await rows("select role from public.scope_people('platform')")).map((r) => r.role), ["super_admin", "platform_staff"]);

  console.log(
    "Scoped roles: migration from the 3-role model, sign-up as Player, no self-promotion, organization isolation, hosting entitlements, last-admin protection, tournament, referee, squad and player permissions, private IDs and visitor read-only checks passed.",
  );

  // =================== Competition tools migration ===================
  await asOperator();
  // Supabase-like Storage schema.
  await db.exec(`
    create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean default false,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
      name text not null, owner uuid default auth.uid(), unique (bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
  `);
  await db.exec(await migration("202612280001_competition_tools"));
  assert.deepEqual(await rows("select id, public, file_size_limit::int as size from storage.buckets order by id"), [
    { id: "evidence", public: false, size: 10485760 },
    { id: "media", public: true, size: 2097152 },
  ]);
  assert.deepEqual(await rows("select stage, winner from public.matches where id = $1", [match]), [{ stage: "custom", winner: nova }]);

  // ---------- Groups and brackets ----------
  await as("founder");
  const cup = await value(saveTournament, [null, "stage-cup", "Stage Cup", null, "Mobile Legends: Bang Bang", "Ongoing", "", 16, null, "", true]);
  await asOperator(); // fixture squads; registration rules are covered above
  const seeds = [];
  for (const [i, tag] of ["ALP", "BRV", "CHR", "DLT", "ECH"].entries()) {
    const squad = await value("insert into public.squads(slug,name,tag) values ($1,$2,$3) returning id", [tag.toLowerCase() + "-squad", "Squad " + tag, tag]);
    await db.query(
      "insert into public.tournament_registrations(tournament_id,squad_id,status,created_at) values ($1,$2,'approved',now() + make_interval(secs => $3))",
      [cup, squad, i],
    );
    seeds.push(squad);
  }
  await as("ta");
  await assert.rejects(db.query("select public.generate_groups($1,2)", [cup]), /Tournament Admin access required/);
  await as("organizerTwo");
  await assert.rejects(db.query("select public.generate_bracket($1)", [cup]), /Tournament Admin access required/);
  await as("founder");
  await assert.rejects(db.query("select public.generate_groups($1,3)", [cup]), /at least 2 approved squads/);
  await assert.rejects(db.query("select public.generate_groups($1,2,2)", [cup]), /Series length/);
  assert.equal(await value("select public.generate_groups($1,2)", [cup]), 4);
  await assert.rejects(db.query("select public.generate_groups($1,2)", [cup]), /already has a group stage/);
  assert.deepEqual(
    await rows("select group_label, array_agg(squad_id order by seed) as squads from public.tournament_groups where tournament_id = $1 group by 1 order by 1", [cup]),
    [
      { group_label: "A", squads: [seeds[0], seeds[3], seeds[4]] },
      { group_label: "B", squads: [seeds[1], seeds[2]] },
    ],
    "snake seeding",
  );
  assert.equal(
    await value(`select count(distinct least(squad_a::text, squad_b::text) || greatest(squad_a::text, squad_b::text))::int
                 from public.matches where tournament_id = $1 and stage = 'group'`, [cup]),
    4,
    "every pair in a group meets once",
  );
  await assert.rejects(db.query("select public.generate_bracket($1,null,3,2)", [cup]), /Publish every group match result first/);
  // Squad A of each group match wins 1-0. The Super Admin may verify their own submission.
  for (const { id: m } of await rows("select id from public.matches where tournament_id = $1 and stage = 'group' order by round, id", [cup])) {
    await db.query("select public.referee_action($1,'submit',1,0)", [m]);
    await db.query("select public.review_match_result($1,'verify')", [m]);
    await db.query("select public.review_match_result($1,'publish')", [m]);
  }
  await asVisitor();
  const standings = await rows(`select group_label, squad_id, played, points, "position" from public.group_standings($1)`, [cup]);
  assert.equal(standings.length, 5);
  assert.deepEqual(standings.filter((s) => s.group_label === "B").map((s) => s.played), [1, 1]);
  assert.equal(await value("select count(*)::int from public.tournament_groups where tournament_id = $1", [cup]), 5);
  await as("founder");
  assert.equal(await value("select public.generate_bracket($1,null,3,2)", [cup]), 3);
  const top = (g, p) => standings.find((s) => s.group_label === g && s.position === p).squad_id;
  assert.deepEqual(
    await rows("select squad_a, squad_b from public.matches where tournament_id = $1 and stage = 'bracket' and bracket_round = 1 order by bracket_position", [cup]),
    [
      { squad_a: top("A", 1), squad_b: top("B", 2) },
      { squad_a: top("B", 1), squad_b: top("A", 2) },
    ],
    "group winners seeded apart",
  );
  await assert.rejects(db.query("select public.reset_stage($1,'group')", [cup]), /cannot be removed/);
  await db.query("select public.reset_stage($1,'bracket')", [cup]);
  assert.equal(await value("select public.generate_bracket($1)", [cup]), 7);
  assert.deepEqual(
    await rows("select round, count(*)::int as n from public.matches where tournament_id = $1 and stage = 'bracket' group by round order by min(bracket_round)", [cup]),
    [{ round: "Quarterfinal", n: 4 }, { round: "Semifinal", n: 2 }, { round: "Final", n: 1 }],
  );
  const bracket = await rows(
    "select id, bracket_round as r, bracket_position as p, squad_a, squad_b, status, winner from public.matches where tournament_id = $1 and stage = 'bracket' order by 2, 3",
    [cup],
  );
  assert.deepEqual(bracket.filter((m) => m.r === 1).map((m) => m.status), ["bye", "scheduled", "bye", "bye"], "top seeds get byes");
  const [semiOne, semiTwo] = bracket.filter((m) => m.r === 2);
  assert.deepEqual([semiOne.squad_a, semiOne.squad_b], [seeds[0], null]);
  assert.deepEqual([semiTwo.squad_a, semiTwo.squad_b], [seeds[1], seeds[2]]);
  const quarter = bracket.find((m) => m.r === 1 && m.p === 2);
  assert.deepEqual([quarter.squad_a, quarter.squad_b], [seeds[3], seeds[4]]);
  await assert.rejects(db.query("select public.referee_action($1,'checkin_a')", [semiOne.id]), /waiting for both squads/);
  await assert.rejects(db.query("select public.referee_action($1,'submit',1,1)", [quarter.id]), /needs a winner/);
  await assert.rejects(db.query("select public.save_match($1,$2,'Moved',$3,$4,null)", [cup, quarter.id, seeds[0], seeds[1]]), /part of a group or bracket/);
  await assert.rejects(db.query("select public.schedule_match($1,now(),3)", [bracket[0].id]), /already completed/);
  await db.query("select public.schedule_match($1,'2027-01-10 18:00+05',5)", [semiTwo.id]);
  await db.query("select public.referee_action($1,'submit',1,2)", [quarter.id]);
  await db.query("select public.review_match_result($1,'verify')", [quarter.id]);
  await db.query("select public.review_match_result($1,'publish')", [quarter.id]);
  assert.deepEqual(await rows("select squad_a, squad_b, best_of from public.matches where id = $1", [semiOne.id]), [
    { squad_a: seeds[0], squad_b: seeds[4], best_of: 3 },
  ], "winner advances");
  assert.equal(await value("select winner from public.matches where id = $1", [quarter.id]), seeds[4]);
  assert.equal(await value("select best_of from public.matches where id = $1", [semiTwo.id]), 5);
  await assert.rejects(db.query("select public.reset_stage($1,'bracket')", [cup]), /cannot be removed/);

  // ---------- Announcements ----------
  const save = "select public.save_announcement($1,$2,$3,$4,$5,$6,$7)";
  await as("organizerTwo");
  await assert.rejects(db.query(save, [null, "organization", legacyArena, "Hijack", "Text", false, true]), /cannot post announcements/);
  const rivalNews = await value(save, [null, "organization", rival, "Tryouts open", "Send your roster.", false, false]);
  await asVisitor();
  assert.equal(await value("select count(*)::int from public.announcements"), 0, "drafts are private");
  await as("organizerTwo");
  await db.query(save, [rivalNews, "platform", null, "Tryouts open", "Send your roster.", true, true]);
  assert.deepEqual(await rows("select scope, organization_id, pinned, published from public.announcements where id = $1", [rivalNews]), [
    { scope: "organization", organization_id: rival, pinned: true, published: true },
  ], "scope never changes");
  await assert.rejects(db.query("select public.delete_announcement($1)", [rivalNews]), /Unpublish it instead/);
  await as("organizer");
  await assert.rejects(db.query("select public.delete_announcement($1)", [rivalNews]), /Announcement not found/);
  await as("ta");
  const springNews = await value(save, [null, "tournament", spring, "Check-in rules", "Arrive 30 minutes early.", false, true]);
  await as("p1");
  await assert.rejects(db.query(save, [null, "tournament", spring, "Fake", "Fake news", false, true]), /cannot post announcements/);
  await as("admin");
  await assert.rejects(db.query(save, [null, "platform", null, "News", "Body", false, true]), /cannot post announcements/);
  await as("founder");
  const draft = await value(save, [null, "platform", null, "Season launch", "Coming soon.", false, false]);
  await db.query("select public.delete_announcement($1)", [draft]);
  await db.query(save, [null, "platform", null, "Season launch", "Registrations are open.", true, true]);
  const secretDraft = await value("select id from public.tournaments where slug = 'secret-draft'");
  await db.query(save, [null, "tournament", secretDraft, "Hidden", "Not public yet.", false, true]);
  await asVisitor();
  assert.deepEqual(
    (await rows("select scope from public.announcements order by scope")).map((r) => r.scope),
    ["organization", "platform", "tournament"],
    "visitors see published announcements of published tournaments only",
  );
  assert.equal(await value("select tournament_id from public.announcements where scope = 'tournament'"), spring);
  void springNews;

  // ---------- Uploads ----------
  const logo = `organizations/${legacyArena}/logo-abc123.png`;
  await as("organizer");
  await db.query("insert into storage.objects(bucket_id,name) values ('media',$1)", [logo]);
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('media',$1)", [`organizations/${rival}/logo-x1.png`]), /row-level security/);
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('media',$1)", [`organizations/${legacyArena}/logo-../x.png`]), /row-level security/);
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('media',$1)", [`organizations/${legacyArena}/logo-x.exe`]), /row-level security/);
  await db.query("select public.set_media('organization-logo',$1,$2)", [legacyArena, logo]);
  await assert.rejects(db.query("select public.set_media('organization-banner',$1,$2)", [legacyArena, logo]), /Invalid file path/);
  await assert.rejects(db.query("select public.set_media('organization-logo',$1,$2)", [rival, `organizations/${rival}/logo-x1.png`]), /Invalid file path|access required/);
  await assert.rejects(db.query("update public.organizations set logo_path = '' where id = $1", [legacyArena]), /permission denied/);
  await as("p1");
  await assert.rejects(db.query("select public.set_media('squad-logo',$1,$2)", [abyss, `squads/${abyss}/logo-a1.webp`]), /Invalid file path/);
  await db.query("insert into storage.objects(bucket_id,name) values ('media',$1)", [`squads/${nova}/logo-n1.webp`]);
  await db.query("select public.set_media('squad-logo',$1,$2)", [nova, `squads/${nova}/logo-n1.webp`]);
  await asVisitor();
  assert.deepEqual(await rows("select logo_path from public.organizations where id = $1", [legacyArena]), [{ logo_path: logo }]);
  assert.equal(await value("select logo_path from public.squads where id = $1", [nova]), `squads/${nova}/logo-n1.webp`);
  const proof = `matches/${rematch}/clip-1.pdf`;
  await as("p1");
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('evidence',$1)", [proof]), /row-level security/);
  await assert.rejects(db.query("select public.add_match_evidence($1,$2)", [rematch, proof]), /Referee or Tournament Admin/);
  await as("referee");
  await db.query("insert into storage.objects(bucket_id,name) values ('evidence',$1)", [proof]);
  await db.query("select public.add_match_evidence($1,$2,'Final lobby')", [rematch, proof]);
  await assert.rejects(db.query("select public.add_match_evidence($1,$2)", [rematch, `matches/${match}/clip-2.pdf`]), /Referee or Tournament Admin/);
  await as("ta");
  assert.equal(await value("select count(*)::int from storage.objects where bucket_id = 'evidence'"), 1);
  assert.equal(await value("select count(*)::int from public.match_evidence"), 1);
  await as("p1");
  assert.equal(await value("select count(*)::int from storage.objects where bucket_id = 'evidence'"), 0, "evidence is private");
  assert.equal(await value("select count(*)::int from public.match_evidence"), 0);

  // ---------- Analytics ----------
  await as("admin");
  const platform = await value("select public.platform_analytics()");
  assert.deepEqual(Object.keys(platform).sort(), ["organizations", "players", "tournaments", "users"], "only granted modules");
  assert.equal(platform.users.accounts, 12);
  assert.equal(platform.tournaments.matches.bye, 3);
  await as("p1");
  await assert.rejects(db.query("select public.platform_analytics()"), /Platform access required/);
  assert.deepEqual(await value("select public.squad_analytics($1)", [nova]), {
    played: 1, wins: 1, draws: 0, losses: 0, win_rate: 100,
    tournaments_entered: 1, tournaments_approved: 1, starters: 5, substitutes: 0,
  });
  await assert.rejects(db.query("select public.squad_analytics($1)", [abyss]), /Squad Leader access required/);
  await as("organizer");
  const orgStats = await value("select public.organization_analytics($1)", [legacyArena]);
  assert.equal(orgStats.registrations.approved, 2);
  assert.equal(orgStats.squads_participated, 2);
  await as("organizerTwo");
  await assert.rejects(db.query("select public.organization_analytics($1)", [legacyArena]), /Organization Admin access required/);
  await as("ta");
  const tStats = await value("select public.tournament_analytics($1)", [spring]);
  assert.equal(tStats.registrations.capacity, 16);
  assert.equal(tStats.check_in_rate, 50);
  assert.equal(tStats.evidence_files, 1);
  await as("referee");
  await assert.rejects(db.query("select public.tournament_analytics($1)", [spring]), /Tournament Admin access required/);

  // ---------- Support requests ----------
  await as("p3");
  const ticket = await value("select public.open_ticket('Cannot join squad','squad','The invite button fails.')");
  await as("p4");
  assert.equal(await value("select count(*)::int from public.support_tickets"), 0);
  assert.equal(await value("select count(*)::int from public.support_messages"), 0);
  await assert.rejects(db.query("select public.reply_ticket($1,'Me too')", [ticket]), /not found/);
  for (let i = 0; i < 5; i++) await db.query("select public.open_ticket($1,'other','Testing the request limit')", [`Request ${i + 1}`]);
  await assert.rejects(db.query("select public.open_ticket('One more','other','Testing the request limit')"), /5 open support requests/);
  await as("founder");
  await db.query("select public.set_platform_staff($1,array['support','rankings'],'grant')", [email("fan")]);
  await as("fan");
  assert.equal(await value("select count(*)::int from public.support_tickets"), 6);
  await db.query("select public.reply_ticket($1,'Fixed now, please try again.')", [ticket]);
  assert.equal(await value("select status from public.support_tickets where id = $1", [ticket]), "answered");
  await as("p3");
  assert.deepEqual((await rows("select staff from public.support_messages order by created_at")).map((r) => r.staff), [false, true]);
  await db.query("select public.reply_ticket($1,'Works, thanks.')", [ticket]);
  assert.equal(await value("select status from public.support_tickets where id = $1", [ticket]), "open");
  await assert.rejects(db.query("select public.set_ticket_status($1,'answered')", [ticket]), /not found/);
  await db.query("select public.set_ticket_status($1,'closed')", [ticket]);
  await assert.rejects(db.query("select public.reply_ticket($1,'Again')", [ticket]), /closed/);
  await asVisitor();
  await assert.rejects(db.query("select * from public.support_tickets"), /permission denied/);

  // ---------- Rankings ----------
  const season = "select public.save_ranking_season($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)";
  await as("admin");
  await assert.rejects(db.query(season, [null, "season-one", "Season One", "2020-01-01", null, 3, 1, 0, "active", true]), /Rankings access required/);
  await as("fan");
  const one = await value(season, [null, "season-one", "Season One", "2020-01-01", null, 3, 1, 0, "active", true]);
  await assert.rejects(db.query(season, [null, "season-two", "Season Two", "2030-01-01", null, 3, 1, 0, "active", false]), /Close the current active season/);
  assert.equal(await value("select public.recompute_rankings($1)", [one]), 7);
  await db.query("select public.adjust_ranking($1,$2,5,'Fair play award')", [one, abyss]);
  await assert.rejects(db.query("select public.adjust_ranking($1,$2,0,'Nothing')", [one, abyss]), /ranking_adjustments_points_check/);
  await asVisitor();
  const table = await rows("select squad_id, played, wins, points, adjustment, rank from public.ranking_entries order by rank");
  assert.equal(table.length, 7);
  assert.deepEqual(table.find((r) => r.squad_id === nova), { squad_id: nova, played: 1, wins: 1, points: 3, adjustment: 0, rank: table.find((r) => r.squad_id === nova).rank });
  assert.equal(table.find((r) => r.squad_id === abyss).points, 5, "adjustments count");
  await assert.rejects(db.query("select * from public.ranking_adjustments"), /permission denied/);
  await as("fan");
  await db.query(season, [one, "season-one", "Season One", "2020-01-01", null, 2, 1, 0, "active", true]);
  assert.equal(await value("select rules_version from public.ranking_seasons where id = $1", [one]), 2, "points change bumps the rule version");
  await db.query(season, [one, "season-one", "Season One", "2020-01-01", "2026-12-31", 2, 1, 0, "closed", true]);
  await assert.rejects(db.query("select public.recompute_rankings($1)", [one]), /Closed seasons/);
  await assert.rejects(db.query(season, [one, "season-one", "Season One", "2020-01-01", "2026-12-31", 3, 1, 0, "closed", true]), /closed season keeps/);
  await as("p1");
  await assert.rejects(db.query("select public.recompute_rankings($1)", [one]), /Rankings access required/);

  // ---------- Everything is audited ----------
  await as("founder");
  for (const action of ["stage:groups", "stage:bracket", "stage:reset", "announcement:create", "media:organization-logo", "match:evidence", "support:reply", "rankings:adjust"])
    assert.ok(await value("select count(*)::int from public.audit_logs where action = $1", [action]), action + " is audited");

  console.log(
    "Competition tools: groups, brackets with byes and advancement, announcements, uploads, analytics, support requests and rankings checks passed.",
  );

  // =================== Organization first tournament migration ===================
  await asOperator();
  await db.exec(await migration("202612280002_org_first_tournament"));

  // Existing orgs that already created tournaments do NOT get an extra free entitlement.
  await as("organizer");
  await assert.rejects(
    db.query(saveTournament, [null, "autumn-cup", "Autumn Cup", legacyArena, "Mobile Legends: Bang Bang", "Upcoming", "", 16, null, "", false]),
    /No hosting entitlement left/,
  );

  // Backfilled org (rival had 0 tournaments and 0 entitlements) receives 1 starter entitlement,
  // can create its first tournament immediately, and needs hosting approval for its second.
  await as("organizerTwo");
  assert.equal(
    await value("select count(*)::int from public.hosting_entitlements where organization_id = $1 and consumed_at is null and event_name = 'First tournament'", [rival]),
    1,
    "existing org with zero tournaments receives 1 backfilled starter entitlement",
  );
  const rivalFirst = await value(saveTournament, [
    null, "rival-open", "Rival Open", rival, "Mobile Legends: Bang Bang", "Registration Open", "", 16, null, "", true,
  ]);
  assert.equal(
    await value("select tournament_id from public.hosting_entitlements where organization_id = $1", [rival]),
    rivalFirst,
  );
  await assert.rejects(
    db.query(saveTournament, [null, "rival-series-2", "Rival Series 2", rival, "Mobile Legends: Bang Bang", "Upcoming", "", 16, null, "", false]),
    /No hosting entitlement left/,
  );
  const rivalRequest = await value("select public.request_hosting($1,'Rival Series 2','Second event')", [rival]);
  await as("founder");
  await db.query("select public.review_hosting($1,'approve')", [rivalRequest]);
  await as("organizerTwo");
  await value(saveTournament, [
    null, "rival-series-2", "Rival Series 2", rival, "Mobile Legends: Bang Bang", "Upcoming", "", 16, null, "", false,
  ]);

  // Newly created organizations after the migration receive 1 starter entitlement automatically,
  // can create their first tournament right away, and are blocked on their second until approved.
  await as("leader");
  const starterOrg = await value("select public.create_organization('starter-org','Starter Org','New organizer')");
  assert.equal(
    await value("select count(*)::int from public.hosting_entitlements where organization_id = $1 and consumed_at is null and event_name = 'First tournament'", [starterOrg]),
    1,
    "newly created org receives 1 starter entitlement",
  );
  const starterFirst = await value(saveTournament, [
    null, "starter-cup", "Starter Cup", starterOrg, "Mobile Legends: Bang Bang", "Registration Open", "", 16, null, "", true,
  ]);
  assert.equal(
    await value("select tournament_id from public.hosting_entitlements where organization_id = $1", [starterOrg]),
    starterFirst,
  );
  await assert.rejects(
    db.query(saveTournament, [null, "starter-cup-2", "Starter Cup 2", starterOrg, "Mobile Legends: Bang Bang", "Upcoming", "", 16, null, "", false]),
    /No hosting entitlement left/,
  );
  await asVisitor();
  await assert.rejects(db.query("select public.create_organization('anon-org','Anon Org','')"), /permission denied/);

  console.log(
    "Org first tournament: existing orgs with tournaments stay gated, backfilled and newly created orgs get 1 starter tournament entitlement and require hosting approval for a second.",
  );

  // =================== Performance indexes migration ===================
  await asOperator();
  await db.exec(await migration("202612280003_performance_indexes"));
  const expectedIndexes = [
    "tournaments_organization_idx",
    "tournaments_published_starts_idx",
    "hosting_entitlements_org_avail_idx",
    "hosting_requests_org_created_idx",
    "tournament_registrations_squad_idx",
    "tournament_registrations_tournament_status_idx",
    "squad_invites_player_idx",
    "matches_squad_a_idx",
    "matches_squad_b_idx",
    "matches_winner_idx",
    "matches_next_match_idx",
    "match_reports_match_idx",
    "tournament_staff_match_idx",
    "tournament_groups_squad_idx",
    "ranking_entries_squad_idx",
    "ranking_adjustments_season_idx",
    "ranking_adjustments_squad_idx",
    "support_tickets_tournament_idx",
    "audit_logs_created_idx",
    "audit_logs_actor_idx",
    "organizations_created_by_idx",
    "player_profiles_created_by_idx",
    "squads_created_by_idx",
    "tournaments_created_by_idx",
    "accounts_created_by_idx",
  ];
  assert.equal(
    await value(
      "select count(*)::int from pg_indexes where schemaname = 'public' and indexname = any($1)",
      [expectedIndexes],
    ),
    expectedIndexes.length,
    "all 25 performance indexes exist",
  );
  // Idempotent re-application.
  await db.exec(await migration("202612280003_performance_indexes"));
  console.log(
    "Performance indexes: all 25 covering indexes created and verified idempotent.",
  );

  // =================== A brand-new, empty project ===================
  const fresh = new PGlite();
  try {
    await fresh.exec(`
      create role anon;
      create role authenticated;
      create role auth_service;
      create schema auth;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}');
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to anon, authenticated, auth_service;
      grant insert on auth.users to auth_service;
      create schema storage;
      create table storage.buckets (id text primary key, name text not null, public boolean default false,
        file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
        name text not null, owner uuid default auth.uid(), unique (bucket_id, name));
      alter table storage.objects enable row level security;
    `);
    for (const name of [
      "202612190001_accounts",
      "202612270001_scoped_roles",
      "202612280001_competition_tools",
      "202612280002_org_first_tournament",
      "202612280003_performance_indexes",
    ])
      await fresh.exec(await migration(name));
    await fresh.exec("set role auth_service");
    await fresh.query("insert into auth.users(id,email,raw_user_meta_data) values ($1,'first@legacy.test',$2)", [
      people.founder,
      JSON.stringify({ display_name: "First Player", role: "super_admin" }),
    ]);
    await fresh.exec("reset role");
    assert.deepEqual((await fresh.query("select display_name from public.accounts")).rows, [{ display_name: "First Player" }]);
    assert.equal((await fresh.query("select count(*)::int as n from public.platform_roles")).rows[0].n, 0);
    assert.equal((await fresh.query("select count(*)::int as n from storage.buckets")).rows[0].n, 2);
  } finally {
    await fresh.close();
  }
  console.log("Fresh project: all migrations apply in order to an empty database, and the first sign-up is a Player.");
} finally {
  await db.close();
}
