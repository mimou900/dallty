// The app's icons. Names on the left are what the code uses, names on the right are Phosphor's
// (https://phosphoricons.com). To add one: add a line, run `node scripts/icons.mjs`.
// Each icon is its own small file with only the weights listed, so pages stay light.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const F = "fill"; // selected, or a rating star
const D = "duotone"; // on a tile
const B = "bold"; // small, or on a strong colour

const ICONS = {
  Accessibility: ["wheelchair", D],
  Armchair: ["armchair", D],
  ArrowLeft: ["arrow-left"],
  ArrowRight: ["arrow-right"],
  Baby: ["baby", D],
  BadgeCheck: ["seal-check", D],
  Ban: ["prohibit", B],
  Bell: ["bell", F, D],
  BellRing: ["bell-ringing", D],
  Brush: ["paint-brush", D],
  Briefcase: ["briefcase", D],
  Building: ["buildings", D],
  Calendar: ["calendar-blank", D],
  CalendarCheck: ["calendar-check", F, D],
  CalendarClock: ["clock-countdown", D],
  CalendarDays: ["calendar-dots", F, D],
  CalendarPlus: ["calendar-plus"],
  CalendarX: ["calendar-x"],
  Camera: ["camera"],
  Car: ["car", D],
  ChartBar: ["chart-bar", F, D],
  Certificate: ["certificate", D],
  Check: ["check", B],
  ChevronDown: ["caret-down"],
  ChevronLeft: ["caret-left"],
  ChevronRight: ["caret-right"],
  ChevronUp: ["caret-up"],
  ChevronsUpDown: ["caret-up-down"],
  Circle: ["circle", F],
  CircleAlert: ["warning-circle", B],
  CircleCheck: ["check-circle", F],
  CircleX: ["x-circle", B],
  Clipboard: ["clipboard-text", F, D],
  Clock: ["clock", D],
  Coffee: ["coffee", D],
  Coins: ["coins", D],
  Copy: ["copy"],
  CreditCard: ["credit-card", F, D],
  Crosshair: ["crosshair"],
  Dashboard: ["squares-four", F, D],
  Devices: ["devices", D],
  Download: ["download-simple"],
  Drop: ["drop", D],
  Ellipsis: ["dots-three", B],
  Eye: ["eye"],
  EyeOff: ["eye-slash"],
  Flag: ["flag"],
  Flower: ["flower", D],
  Globe: ["globe", D],
  Grip: ["dots-six-vertical"],
  HairDryer: ["hair-dryer", D],
  Gem: ["sketch-logo", D],
  Hand: ["hand", D],
  HandCoins: ["hand-coins", D],
  Heart: ["heart", F],
  Lotus: ["flower-lotus", D],
  Medal: ["medal", D],
  History: ["clock-counter-clockwise", F, D],
  Home: ["house", F, D],
  Hotel: ["bed", D],
  Hourglass: ["hourglass-medium", B, F],
  Image: ["image", D],
  Images: ["images"],
  Info: ["info"],
  Key: ["key", D],
  Languages: ["translate"],
  Link: ["link"],
  List: ["list-bullets"],
  Loader: ["circle-notch", B],
  Locate: ["gps-fix"],
  Lock: ["lock-simple"],
  LogOut: ["sign-out"],
  Mail: ["envelope-simple", D],
  Man: ["gender-male"],
  Map: ["map-trifold"],
  MapPin: ["map-pin", D],
  Menu: ["list", B],
  Minus: ["minus", B],
  Crop: ["crop"],
  Moon: ["moon"],
  Navigation: ["navigation-arrow"],
  Note: ["note-pencil", D],
  PanelLeft: ["sidebar-simple"],
  Pause: ["pause-circle"],
  Paw: ["paw-print", D],
  Pencil: ["pencil-simple"],
  Phone: ["phone", D],
  PhoneMissed: ["phone-x"],
  Play: ["play-circle"],
  Plus: ["plus", B],
  Question: ["question"],
  Receipt: ["receipt", D],
  Refresh: ["arrows-clockwise"],
  Restart: ["arrow-counter-clockwise"],
  Save: ["floppy-disk"],
  Scissors: ["scissors", F, D],
  Scroll: ["scroll", F, D],
  Search: ["magnifying-glass", F],
  Send: ["paper-plane-tilt"],
  Settings: ["gear-six", F, D],
  Share: ["share-network"],
  ShieldAlert: ["shield-warning", D],
  ShieldCheck: ["shield-check", D],
  Sliders: ["sliders-horizontal"],
  Smartphone: ["device-mobile", D],
  Sparkles: ["sparkle", F],
  Star: ["star", F, D],
  Store: ["storefront", F, D],
  Sun: ["sun", F, D],
  Tag: ["tag", F, D],
  Trash: ["trash", D],
  Undo: ["arrow-u-up-left"],
  User: ["user", F, D],
  UserCog: ["user-gear", F, D],
  UserX: ["user-minus"],
  Users: ["users-three", F, D],
  Wallet: ["wallet", F, D],
  Warning: ["warning", D],
  WarningCircle: ["warning-circle", F],
  Wifi: ["wifi-high", D],
  WifiOff: ["wifi-slash"],
  Woman: ["gender-female"],
  X: ["x", B],
};

const OUT = "src/components/icons";
const read = (name, weight) => {
  const file = weight === "regular" ? name : `${name}-${weight}`;
  const svg = readFileSync(
    `node_modules/@phosphor-icons/core/assets/${weight}/${file}.svg`,
    "utf8",
  );
  return [...svg.matchAll(/<path d="([^"]+)"( opacity="0.2")?/g)].map(
    (m) => (m[2] ? "~" : "") + m[1],
  );
};
const kebab = (s) => s.replace(/(?!^)([A-Z])/g, "-$1").toLowerCase();

rmSync(`${OUT}/set`, { recursive: true, force: true });
mkdirSync(`${OUT}/set`, { recursive: true });
const lines = [];
for (const [name, [source, ...weights]] of Object.entries(ICONS)) {
  const paths = Object.fromEntries(["regular", ...weights].map((w) => [w, read(source, w)]));
  writeFileSync(
    `${OUT}/set/${kebab(name)}.ts`,
    `import { icon } from "../icon";\n\nexport const ${name} = /* @__PURE__ */ icon(${JSON.stringify(paths)});\n`,
  );
  lines.push(`export { ${name} } from "./set/${kebab(name)}";`);
}
writeFileSync(
  `${OUT}/index.ts`,
  `// Written by scripts/icons.mjs. Add icons there.\nexport type { Icon } from "./icon";\n${lines.join("\n")}\n`,
);
execFileSync(
  process.execPath,
  ["node_modules/prettier/bin/prettier.cjs", "--write", "--log-level", "warn", OUT],
  { stdio: "inherit" },
);
console.log(`${lines.length} icons`);
