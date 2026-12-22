"use client";

import { useActionState, useState } from "react";
import {
  createBookingAction,
  updateBookingAction,
} from "@/app/trips/[tripId]/bookings/actions";
import { Field, SelectBox, describedBy } from "@/components/form-fields";
import { errorClass, focusRing, inputClass, primaryButton, selectClass } from "@/components/ui";
import { OTHER_AIRPORT, airportByCode, airportGroups } from "@/lib/airports";
import type { BookingErrors } from "@/lib/booking-input";
import type { BookingFormState, BookingFormValues } from "@/lib/booking-form-state";
import { currencySymbol } from "@/lib/idea-options";
import { dayAfter } from "@/lib/trip-dates";
import { TIME_ZONES, TIME_ZONE_GROUPS, timeZonePlace } from "@/lib/trip-options";

type BookingFormProps = {
  tripId: string;
  currency: string;
  // The trip's place name for the stay's clock, such as "Vietnam".
  place: string | null;
  // The trip's first and last day: the date boxes only offer these days.
  tripStart: string;
  tripEnd: string;
  values: BookingFormValues;
} & ({ mode: "create" } | { mode: "edit"; bookingId: string });

const placeholder = "placeholder:text-muted";
const GROUPS = airportGroups();

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid min-w-0 gap-5 border-0 p-0">
      <legend className="mb-3 p-0 font-display text-[17px] font-bold">{title}</legend>
      {children}
    </fieldset>
  );
}

// Two boxes side by side once the screen is wide enough to hold both.
const pair = "grid min-w-0 gap-5 min-[360px]:grid-cols-2";

