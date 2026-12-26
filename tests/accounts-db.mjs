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
} finally {
  await db.close();
}
