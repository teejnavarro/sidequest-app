"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { notifyLater } from "@/lib/notify-later";
import { isPlanLocked } from "@/lib/plan-lock";
import { isTripOverAt, PLAN_LOCKED } from "@/lib/trip-dates";
import { getTripForMember } from "@/lib/trips";
import {
  addIdeaToSchedule,
  addNewItem,
  getScheduleItemForMember,
  moveScheduleItem,
  removeScheduleItem,
  setScheduleItemDay,
} from "@/lib/schedule";
import { validateScheduleInput } from "@/lib/schedule-input";
import { tripDays } from "@/lib/schedule-options";
import type { ScheduleFormState, ScheduleFormValues } from "@/lib/schedule-form-state";

// Only these named fields are ever read from the form, plus the trip and item ids. Anything
// else a visitor adds (an updatedBy, say) is never looked at. The ids only say WHICH trip or
// item: who may add, move or remove is decided inside the database query, not here.
function readValues(formData: FormData): ScheduleFormValues {
  const text = (key: keyof ScheduleFormValues) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    kind: text("kind"),
    ideaId: text("ideaId"),
    name: text("name"),
    notes: text("notes"),
    day: text("day"),
    slot: text("slot"),
    time: text("time"),
  };
}

function readId(formData: FormData, key: "tripId" | "itemId"): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

const scheduleAddress = (tripId: string) => `/trips/${tripId}/schedule`;
const dayAddress = (tripId: string, day: string) => `${scheduleAddress(tripId)}#day-${day}`;
const SAVE_FAILED = "Couldn't save the schedule. Please try again.";

// The Schedule and Ideas tabs both change when something is added, moved or removed, and the
// Bookings tab's estimate counts what is scheduled.
function refresh(tripId: string) {
  revalidatePath(scheduleAddress(tripId));
  revalidatePath(`/trips/${tripId}/ideas`);
  revalidatePath(`/trips/${tripId}/bookings`);
}

export async function addToScheduleAction(
  _prev: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const user = await getCurrentUser(); // never trust the client: re-check the session

  const tripId = readId(formData, "tripId");
  if (tripId === "") redirect("/trips");

  const values = readValues(formData);
  let target = scheduleAddress(tripId);
  try {
    const trip = await getTripForMember(tripId, user.id);
    // A person who is not in the trip adds nothing; the same redirect follows either way.
    if (trip) {
      // Before the day check: after a date change the chosen day may have left the trip.
      if (isTripOverAt(trip, new Date())) return { errors: { form: PLAN_LOCKED }, values };
      const result = validateScheduleInput(
        values,
        tripDays(trip.startDate, trip.endDate).map((d) => d.day),
      );
      if (!result.ok) return { errors: result.errors, values };
      const id =
        result.value.kind === "idea"
          ? await addIdeaToSchedule(tripId, user.id, result.value)
          : await addNewItem(tripId, user.id, result.value);
      if (!id && (await isPlanLocked(tripId, user.id))) return { errors: { form: PLAN_LOCKED }, values };
      if (id) notifyLater({ kind: "schedule", tripId, actorId: user.id });
      target = dayAddress(tripId, result.value.day);
    }
  } catch {
    return { errors: { form: SAVE_FAILED }, values };
  }

  refresh(tripId);
  redirect(target); // redirect works by throwing: keep it outside try/catch
}

export async function moveScheduleItemAction(
  _prev: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const user = await getCurrentUser();

  const tripId = readId(formData, "tripId");
  const itemId = readId(formData, "itemId");
  if (tripId === "") redirect("/trips");
  if (itemId === "") redirect(scheduleAddress(tripId));

  const typed = readValues(formData);
  let target = scheduleAddress(tripId);
  try {
    const [trip, item] = await Promise.all([
      getTripForMember(tripId, user.id),
      getScheduleItemForMember(tripId, itemId, user.id),
    ]);
    // Before the item check, so an old tab hears why even when the item is gone too.
    if (trip && isTripOverAt(trip, new Date())) return { errors: { form: PLAN_LOCKED }, values: typed };
    // Not in the trip, or no such item: nothing changes, and the page shows the schedule.
    if (trip && item) {
      // The kind comes from the saved item, never from the form.
      const values = { ...typed, kind: item.fromIdea ? "idea" : "new", ideaId: item.ideaId ?? "" };
      const result = validateScheduleInput(
        values,
        tripDays(trip.startDate, trip.endDate).map((d) => d.day),
      );
      if (!result.ok) return { errors: result.errors, values: typed };
      const moved = await moveScheduleItem(tripId, itemId, user.id, result.value);
      if (!moved && (await isPlanLocked(tripId, user.id))) {
        return { errors: { form: PLAN_LOCKED }, values: typed };
      }
      if (moved) notifyLater({ kind: "schedule", tripId, actorId: user.id });
      target = dayAddress(tripId, result.value.day);
    }
  } catch {
    return { errors: { form: SAVE_FAILED }, values: typed };
  }

  refresh(tripId);
  redirect(target);
}

// The drag on the schedule: another day, same time. It stays on the page, so it sends back an
// error instead of redirecting. The arguments come from the browser, so they are checked like a
// form: the day must be one of the trip's, and the database decides who may move the item.
export async function moveItemToDayAction(
  tripId: string,
  itemId: string,
  day: string,
): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if ([tripId, itemId, day].some((value) => typeof value !== "string")) return { error: SAVE_FAILED };

  try {
    const trip = await getTripForMember(tripId, user.id);
    if (!trip) return { error: SAVE_FAILED };
    if (isTripOverAt(trip, new Date())) return { error: PLAN_LOCKED };
    if (!tripDays(trip.startDate, trip.endDate).some((option) => option.day === day)) {
      return { error: "That day isn't in the trip anymore." };
    }
    if (!(await setScheduleItemDay(tripId, itemId, user.id, day))) {
      return { error: (await isPlanLocked(tripId, user.id)) ? PLAN_LOCKED : SAVE_FAILED };
    }
    notifyLater({ kind: "schedule", tripId, actorId: user.id });
  } catch {
    return { error: SAVE_FAILED };
  }

  refresh(tripId);
  return {};
}

export type RemoveScheduleItemState = { error?: string };

// Takes an item off the schedule. For an idea item that sends the idea back to Approved; for
// a new item it deletes it for good. Repeating it is harmless.
export async function removeScheduleItemAction(
  _prev: RemoveScheduleItemState,
  formData: FormData,
): Promise<RemoveScheduleItemState> {
  const user = await getCurrentUser();

  const tripId = readId(formData, "tripId");
  const itemId = readId(formData, "itemId");
  if (tripId === "") redirect("/trips");
  if (itemId === "") redirect(scheduleAddress(tripId));

  let address = scheduleAddress(tripId);
  try {
    // Read first only to know which day to return to.
    const item = await getScheduleItemForMember(tripId, itemId, user.id);
    if (item) address = dayAddress(tripId, item.day);
    const removed = await removeScheduleItem(tripId, itemId, user.id);
    if (!removed && (await isPlanLocked(tripId, user.id))) return { error: PLAN_LOCKED };
    if (removed) notifyLater({ kind: "schedule", tripId, actorId: user.id });
  } catch {
    return { error: SAVE_FAILED };
  }

  refresh(tripId);
  redirect(address);
}
