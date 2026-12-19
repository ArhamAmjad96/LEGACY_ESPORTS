import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const owner = "11111111-1111-4111-8111-111111111111";
const player = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    insert into auth.users values ('${owner}'), ('${player}'), ('${outsider}');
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
  async function signIn(id) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec("set role authenticated");
  }
  async function profile(handle, id) {
    await db.query(
      "select public.save_player_profile($1,$1,$1,'Roam','',$2,'1234')",
      [handle, id],
    );
  }

  await signIn(owner);
  await profile("captain", "123456");
  await assert.rejects(
    db.query("update public.player_profiles set handle='changed'"),
    /permission denied/,
  );
  const team = (
    await db.query("select public.create_squad('abyss','Abyss','ABY','') as id")
  ).rows[0].id;
  const org = (
    await db.query(
      "select public.create_organization('legacy','Legacy','') as id",
    )
  ).rows[0].id;
  await assert.rejects(
    db.query("select public.create_squad('other','Other','OTH','')"),
    /one_active_mlbb_squad/,
  );
  assert.equal(
    (await db.query("select id from public.squads where slug='other'")).rows
      .length,
    0,
  );

  await signIn(player);
  await assert.rejects(
    profile("teammate", "123456"),
    /mlbb_accounts_player_id_server_id_key/,
  );
  assert.equal(
    (
      await db.query(
        "select id from public.player_profiles where handle='teammate'",
      )
    ).rows.length,
    0,
  );
  await profile("teammate", "987654");
  assert.deepEqual(
    (await db.query("select user_id from public.mlbb_accounts")).rows,
    [{ user_id: player }],
  );
  await assert.rejects(
    db.query("update public.squads set owner_id=$1", [player]),
    /permission denied/,
  );
  await assert.rejects(
    db.query(
      "select public.manage_organization($1,'assign','teammate','admin','')",
      [org],
    ),
    /ownership required/,
  );

  await signIn(owner);
  await db.query(
    "select public.manage_squad($1,'invite','teammate','substitute')",
    [team],
  );
  await db.query(
    "select public.manage_organization($1,'assign','teammate','referee','')",
    [org],
  );
  const invite = (await db.query("select id from public.squad_invites")).rows[0]
    .id;

  await signIn(outsider);
  assert.equal(
    (await db.query("select id from public.squad_invites")).rows.length,
    0,
  );
  assert.equal(
    (await db.query("select role from public.organization_memberships")).rows
      .length,
    0,
  );
  await assert.rejects(
    db.query("select public.respond_squad_invite($1,true)", [invite]),
    /Invitation unavailable/,
  );
  await assert.rejects(
    db.query("select public.manage_squad($1,'remove','captain','')", [team]),
    /access required/,
  );

  await signIn(player);
  assert.deepEqual(
    (await db.query("select role from public.organization_memberships")).rows,
    [{ role: "referee" }],
  );
  await db.query("select public.respond_squad_invite($1,true)", [invite]);
  await assert.rejects(
    db.query("select public.respond_squad_invite($1,true)", [invite]),
    /Invitation unavailable/,
  );

  await signIn(owner);
  await db.query("select public.manage_squad($1,'transfer','teammate','')", [
    team,
  ]);
  await db.query("select public.manage_squad($1,'leave','','')", [team]);
  assert.equal(
    (
      await db.query(
        "select left_at from public.squad_memberships where player_id=$1",
        [owner],
      )
    ).rows.length,
    1,
  );
  assert.deepEqual(
    (await db.query("select owner_id from public.squads")).rows,
    [{ owner_id: player }],
  );

  await db.exec(
    "reset role; select set_config('request.jwt.claim.sub','',false); set role anon",
  );
  assert.deepEqual(
    (await db.query("select player_id from public.squad_memberships")).rows,
    [{ player_id: player }],
  );
  await assert.rejects(
    db.query("select * from public.mlbb_accounts"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select public.create_squad('blocked','Blocked','BLK','')"),
    /permission denied/,
  );
  console.log(
    "Account migration, squad lifecycle, transactional rollback and database access checks passed.",
  );
} finally {
  await db.close();
}
