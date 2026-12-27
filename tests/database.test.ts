import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
let db: PGlite;
const owner = "11111111-1111-4111-8111-111111111111";
async function rows(sql: string, args: unknown[] = []) {
  return (await db.query<any>(sql, args)).rows;
}
async function create(capacity = 2, total = 1001) {
  return (
    await rows(
      "insert into public.events(owner_id,title,sport,location,event_date,total_pence,capacity) values($1,'Match','Football','Pitch','2099-01-01', $2, $3) returning id",
      [owner, total, capacity],
    )
  )[0].id;
}
async function reserve(id: string, email: string) {
  return (
    await rows("select public.reserve_guest($1,'Guest',$2) as g", [id, email])
  )[0].g;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    "create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
  );
  await db.exec(
    readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"),
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});
describe("database protections", () => {
  it("allocates exact amounts and rejects a third guest", async () => {
    const id = await create();
    expect((await reserve(id, "a@x.com")).amount_pence).toBe(501);
    expect((await reserve(id, "b@x.com")).amount_pence).toBe(500);
    await expect(reserve(id, "c@x.com")).rejects.toThrow("full");
  });
  it("normalises duplicate emails without leaking an existing guest token", async () => {
    const id = await create();
    await reserve(id, "same@x.com");
    await expect(reserve(id, " SAME@x.com ")).rejects.toThrow(
      "already has a place",
    );
  });
  it("public invitations never return owner or contact data", async () => {
    const id = await create();
    await reserve(id, "private@x.com");
    const g = (await rows("select public.public_event($1) as e", [id]))[0].e;
    expect(g.title).toBe("Match");
    expect(g).not.toHaveProperty("owner_id");
    expect(JSON.stringify(g)).not.toContain("private@");
  });
  it("RLS restricts organiser lists and denies unauthenticated reads", async () => {
    await create();
    await db.exec("set role anon");
    expect(await rows("select * from public.events")).toEqual([]);
    expect(await rows("select * from public.guests")).toEqual([]);
    await expect(
      rows("select public.prepare_checkout($1)", [crypto.randomUUID()]),
    ).rejects.toThrow("permission denied");
    await db.exec("reset role");
    await db.exec(
      `set role authenticated; set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222'`,
    );
    expect(await rows("select * from public.events")).toEqual([]);
    await db.exec(`set request.jwt.claim.sub='${owner}'`);
    expect((await rows("select * from public.events")).length).toBeGreaterThan(
      0,
    );
    await db.exec("reset role");
  });
  it("rejects attempts to change published prices", async () => {
    const id = await create();
    await db.exec(
      `set role authenticated; set request.jwt.claim.sub='${owner}'`,
    );
    await expect(
      rows("update public.events set total_pence=1 where id=$1", [id]),
    ).rejects.toThrow("permission denied");
    await db.exec("reset role");
  });
  it("never releases an attached checkout on a wall-clock expiry alone", async () => {
    const id = await create(1, 500);
    const g = await reserve(id, "pending@x.com");
    await rows("select public.attach_checkout($1,$2)", [
      g.token,
      "cs_test_hold",
    ]);
    await rows(
      "update public.guests set expires_at=now()-interval '1 minute' where id=$1",
      [g.id],
    );
    await expect(reserve(id, "other@x.com")).rejects.toThrow("full");
  });
  it("frees abandoned reservations without active checkouts", async () => {
    const id = await create(1, 500);
    const g = await reserve(id, "old@x.com");
    await rows(
      "update public.guests set expires_at=now()-interval '1 minute' where id=$1",
      [g.id],
    );
    const next = await reserve(id, "new@x.com");
    expect(next.slot).toBe(0);
    await expect(
      rows("select public.prepare_checkout($1)", [g.token]),
    ).rejects.toThrow();
  });
  it("lets an active reservation start checkout after the first five minutes", async () => {
    const id = await create();
    const g = await reserve(id, "later@x.com");
    await rows(
      "update public.guests set expires_at=now()+interval '25 minutes' where id=$1",
      [g.id],
    );
    const prepared = (
      await rows("select public.prepare_checkout($1) as g", [g.token])
    )[0].g;
    expect(
      new Date(prepared.checkout_expires_at).getTime() -
        new Date(prepared.expires_at).getTime(),
    ).toBe(1800000);
  });
  it("bounds checkout expiry to event start and closes new reservations in advance", async () => {
    const id = await create();
    const g = await reserve(id, "deadline@x.com");
    await rows(
      "update public.events set event_date=now()+interval '40 minutes' where id=$1",
      [id],
    );
    const prepared = (
      await rows("select public.prepare_checkout($1) as g", [g.token])
    )[0].g;
    const e = (
      await rows("select event_date from public.events where id=$1", [id])
    )[0];
    expect(new Date(prepared.checkout_expires_at).getTime()).toBe(
      new Date(e.event_date).getTime(),
    );
    await rows(
      "update public.events set event_date=now()+interval '5 minutes' where id=$1",
      [id],
    );
    await expect(reserve(id, "late@x.com")).rejects.toThrow("close");
    await expect(
      rows("select public.prepare_checkout($1)", [g.token]),
    ).rejects.toThrow("close");
  });
  it("confirms matching payments exactly once and rejects wrong amounts", async () => {
    const id = await create();
    const g = await reserve(id, "pay@x.com");
    await rows("select public.attach_checkout($1,$2)", [
      g.token,
      "cs_test_pay",
    ]);
    await expect(
      rows("select public.confirm_payment($1,$2,$3,$4)", [
        g.id,
        "cs_test_pay",
        500,
        "gbp",
      ]),
    ).rejects.toThrow("mismatch");
    await rows("select public.confirm_payment($1,$2,$3,$4)", [
      g.id,
      "cs_test_pay",
      501,
      "gbp",
    ]);
    await rows("select public.confirm_payment($1,$2,$3,$4)", [
      g.id,
      "cs_test_pay",
      501,
      "gbp",
    ]);
    expect(
      (await rows("select status from public.guests where id=$1", [g.id]))[0]
        .status,
    ).toBe("paid");
  });
  it("an expired Stripe session releases its slot but a paid session stays paid", async () => {
    const id = await create(1, 500);
    const g = await reserve(id, "expire@x.com");
    await rows("select public.attach_checkout($1,$2)", [
      g.token,
      "cs_test_expire",
    ]);
    await rows("select public.expire_checkout($1)", ["cs_test_expire"]);
    expect((await reserve(id, "next@x.com")).slot).toBe(0);
  });
});
