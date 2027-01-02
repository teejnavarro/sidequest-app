// What the Notifications card shows, checked in this order: an iPhone only has notifications
// once Sidequest is on its Home Screen, so that comes before "unsupported".

export function cardState(phone: {
  iphone: boolean;
  installed: boolean;
  supported: boolean;
  permission: string;
  on: boolean;
}): "iphone" | "unsupported" | "blocked" | "on" | "off" {
  if (phone.iphone && !phone.installed) return "iphone";
  if (!phone.supported) return "unsupported";
  if (phone.permission === "denied") return "blocked";
  return phone.on ? "on" : "off";
}
