import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const superAdmin = "11111111-1111-4111-8111-111111111111";
const admin = "22222222-2222-4222-8222-222222222222";
const adminTwo = "22222222-2222-4222-8222-222222222223";
const organizer = "33333333-3333-4333-8333-333333333333";
const organizerTwo = "33333333-3333-4333-8333-333333333334";
const outsider = "44444444-4444-4444-8444-444444444444";

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    insert into auth.users values
      ('${superAdmin}'),
      ('${admin}'),
      ('${adminTwo}'),
      ('${organizer}'),
      ('${organizerTwo}'),
      ('${outsider}');
  `);
  await db.exec(
    await readFile(
      new URL(
        "../packages/database/migrations/202612190001_accounts/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );

  // Provision the single super admin directly as a database operator.
  await db.query(
    "insert into public.staff_accounts(user_id,email,display_name,role) values ($1,'owner@legacy.gg','Founder','super_admin')",
    [superAdmin],
  );
  // Second active super_admin must be blocked at the database layer.
  await assert.rejects(
    db.query(
      "insert into public.staff_accounts(user_id,email,display_name,role) values ($1,'second@legacy.gg','Second','super_admin')",
      [admin],
    ),
    /one_active_super_admin/,
  );

  async function signIn(id) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec("set role authenticated");
  }

  // 1. Super Admin assigns Admin + Organizer accounts, cannot modify self.
  await signIn(superAdmin);
  await assert.rejects(
    db.query("select public.manage_staff('suspend',$1)", [superAdmin]),
    /Cannot modify your own/,
  );
  await db.query(
    "select public.manage_staff('assign',$1,'admin@legacy.gg','Lead Admin','admin')",
    [admin],
  );
  await db.query(
    "select public.manage_staff('assign',$1,'admin2@legacy.gg','Second Admin','admin')",
    [adminTwo],
  );
  await db.query(
    "select public.manage_staff('assign',$1,'org@legacy.gg','Main Organizer','organizer')",
    [organizer],
  );
  assert.equal(
    (await db.query("select user_id from public.staff_accounts")).rows.length,
    4,
  );
  assert.equal(
    (await db.query("select id from public.audit_logs")).rows.length,
    3,
  );

  // 2. Admin can manage Organizers, but CANNOT touch Super Admin or other Admins.
  await signIn(admin);
  await assert.rejects(
    db.query("select public.manage_staff('suspend',$1)", [superAdmin]),
    /Super admin account is protected/,
  );
  await assert.rejects(
    db.query("select public.manage_staff('suspend',$1)", [adminTwo]),
    /Only super admin can modify admin/,
  );
  await assert.rejects(
    db.query(
      "select public.manage_staff('assign',$1,'escalate@legacy.gg','Escalate','admin')",
      [organizerTwo],
    ),
    /Only super admin can assign admin/,
  );
  await db.query(
    "select public.manage_staff('assign',$1,'org2@legacy.gg','Guest Organizer','organizer')",
    [organizerTwo],
  );

  // 3. Organizer manages players (with private IDs), squads, rosters, own org & tournaments.
  await signIn(organizer);
  assert.deepEqual(
    (await db.query("select role from public.staff_accounts")).rows,
    [{ role: "organizer" }],
  );
  assert.equal(
    (await db.query("select id from public.audit_logs")).rows.length,
    0,
  );
  await assert.rejects(
    db.query("select public.manage_staff('revoke',$1)", [organizerTwo]),
    /Admin access required/,
  );

  await db.query(
    "select public.save_player('zain','Zain','ZainML','Jungle','Top jungler','123456','1234','@zain')",
  );
  await db.query(
    "select public.save_player('bilal','Bilal','BilalRoam','Roam','Team captain','654321','1234','@bilal')",
  );
  await assert.rejects(
    db.query(
      "select public.save_player('dup','Dup','DupIGN','Roam','','123456','1234','')",
    ),
    /player_private_ids_game_id_server_id_key/,
  );
  assert.equal(
    (await db.query("select player_id from public.player_private_ids")).rows
      .length,
    2,
  );

  const squadA = (
    await db.query("select public.create_squad('abyss','Abyss','ABY','') as id")
  ).rows[0].id;
  const squadB = (
    await db.query(
      "select public.create_squad('legion','Red Legion','RLG','') as id",
    )
  ).rows[0].id;
  await db.query(
    "select public.manage_squad($1,'add','zain','captain','starter')",
    [squadA],
  );
  await db.query(
    "select public.manage_squad($1,'add','bilal','player','substitute')",
    [squadA],
  );
  await assert.rejects(
    db.query(
      "select public.manage_squad($1,'add','zain','player','starter')",
      [squadB],
    ),
    /one_active_squad/,
  );
  await db.query("select public.manage_squad($1,'remove','bilal','','')", [
    squadA,
  ]);

  const orgId = (
    await db.query(
      "select public.create_organization('legacy-arena','Legacy Arena','Official host') as id",
    )
  ).rows[0].id;
  await db.query(
    "select public.save_tournament('winter-cup','Winter Cup',$1,'Mobile Legends: Bang Bang','Registration Open','PKR 100,000',16,'2026-12-28','Public cup',true)",
    [orgId],
  );
  await db.query(
    "select public.save_tournament('secret-draft','Secret Draft',$1,'Mobile Legends: Bang Bang','Upcoming','',16,'2027-01-10','Private draft',false)",
    [orgId],
  );

  // 4. Second organizer cannot edit first organizer's org or tournament.
  await signIn(organizerTwo);
  await assert.rejects(
    db.query("select public.manage_organization($1,'Hijacked','')", [orgId]),
    /Organization access required/,
  );
  await assert.rejects(
    db.query(
      "select public.save_tournament('winter-cup','Hijacked',$1,'MLBB','Upcoming','',16,'2026-12-28','',true)",
      [orgId],
    ),
    /Tournament access required/,
  );

  // 5. Suspending an organizer immediately blocks private reads and writes.
  await signIn(admin);
  await db.query("select public.manage_staff('suspend',$1)", [organizer]);
  await signIn(organizer);
  assert.equal(
    (await db.query("select player_id from public.player_private_ids")).rows
      .length,
    0,
  );
  assert.deepEqual(
    (await db.query("select slug from public.tournaments")).rows,
    [{ slug: "winter-cup" }],
  );
  await assert.rejects(
    db.query("select public.create_squad('blocked','Blocked','BLK','')"),
    /Organizer access required/,
  );
  await signIn(admin);
  await db.query("select public.manage_staff('unsuspend',$1)", [organizer]);

  // 6. Random authenticated non-staff user sees zero private data and cannot write.
  await signIn(outsider);
  assert.equal(
    (await db.query("select user_id from public.staff_accounts")).rows.length,
    0,
  );
  assert.equal(
    (await db.query("select id from public.audit_logs")).rows.length,
    0,
  );
  assert.equal(
    (await db.query("select player_id from public.player_private_ids")).rows
      .length,
    0,
  );
  assert.deepEqual(
    (await db.query("select slug from public.tournaments")).rows,
    [{ slug: "winter-cup" }],
  );
  await assert.rejects(
    db.query(
      "select public.save_player('hack','Hack','Hack','Roam','','999999','1234','')",
    ),
    /Organizer access required/,
  );
  await assert.rejects(
    db.query("select public.manage_staff('revoke',$1)", [organizer]),
    /Admin access required/,
  );

  // 7. Public visitor (anon) sees only published data and cannot touch private tables/RPCs.
  await db.exec(
    "reset role; select set_config('request.jwt.claim.sub','',false); set role anon",
  );
  assert.deepEqual(
    (await db.query("select slug from public.tournaments")).rows,
    [{ slug: "winter-cup" }],
  );
  assert.equal(
    (await db.query("select player_id from public.squad_memberships")).rows
      .length,
    1,
  );
  await assert.rejects(
    db.query("select * from public.staff_accounts"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select * from public.audit_logs"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select * from public.player_private_ids"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select public.create_squad('anon','Anon','ANN','')"),
    /permission denied/,
  );

  console.log(
    "3-role staff authorization, suspension, privacy isolation and public read-only DB checks passed.",
  );
} finally {
  await db.close();
}
