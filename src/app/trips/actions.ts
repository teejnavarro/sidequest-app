"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { INSTALL_CARD_COOKIE } from "@/lib/install";
import { validateLastDay, validateTripInput } from "@/lib/trip-input";
import type { LastDayFormState, TripFormState, TripFormValues } from "@/lib/trip-form-state";
import { formatTripRange, isTripOverAt } from "@/lib/trip-dates";
import type { MemberFormState } from "@/lib/member-form-state";
import {
  createTrip,
  deleteTripForOwner,
  extendFinishedTrip,
  getTripForMember,
  leaveTrip,
  updateTripForMember,
} from "@/lib/trips";

// Only these six fields are ever read from the form. Anything else a visitor
// adds (an ownerId, say) is never looked at.
function readValues(formData: FormData): TripFormValues {
  const text = (key: keyof TripFormValues) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    name: text("name"),
    startDate: text("startDate"),
    endDate: text("endDate"),
    timeZone: text("timeZone"),
    currency: text("currency"),
    destination: text("destination"),
  };
}

export async function createTripAction(
  _prev: TripFormState,
  formData: FormData,
): Promise<TripFormState> {
  const user = await getCurrentUser(); // never trust the client: re-check the session

  const values = readValues(formData);
  const result = validateTripInput(values);
  if (!result.ok) return { errors: result.errors, values };

  let tripId: string;
  try {
    tripId = await createTrip(user.id, result.value);
  } catch {
    return {
      errors: { form: "Couldn't save the trip. Please try again." },
      values,
    };
  }

  revalidatePath("/trips");
  redirect(`/trips/${tripId}/schedule`); // redirect works by throwing: keep it outside try/catch
}

export async function updateTripAction(
  _prev: TripFormState,
  formData: FormData,
): Promise<TripFormState> {
  const user = await getCurrentUser();

  const values = readValues(formData);
  const tripIdField = formData.get("tripId");
  const tripId = typeof tripIdField === "string" ? tripIdField : "";

  const result = validateTripInput(values);
  if (!result.ok) return { errors: result.errors, values };

  let saved: Awaited<ReturnType<typeof updateTripForMember>>;
  try {
    // Who may change this trip is decided only in here, never by the form.
    saved = tripId === "" ? "not-found" : await updateTripForMember(tripId, user.id, result.value);
  } catch {
    return {
      errors: { form: "Couldn't save the trip. Please try again." },
      values,
    };
  }
  if (saved === "currency-locked") {
    return { errors: { currency: "Can't change once costs are logged." }, values };
  }
  if (saved === "not-found") {
    return { errors: { form: "We couldn't find that trip." }, values };
  }

  if (saved === "over") {
    // Wanted redraw: the same address now shows Trip settings.
    revalidatePath(`/trips/${tripId}`, "layout");
    redirect(`/trips/${tripId}/edit`);
  }

  revalidatePath("/trips");
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(`/trips/${tripId}/schedule`);
}

// Moves the last day of a trip that is over. Only tripId and endDate are read; who may do it,
// and whether it still applies, is decided in extendFinishedTrip. A save that no longer applies
// reloads the edit address, which then shows what is true now.
export async function extendTripAction(
  _prev: LastDayFormState,
  formData: FormData,
): Promise<LastDayFormState> {
  const user = await getCurrentUser();

  const text = (key: string) => {
    const field = formData.get(key);
    return typeof field === "string" ? field : "";
  };
  const tripId = text("tripId");
  const value = text("endDate");
  if (tripId === "") redirect("/trips");

  const result = validateLastDay(value);
  if (!result.ok) return { error: result.error, value };

  let moved: boolean;
  try {
    moved = await extendFinishedTrip(tripId, user.id, result.date);
    if (!moved) {
      const trip = await getTripForMember(tripId, user.id);
      if (trip && trip.ownerId === user.id && isTripOverAt(trip, new Date()) && result.date <= trip.endDate) {
        return { error: `Pick a day after ${formatTripRange(trip.endDate, trip.endDate)}.`, value };
      }
    }
  } catch {
    return { formError: "Couldn't save the trip. Please try again.", value };
  }

  if (moved) revalidatePath("/trips");
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(`/trips/${tripId}/${moved ? "schedule" : "edit"}`); // keep outside try/catch
}

export type DeleteTripState = { error?: string };

// Permanently deletes a trip, for its owner only. Whether or not a trip was removed, the
// person ends up on My trips: a repeated or forged request changes nothing and reveals
// nothing about which trips exist.
export async function deleteTripAction(
  _prev: DeleteTripState,
  formData: FormData,
): Promise<DeleteTripState> {
  const user = await getCurrentUser(); // never trust the client: re-check the session

  const tripIdField = formData.get("tripId");
  const tripId = typeof tripIdField === "string" ? tripIdField : "";
  if (tripId === "") redirect("/trips");

  try {
    // Who may delete is decided only in here, never by the form or by a hidden link.
    await deleteTripForOwner(tripId, user.id);
  } catch {
    return { error: "Couldn't delete the trip. Please try again." };
  }

  revalidatePath("/trips");
  redirect("/trips"); // redirect works by throwing: keep it outside try/catch
}

// A member leaves the trip. The owner can't (they hand the trip over first), so they go back
// to Edit trip; a stranger or a repeat goes to My trips like a success, revealing nothing.
export async function leaveTripAction(
  _prev: MemberFormState,
  formData: FormData,
): Promise<MemberFormState> {
  const user = await getCurrentUser(); // never trust the client: re-check the session

  const tripIdField = formData.get("tripId");
  const tripId = typeof tripIdField === "string" ? tripIdField : "";
  if (tripId === "") redirect("/trips");

  let result: Awaited<ReturnType<typeof leaveTrip>>;
  try {
    result = await leaveTrip(tripId, user.id);
  } catch {
    return { error: "Couldn't leave the trip. Please try again." };
  }
  if (result === "owner") redirect(`/trips/${tripId}/edit`);
  if (result === "not-found") redirect("/trips");

  revalidatePath("/trips");
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect("/trips"); // redirect works by throwing: keep it outside try/catch
}

// The X on the "Get the app" card: this phone stops being asked, also after signing out. No
// session check, because nothing of anybody's is read or changed.
export async function closeInstallCardAction(): Promise<void> {
  (await cookies()).set(INSTALL_CARD_COOKIE, "closed", {
    maxAge: 400 * 24 * 60 * 60, // the longest a browser keeps one
    path: "/trips",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  });
}
