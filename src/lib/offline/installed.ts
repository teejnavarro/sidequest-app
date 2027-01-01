// Whether this page is the installed app rather than a browser tab. iPhones say so on navigator.
export const installed = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