// One end of a flight: the airport, and for an Other airport its name and zone, then the
// day and the time. The time's label follows the airport, so it says whose clock to use.
function FlightEnd({
  side,
  title,
  pickLabel,
  values,
  errors,
  tripStart,
  tripEnd,
}: {
  tripStart: string;
  tripEnd: string;
  side: "from" | "to";
  title: string;
  pickLabel: string;
  values: BookingFormValues;
  errors: BookingErrors;
}) {
  const field = (name: "Airport" | "Name" | "Zone") => `${side}${name}` as keyof BookingFormValues;
  const [airport, setAirport] = useState(values[field("Airport")]);
  const [zone, setZone] = useState(values[field("Zone")]);
  const isOther = airport === OTHER_AIRPORT;
  const place = isOther ? timeZonePlace(zone) : (airportByCode(airport)?.city ?? null);

  const day = side === "from" ? "startDay" : "endDay";
  const time = side === "from" ? "startTime" : "endTime";
  const airportId = field("Airport");

  return (
    <Group title={title}>
      <Field id={airportId} label={pickLabel} error={errors[airportId]}>
        <SelectBox>
          <select
            id={airportId}
            name={airportId}
            value={airport}
            onChange={(event) => setAirport(event.target.value)}
            aria-invalid={errors[airportId] ? true : undefined}
            aria-describedby={describedBy(airportId, errors[airportId])}
            className={selectClass}
          >
            <option value="">Choose an airport</option>
            {GROUPS.map((group) => (
              <optgroup key={group.country} label={group.country}>
                {group.airports.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.city}
                    {option.airport ? `, ${option.airport}` : ""} ({option.code})
                  </option>
                ))}
              </optgroup>
            ))}
            <option value={OTHER_AIRPORT}>Other airport</option>
          </select>
        </SelectBox>
      </Field>

      {isOther ? (
        <>
          <Field id={field("Name")} label="Airport name" error={errors[field("Name")]}>
            <input
              id={field("Name")}
              name={field("Name")}
              type="text"
              defaultValue={values[field("Name")]}
              autoComplete="off"
              aria-invalid={errors[field("Name")] ? true : undefined}
              aria-describedby={describedBy(field("Name"), errors[field("Name")])}
              className={`${inputClass} ${placeholder}`}
            />
          </Field>
          <Field id={field("Zone")} label="Its time zone" error={errors[field("Zone")]}>
            <SelectBox>
              <select
                id={field("Zone")}
                name={field("Zone")}
                value={zone}
                onChange={(event) => setZone(event.target.value)}
                aria-invalid={errors[field("Zone")] ? true : undefined}
                aria-describedby={describedBy(field("Zone"), errors[field("Zone")])}
                className={selectClass}
              >
                <option value="">Pick a time zone</option>
                {TIME_ZONE_GROUPS.map((group) => (
                  <optgroup key={group} label={group}>
                    {TIME_ZONES.filter((option) => option.group === group).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </SelectBox>
          </Field>
        </>
      ) : null}

      <div className={pair}>
        <Field id={day} label="Day" error={errors[day]}>
          <input
            id={day}
            name={day}
            type="date"
            min={tripStart}
            max={side === "to" ? dayAfter(tripEnd) : tripEnd}
            defaultValue={values[day]}
            aria-invalid={errors[day] ? true : undefined}
            aria-describedby={describedBy(day, errors[day])}
            className={inputClass}
          />
        </Field>
        <Field id={time} label={place ? `Time (${place} time)` : "Time"} error={errors[time]}>
          <input
            id={time}
            name={time}
            type="time"
            defaultValue={values[time]}
            aria-invalid={errors[time] ? true : undefined}
            aria-describedby={describedBy(time, errors[time])}
            className={inputClass}
          />
        </Field>
      </div>
    </Group>
  );
}

// One form for adding and editing a booking, a flight or a stay. After an error the server
// sends back what was typed and chosen, so nothing jumps back to empty.
export function BookingForm(props: BookingFormProps) {
  const action = props.mode === "create" ? createBookingAction : updateBookingAction;
  const initial: BookingFormState = { errors: {}, values: props.values };
  const [state, formAction, pending] = useActionState(action, initial);
  const { errors, values } = state;
  const isStay = props.values.kind === "stay";

  const textField = (
    id: keyof BookingFormValues,
    label: string,
    extra: { help?: string; placeholder?: string } = {},
  ) => (
    <Field id={id} label={label} help={extra.help} error={errors[id]}>
      <input
        id={id}
        name={id}
        type="text"
        defaultValue={values[id]}
        placeholder={extra.placeholder}
        autoComplete="off"
        aria-invalid={errors[id] ? true : undefined}
        aria-describedby={describedBy(id, errors[id], extra.help ? "help" : undefined)}
        className={`${inputClass} ${placeholder}`}
      />
    </Field>
  );

  return (
    <form action={formAction} className="grid gap-6" noValidate>
      <input type="hidden" name="tripId" value={props.tripId} />
      <input type="hidden" name="kind" value={props.values.kind} />
      {props.mode === "edit" ? <input type="hidden" name="bookingId" value={props.bookingId} /> : null}

      {isStay ? (
        <>
          <Group title="The stay">
            {textField("name", "Name", { placeholder: "Lagoon View Cottages" })}
            <Field
              id="link"
              label="Google Maps link"
              help="Share the place in Google Maps, then copy the link. It pins down the exact spot."
              error={errors.link}
            >
              <input
                id="link"
                name="link"
                type="url"
                inputMode="url"
                defaultValue={values.link}
                placeholder="Paste it from Google Maps"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={errors.link ? true : undefined}
                aria-describedby={describedBy("link", errors.link, "help")}
                className={`${inputClass} ${placeholder}`}
              />
            </Field>
          </Group>

          <Group title="When">
            <div className={pair}>
              <Field id="startDay" label="Check-in day" error={errors.startDay}>
                <input
                  id="startDay"
                  name="startDay"
                  type="date"
                  min={props.tripStart}
                  max={props.tripEnd}
                  defaultValue={values.startDay}
                  aria-invalid={errors.startDay ? true : undefined}
                  aria-describedby={describedBy("startDay", errors.startDay)}
                  className={inputClass}
                />
              </Field>
              <Field id="startTime" label="Time (optional)" error={errors.startTime}>
                <input
                  id="startTime"
                  name="startTime"
                  type="time"
                  defaultValue={values.startTime}
                  aria-invalid={errors.startTime ? true : undefined}
                  aria-describedby={describedBy("startTime", errors.startTime)}
                  className={inputClass}
                />
              </Field>
            </div>
            <div className={pair}>
              <Field id="endDay" label="Check-out day" error={errors.endDay}>
                <input
                  id="endDay"
                  name="endDay"
                  type="date"
                  min={props.tripStart}
                  max={props.tripEnd}
                  defaultValue={values.endDay}
                  aria-invalid={errors.endDay ? true : undefined}
                  aria-describedby={describedBy("endDay", errors.endDay)}
                  className={inputClass}
                />
              </Field>
              <Field id="endTime" label="Time (optional)" error={errors.endTime}>
                <input
                  id="endTime"
                  name="endTime"
                  type="time"
                  defaultValue={values.endTime}
                  aria-invalid={errors.endTime ? true : undefined}
                  aria-describedby={describedBy("endTime", errors.endTime)}
                  className={inputClass}
                />
              </Field>
            </div>
            <p className="text-[13px] text-muted">
              Times are {props.place ? `${props.place} ` : ""}time, the trip&apos;s clock.
            </p>
          </Group>
        </>
      ) : (
        <>
          <Group title="The flight">
            <div className={pair}>
              {textField("name", "Airline", { placeholder: "Cebu Pacific" })}
              {textField("flightNumber", "Flight number", { placeholder: "5J 5741" })}
            </div>
          </Group>
          <FlightEnd side="from" title="Leaving" pickLabel="From" values={values} errors={errors} tripStart={props.tripStart} tripEnd={props.tripEnd} />
          <FlightEnd side="to" title="Arriving" pickLabel="To" values={values} errors={errors} tripStart={props.tripStart} tripEnd={props.tripEnd} />
          <p className="-mt-2 text-[13px] text-muted">
            Type the times as they&apos;re printed on the ticket.
          </p>
        </>
      )}

      <Group title="Optional">
        {textField("reference", "Booking reference", { placeholder: "QX7RTA" })}

        <Field
          id="pricePerPerson"
          label="Price per person"
          help={
            isStay
              ? undefined
              : "For the trip estimate. Logging what was paid is still done in Costs."
          }
          error={errors.pricePerPerson}
        >
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="min-w-6 text-base font-bold text-muted">
              {currencySymbol(props.currency)}
            </span>
            <input
              id="pricePerPerson"
              name="pricePerPerson"
              type="text"
              inputMode="numeric"
              defaultValue={values.pricePerPerson}
              placeholder={isStay ? "for the whole stay" : "4,800"}
              autoComplete="off"
              aria-invalid={errors.pricePerPerson ? true : undefined}
              aria-describedby={describedBy(
                "pricePerPerson",
                errors.pricePerPerson,
                isStay ? undefined : "help",
              )}
              className={`${inputClass} ${placeholder} flex-1`}
            />
          </div>
        </Field>

        <Field id="notes" label="Notes" error={errors.notes}>
          <textarea
            id="notes"
            name="notes"
            rows={3}
            defaultValue={values.notes}
            placeholder="Anything the group should know"
            aria-invalid={errors.notes ? true : undefined}
            aria-describedby={describedBy("notes", errors.notes)}
            className={`${inputClass} ${placeholder} min-h-24 resize-y py-3 ${focusRing}`}
          />
        </Field>
      </Group>

      <p role="alert" className={`${errorClass} empty:hidden`}>
        {errors.form}
      </p>

      <button type="submit" disabled={pending} className={`${primaryButton} w-full`}>
        {pending ? "Saving…" : "Save booking"}
      </button>
    </form>
  );
}
