"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createBooking, deleteBooking, updateBooking } from "@/lib/bookings";
import { validateBookingInput } from "@/lib/booking-input";
import type { BookingFormState, BookingFormValues } from "@/lib/booking-form-state";
import { emptyBookingValues } from "@/lib/booking-form-state";
import { getCurrentUser } from "@/lib/current-user";
import { notifyLater } from "@/lib/notify-later";
import { isPlanLocked } from "@/lib/plan-lock";
import { isTripOverAt, PLAN_LOCKED } from "@/lib/trip-dates";
import { getTripForMember } from "@/lib/trips";

// Only these named fields are ever read from the form, plus the trip and booking ids. The ids
// only say WHICH trip or booking: who may add, change or delete is decided inside the
// database query, not here.
function readValues(formData: FormData): BookingFormValues {
  const values = { ...emptyBookingValues };
  for (const key of Object.keys(values) as (keyof BookingFormValues)[]) {
    const value = formData.get(key);
    values[key] = typeof value === "string" ? value : "";
  }
  return values;
}

function readId(formData: FormData, key: "tripId" | "bookingId"): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

const listAddress = (tripId: string) => `/trips/${tripId}/bookings`;
const SAVE_FAILED = "Couldn't save the booking. Please try again.";

// Both pages show bookings, so both are refreshed after any change.
function refresh(tripId: string) {
  revalidatePath(listAddress(tripId));
  revalidatePath(`/trips/${tripId}/schedule`);
}

export async function createBookingAction(
  _prev: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const user = await getCurrentUser(); // never trust the client: re-check the session

  const tripId = readId(formData, "tripId");
  if (tripId === "") redirect("/trips");

  // Days are checked against the trip's dates. Not in the trip: back to the list, like a save
  // that changed nothing.
  const trip = await getTripForMember(tripId, user.id).catch(() => undefined);
  if (trip === null) redirect(listAddress(tripId)); // keep outside try/catch
  if (trip === undefined) return { errors: { form: SAVE_FAILED }, values: readValues(formData) };
  // Before the fields are checked: after a date change the chosen days may have left the trip.
  if (isTripOverAt(trip, new Date())) return { errors: { form: PLAN_LOCKED }, values: readValues(formData) };

  const values = readValues(formData);
  const result = validateBookingInput(values, trip);
  if (!result.ok) return { errors: result.errors, values };

  let id: string | null;
  try {
    // A person who is not in the trip adds nothing; the same redirect follows either way.
    id = await createBooking(tripId, user.id, result.value);
    if (!id && (await isPlanLocked(tripId, user.id))) return { errors: { form: PLAN_LOCKED }, values };
  } catch {
    return { errors: { form: SAVE_FAILED }, values };
  }

  refresh(tripId);
  if (id) notifyLater({ kind: "bookings", tripId, actorId: user.id, bookingId: id });
  redirect(id ? `${listAddress(tripId)}#booking-${id}` : listAddress(tripId)); // keep outside try/catch
}

export async function updateBookingAction(
  _prev: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const user = await getCurrentUser();

  const tripId = readId(formData, "tripId");
  const bookingId = readId(formData, "bookingId");
  if (tripId === "") redirect("/trips");
  if (bookingId === "") redirect(listAddress(tripId));

  // Days are checked against the trip's dates. Not in the trip: back to the list, like a save
  // that changed nothing.
  const trip = await getTripForMember(tripId, user.id).catch(() => undefined);
  if (trip === null) redirect(listAddress(tripId)); // keep outside try/catch
  if (trip === undefined) return { errors: { form: SAVE_FAILED }, values: readValues(formData) };
  // Before the fields are checked: after a date change the chosen days may have left the trip.
  if (isTripOverAt(trip, new Date())) return { errors: { form: PLAN_LOCKED }, values: readValues(formData) };

  const values = readValues(formData);
  const result = validateBookingInput(values, trip);
  if (!result.ok) return { errors: result.errors, values };

  try {
    // Changing nothing (not found, not a member) ends in the same place as success.
    const saved = await updateBooking(tripId, bookingId, user.id, result.value);
    if (!saved && (await isPlanLocked(tripId, user.id))) return { errors: { form: PLAN_LOCKED }, values };
  } catch {
    return { errors: { form: SAVE_FAILED }, values };
  }

  refresh(tripId);
  redirect(`${listAddress(tripId)}#booking-${bookingId}`);
}

export type DeleteBookingState = { error?: string };

export async function deleteBookingAction(
  _prev: DeleteBookingState,
  formData: FormData,
): Promise<DeleteBookingState> {
  const user = await getCurrentUser();

  const tripId = readId(formData, "tripId");
  const bookingId = readId(formData, "bookingId");
  if (tripId === "") redirect("/trips");
  if (bookingId === "") redirect(listAddress(tripId));

  try {
    const deleted = await deleteBooking(tripId, bookingId, user.id);
    if (!deleted && (await isPlanLocked(tripId, user.id))) return { error: PLAN_LOCKED };
  } catch {
    return { error: "Couldn't delete the booking. Please try again." };
  }

  refresh(tripId);
  revalidatePath(`/trips/${tripId}/costs`); // what was logged from it is in the trash now
  redirect(listAddress(tripId));
}
