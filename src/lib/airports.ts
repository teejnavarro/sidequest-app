// The airports a booking can leave from or land at. Plain data: safe on client and server.
// Each carries its IANA zone, so a flight time is shown in the airport's own local time.
// Anything not here is entered with "Other airport" (a typed name and a picked zone).

export type Airport = {
  code: string; // IATA
  city: string;
  airport?: string; // only where a city has more than one airport
  zone: string;
  country: string; // the <optgroup> label
};

const row = (country: string, zone: string, entries: [string, string, string?][]): Airport[] =>
  entries.map(([code, city, airport]) => ({ code, city, airport, zone, country }));

export const AIRPORTS: Airport[] = [
  ...row("Philippines", "Asia/Manila", [
    ["MNL", "Manila"],
    ["CRK", "Clark"],
    ["CEB", "Cebu"],
    ["DVO", "Davao"],
    ["ILO", "Iloilo"],
    ["BCD", "Bacolod"],
    ["PPS", "Puerto Princesa"],
    ["MPH", "Caticlan (Boracay)"],
    ["KLO", "Kalibo"],
    ["TAG", "Bohol"],
    ["IAO", "Siargao"],
    ["USU", "Coron"],
    ["CGY", "Cagayan de Oro"],
    ["ZAM", "Zamboanga"],
    ["TAC", "Tacloban"],
    ["LAO", "Laoag"],
  ]),
  ...row("Vietnam", "Asia/Ho_Chi_Minh", [
    ["SGN", "Ho Chi Minh City"],
    ["HAN", "Hanoi"],
    ["DAD", "Da Nang"],
    ["CXR", "Nha Trang"],
    ["PQC", "Phu Quoc"],
    ["DLI", "Da Lat"],
  ]),
  ...row("Thailand", "Asia/Bangkok", [
    ["BKK", "Bangkok", "Suvarnabhumi"],
    ["DMK", "Bangkok", "Don Mueang"],
    ["HKT", "Phuket"],
    ["CNX", "Chiang Mai"],
    ["USM", "Koh Samui"],
    ["KBV", "Krabi"],
  ]),
  ...row("Singapore", "Asia/Singapore", [["SIN", "Singapore"]]),
  ...row("Malaysia", "Asia/Kuala_Lumpur", [
    ["KUL", "Kuala Lumpur"],
    ["PEN", "Penang"],
    ["BKI", "Kota Kinabalu"],
  ]),
  ...row("Indonesia", "Asia/Jakarta", [["CGK", "Jakarta"]]),
  ...row("Indonesia", "Asia/Makassar", [["DPS", "Bali"]]),
  ...row("Cambodia", "Asia/Phnom_Penh", [["PNH", "Phnom Penh"]]),
  ...row("Brunei", "Asia/Brunei", [["BWN", "Bandar Seri Begawan"]]),
  ...row("Japan", "Asia/Tokyo", [
    ["NRT", "Tokyo", "Narita"],
    ["HND", "Tokyo", "Haneda"],
    ["KIX", "Osaka", "Kansai"],
    ["NGO", "Nagoya"],
    ["FUK", "Fukuoka"],
    ["CTS", "Sapporo"],
    ["OKA", "Okinawa"],
  ]),
  ...row("South Korea", "Asia/Seoul", [
    ["ICN", "Seoul", "Incheon"],
    ["GMP", "Seoul", "Gimpo"],
    ["PUS", "Busan"],
    ["CJU", "Jeju"],
  ]),
  ...row("Taiwan", "Asia/Taipei", [
    ["TPE", "Taipei"],
    ["KHH", "Kaohsiung"],
  ]),
  ...row("Hong Kong", "Asia/Hong_Kong", [["HKG", "Hong Kong"]]),
  ...row("Macau", "Asia/Macau", [["MFM", "Macau"]]),
  ...row("China", "Asia/Shanghai", [
    ["PEK", "Beijing"],
    ["PVG", "Shanghai", "Pudong"],
    ["CAN", "Guangzhou"],
    ["XMN", "Xiamen"],
  ]),
  ...row("Middle East", "Asia/Dubai", [["DXB", "Dubai"]]),
  ...row("Middle East", "Asia/Qatar", [["DOH", "Doha"]]),
  ...row("Australia", "Australia/Sydney", [["SYD", "Sydney"]]),
  ...row("Australia", "Australia/Melbourne", [["MEL", "Melbourne"]]),
  ...row("Australia", "Australia/Perth", [["PER", "Perth"]]),
  ...row("USA and Guam", "America/Los_Angeles", [
    ["LAX", "Los Angeles"],
    ["SFO", "San Francisco"],
  ]),
  ...row("USA and Guam", "Pacific/Honolulu", [["HNL", "Honolulu"]]),
  ...row("USA and Guam", "Pacific/Guam", [["GUM", "Guam"]]),
];

export const OTHER_AIRPORT = "other";

export function airportByCode(code: string): Airport | undefined {
  return AIRPORTS.find((airport) => airport.code === code);
}

// "Tokyo, Narita (NRT)" or "Manila (MNL)".
export function airportLabel(airport: Airport): string {
  return `${airport.city}${airport.airport ? `, ${airport.airport}` : ""} (${airport.code})`;
}

// The countries in list order, each with its airports, for <optgroup>.
export function airportGroups(): { country: string; airports: Airport[] }[] {
  const groups: { country: string; airports: Airport[] }[] = [];
  for (const airport of AIRPORTS) {
    const last = groups[groups.length - 1];
    if (last?.country === airport.country) last.airports.push(airport);
    else groups.push({ country: airport.country, airports: [airport] });
  }
  return groups;
}
