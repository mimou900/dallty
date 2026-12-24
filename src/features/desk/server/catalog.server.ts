import type { PersonToSave, ServiceToSave } from "@/features/desk/api/catalog.functions";
import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";

const DUPLICATE = "23505";

function check(error: { message: string } | null | undefined) {
  if (!error) return;
  if (error.message.includes("STAFF_LIMIT_REACHED")) throw new Error("STAFF_LIMIT_REACHED");
  throw new Error(sanitizeDbError(error));
}

/**
 * Adds the row, or changes it when it is already there: the answer to a first try can be lost on
 * a bad connection, and pressing Save again must not fail or add a second one.
 */
async function put(
  db: Db,
  table: "services" | "staff",
  id: string,
  businessId: string,
  fields: Record<string, unknown>,
) {
  const change = () =>
    db
      .from(table)
      .update(fields as never)
      .eq("id", id)
      .eq("business_id", businessId)
      .select("id");
  const changed = await change();
  check(changed.error);
  if (changed.data?.length) return;
  const added = await db.from(table).insert({ ...fields, id, business_id: businessId } as never);
  if (added.error?.code !== DUPLICATE) return check(added.error);
  const again = await change();
  check(again.error);
  if (!again.data?.length) throw new Error("NOT_AUTHORIZED");
}

type Link = {
  staff_id: string;
  service_id: string;
  custom_price?: number | null;
  custom_duration_minutes?: number | null;
};

/** Makes the links on one side exactly `wanted`, writing only what is different. */
async function putLinks(
  db: Db,
  side: "staff_id" | "service_id",
  id: string,
  wanted: Link[],
  /** Links to people or services the page did not show are left alone. */
  known: Set<string>,
) {
  const other = side === "staff_id" ? "service_id" : "staff_id";
  const { data: before, error } = await db
    .from("staff_services")
    .select("id, staff_id, service_id, custom_price, custom_duration_minutes")
    .eq(side, id)
    .is("branch_id", null);
  check(error);
  const had = new Map((before ?? []).map((row) => [row[other], row]));
  const want = new Map(wanted.map((row) => [row[other], row]));
  const added = wanted.filter((row) => !had.has(row[other]));
  const gone = (before ?? []).filter((row) => known.has(row[other]) && !want.has(row[other]));
  const changed = wanted.flatMap((row) => {
    const old = had.get(row[other]);
    if (!old || row.custom_price === undefined) return [];
    const same =
      (old.custom_price === null ? null : Number(old.custom_price)) === row.custom_price &&
      (old.custom_duration_minutes ?? null) === (row.custom_duration_minutes ?? null);
    return same ? [] : [{ id: old.id, row }];
  });
  const results = await Promise.all([
    added.length ? db.from("staff_services").insert(added) : null,
    gone.length
      ? db
          .from("staff_services")
          .delete()
          .in(
            "id",
            gone.map((row) => row.id),
          )
      : null,
    ...changed.map(({ id: rowId, row }) =>
      db
        .from("staff_services")
        .update({
          custom_price: row.custom_price,
          custom_duration_minutes: row.custom_duration_minutes ?? null,
        })
        .eq("id", rowId),
    ),
  ]);
  for (const result of results) if (result?.error?.code !== DUPLICATE) check(result?.error);
}

/**
 * A salon that has not added its team still takes bookings: they go to one calendar in the
 * salon's own name (`isSalonCalendar`). It is open around the clock, so the salon's opening
 * hours alone decide the times.
 */
async function salonCalendar(db: Db, businessId: string): Promise<string> {
  const [salon, branch] = await Promise.all([
    db.from("businesses").select("name").eq("id", businessId).single(),
    db
      .from("business_branches")
      .select("id")
      .eq("business_id", businessId)
      .eq("is_main", true)
      .single(),
  ]);
  check(salon.error);
  check(branch.error);
  const { data: staff, error } = await db
    .from("staff")
    .insert({ business_id: businessId, full_name: salon.data!.name, title: "", is_active: true })
    .select("id")
    .single();
  check(error);
  const { error: hoursError } = await db.from("staff_branch_schedules").insert(
    [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      staff_id: staff!.id,
      branch_id: branch.data!.id,
      weekday,
      starts_at: "00:00",
      ends_at: "23:59",
    })),
  );
  check(hoursError);
  return staff!.id;
}

export async function writeService(db: Db, data: ServiceToSave) {
  const [team] = await Promise.all([
    db
      .from("staff")
      .select("id")
      .eq("business_id", data.businessId)
      .eq("is_active", true)
      .is("deleted_at", null),
    put(db, "services", data.id, data.businessId, data.service),
  ]);
  check(team.error);
  const people = (team.data ?? []).map((person) => person.id);
  const doers = people.length
    ? people.filter((id) => data.staffIds.includes(id))
    : [await salonCalendar(db, data.businessId)];
  await putLinks(
    db,
    "service_id",
    data.id,
    doers.map((staff_id) => ({ staff_id, service_id: data.id })),
    new Set(people),
  );
  return { id: data.id };
}

/** Only a new service, only done by the one adding it, only where the salon accepted them. */
export async function writeMyService(db: Db, userId: string, data: ServiceToSave) {
  const { data: me, error } = await db
    .from("staff")
    .select("id")
    .eq("business_id", data.businessId)
    .eq("user_id", userId)
    .eq("is_active", true)
    .not("invite_accepted_at", "is", null)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  check(error);
  if (!me) throw new Error("NOT_AUTHORIZED");
  const added = await db
    .from("services")
    .insert({ ...data.service, id: data.id, business_id: data.businessId });
  if (added.error) {
    if (added.error.code !== DUPLICATE) check(added.error);
    // Sent twice: fine when it is this salon's and nobody else does it.
    const [service, doers] = await Promise.all([
      db
        .from("services")
        .select("id")
        .eq("id", data.id)
        .eq("business_id", data.businessId)
        .maybeSingle(),
      db.from("staff_services").select("staff_id").eq("service_id", data.id),
    ]);
    check(service.error);
    check(doers.error);
    if (!service.data || doers.data?.some((row) => row.staff_id !== me.id))
      throw new Error("NOT_AUTHORIZED");
  }
  const link = await db.from("staff_services").insert({ staff_id: me.id, service_id: data.id });
  if (link.error?.code !== DUPLICATE) check(link.error);
  return { id: data.id };
}

export async function writeBookable(
  db: Db,
  data: { businessId: string; what: "services" | "staff"; id: string; on: boolean },
) {
  const { data: changed, error } = await db
    .from(data.what)
    .update({ is_active: data.on })
    .eq("id", data.id)
    .eq("business_id", data.businessId)
    .select("id");
  check(error);
  if (!changed?.length) throw new Error("NOT_AUTHORIZED");
}

export async function writePerson(db: Db, data: PersonToSave) {
  const [offered] = await Promise.all([
    db.from("services").select("id").eq("business_id", data.businessId),
    put(db, "staff", data.id, data.businessId, data.person),
  ]);
  check(offered.error);
  const known = new Set((offered.data ?? []).map((service) => service.id));
  await putLinks(
    db,
    "staff_id",
    data.id,
    data.services
      .filter((s) => known.has(s.serviceId))
      .map((s) => ({
        staff_id: data.id,
        service_id: s.serviceId,
        custom_price: s.customPrice,
        custom_duration_minutes: s.customDuration,
      })),
    known,
  );
  return { id: data.id };
}
