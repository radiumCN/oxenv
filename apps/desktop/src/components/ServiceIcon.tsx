import type { ReactNode } from "react";
import {
  Box,
  Coffee,
  Cpu,
  Database,
  Feather,
  Gem,
  Globe,
  Hexagon,
  Layers,
  Leaf,
  Lock,
  Mail,
  Rabbit,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";

interface BrandMeta {
  label: string;
  bg: string;
  ring: string;
  text: string;
  icon?: ReactNode;
}

const BRAND_MAP: Record<string, BrandMeta> = {
  node: {
    label: "JS",
    bg: "bg-emerald-500/15",
    ring: "ring-emerald-500/30",
    text: "text-emerald-400",
    icon: <Hexagon className="h-3/5 w-3/5" />,
  },
  bun: {
    label: "Bun",
    bg: "bg-amber-100/15",
    ring: "ring-amber-200/30",
    text: "text-amber-100",
    icon: <Zap className="h-3/5 w-3/5" />,
  },
  deno: {
    label: "Dn",
    bg: "bg-zinc-200/15",
    ring: "ring-zinc-300/30",
    text: "text-zinc-100",
    icon: <Terminal className="h-3/5 w-3/5" />,
  },
  rust: {
    label: "Rs",
    bg: "bg-orange-500/15",
    ring: "ring-orange-500/30",
    text: "text-orange-400",
    icon: <Cpu className="h-3/5 w-3/5" />,
  },
  go: {
    label: "Go",
    bg: "bg-cyan-500/15",
    ring: "ring-cyan-500/30",
    text: "text-cyan-300",
  },
  python: {
    label: "Py",
    bg: "bg-blue-500/15",
    ring: "ring-yellow-400/35",
    text: "text-yellow-300",
  },
  php: {
    label: "PHP",
    bg: "bg-indigo-500/15",
    ring: "ring-indigo-400/35",
    text: "text-indigo-300",
  },
  java: {
    label: "Jv",
    bg: "bg-orange-500/15",
    ring: "ring-orange-400/35",
    text: "text-orange-300",
    icon: <Coffee className="h-3/5 w-3/5" />,
  },
  ruby: {
    label: "Rb",
    bg: "bg-rose-500/15",
    ring: "ring-rose-500/35",
    text: "text-rose-400",
    icon: <Gem className="h-3/5 w-3/5" />,
  },
  flutter: {
    label: "Fl",
    bg: "bg-sky-500/15",
    ring: "ring-sky-400/35",
    text: "text-sky-300",
    icon: <Layers className="h-3/5 w-3/5" />,
  },
  nginx: {
    label: "N",
    bg: "bg-green-500/15",
    ring: "ring-green-500/35",
    text: "text-green-400",
  },
  apache: {
    label: "A",
    bg: "bg-red-500/15",
    ring: "ring-red-400/35",
    text: "text-red-300",
    icon: <Feather className="h-3/5 w-3/5" />,
  },
  caddy: {
    label: "C",
    bg: "bg-sky-500/15",
    ring: "ring-sky-500/35",
    text: "text-sky-300",
    icon: <Lock className="h-3/5 w-3/5" />,
  },
  tomcat: {
    label: "Tc",
    bg: "bg-yellow-500/15",
    ring: "ring-yellow-500/35",
    text: "text-yellow-300",
  },
  http_server: {
    label: "H",
    bg: "bg-zinc-500/15",
    ring: "ring-zinc-400/30",
    text: "text-zinc-200",
    icon: <Globe className="h-3/5 w-3/5" />,
  },
  postgres: {
    label: "PG",
    bg: "bg-blue-500/15",
    ring: "ring-blue-400/35",
    text: "text-blue-300",
    icon: <Database className="h-3/5 w-3/5" />,
  },
  mysql: {
    label: "My",
    bg: "bg-sky-500/15",
    ring: "ring-amber-400/35",
    text: "text-sky-300",
  },
  mariadb: {
    label: "Ma",
    bg: "bg-teal-500/15",
    ring: "ring-teal-400/35",
    text: "text-teal-300",
  },
  mongodb: {
    label: "Mg",
    bg: "bg-emerald-500/15",
    ring: "ring-emerald-400/35",
    text: "text-emerald-400",
    icon: <Leaf className="h-3/5 w-3/5" />,
  },
  redis: {
    label: "Rd",
    bg: "bg-red-500/15",
    ring: "ring-red-500/35",
    text: "text-red-400",
    icon: <Box className="h-3/5 w-3/5" />,
  },
  memcached: {
    label: "Mc",
    bg: "bg-teal-500/15",
    ring: "ring-teal-500/30",
    text: "text-teal-300",
  },
  rabbitmq: {
    label: "MQ",
    bg: "bg-orange-500/15",
    ring: "ring-orange-500/35",
    text: "text-orange-400",
    icon: <Rabbit className="h-3/5 w-3/5" />,
  },
  mailpit: {
    label: "Mp",
    bg: "bg-violet-500/15",
    ring: "ring-violet-400/35",
    text: "text-violet-300",
    icon: <Mail className="h-3/5 w-3/5" />,
  },
  mkcert: {
    label: "CA",
    bg: "bg-emerald-500/15",
    ring: "ring-emerald-500/35",
    text: "text-emerald-300",
    icon: <ShieldCheck className="h-3/5 w-3/5" />,
  },
};

const SIZE_CLASSES = {
  xs: "h-4 w-4 rounded text-[8px]",
  sm: "h-7 w-7 rounded-md text-[10px]",
  md: "h-9 w-9 rounded-lg text-[11px]",
} as const;

export function ServiceIcon({
  id,
  size = "md",
}: {
  id: string;
  size?: keyof typeof SIZE_CLASSES;
}) {
  const meta = BRAND_MAP[id] ?? {
    label: id.slice(0, 2).toUpperCase(),
    bg: "bg-zinc-800",
    ring: "ring-zinc-700",
    text: "text-zinc-300",
  };
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center font-bold tracking-tight ring-1 ${SIZE_CLASSES[size]} ${meta.bg} ${meta.ring} ${meta.text}`}
    >
      {meta.icon ?? meta.label}
    </span>
  );
}
