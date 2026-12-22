import type { ReactNode } from "react";
import { Globe, Mail, ShieldCheck } from "lucide-react";
import {
  siApache,
  siApachetomcat,
  siBun,
  siCaddy,
  siDeno,
  siFlutter,
  siGo,
  siMariadb,
  siMongodb,
  siMysql,
  siNginx,
  siNodedotjs,
  siOpenjdk,
  siPhp,
  siPostgresql,
  siPython,
  siRabbitmq,
  siRedis,
  siRuby,
  siRust,
  type SimpleIcon,
} from "simple-icons";

interface BrandMeta {
  label: string;
  bg: string;
  ring: string;
  color: string;
  si?: SimpleIcon;
  icon?: ReactNode;
}

const BRAND_MAP: Record<string, BrandMeta> = {
  node: {
    label: "JS",
    bg: "bg-[#5FA04E]/15",
    ring: "ring-[#5FA04E]/35",
    color: "#68B555",
    si: siNodedotjs,
  },
  bun: {
    label: "Bun",
    bg: "bg-[#FBF0DF]/12",
    ring: "ring-[#FBF0DF]/30",
    color: "#FBF0DF",
    si: siBun,
  },
  deno: {
    label: "Dn",
    bg: "bg-zinc-200/12",
    ring: "ring-zinc-300/30",
    color: "#F4F4F5",
    si: siDeno,
  },
  rust: {
    label: "Rs",
    bg: "bg-orange-500/15",
    ring: "ring-orange-500/35",
    color: "#F97316",
    si: siRust,
  },
  go: {
    label: "Go",
    bg: "bg-[#00ADD8]/15",
    ring: "ring-[#00ADD8]/35",
    color: "#00ADD8",
    si: siGo,
  },
  python: {
    label: "Py",
    bg: "bg-[#3776AB]/18",
    ring: "ring-[#FFD43B]/35",
    color: "#5EA4E0",
    si: siPython,
  },
  php: {
    label: "PHP",
    bg: "bg-[#777BB4]/18",
    ring: "ring-[#8B8FD1]/35",
    color: "#989CD6",
    si: siPhp,
  },
  java: {
    label: "Jv",
    bg: "bg-amber-500/15",
    ring: "ring-amber-400/35",
    color: "#F59E0B",
    si: siOpenjdk,
  },
  ruby: {
    label: "Rb",
    bg: "bg-[#CC342D]/18",
    ring: "ring-[#E5484D]/35",
    color: "#F0564F",
    si: siRuby,
  },
  flutter: {
    label: "Fl",
    bg: "bg-[#02569B]/20",
    ring: "ring-[#54C5F8]/35",
    color: "#54C5F8",
    si: siFlutter,
  },
  nginx: {
    label: "N",
    bg: "bg-[#009639]/15",
    ring: "ring-[#00B44B]/35",
    color: "#22C55E",
    si: siNginx,
  },
  apache: {
    label: "A",
    bg: "bg-[#7C297D]/20",
    ring: "ring-[#C084FC]/35",
    color: "#C86DD7",
    si: siApache,
  },
  caddy: {
    label: "C",
    bg: "bg-[#1F88C0]/18",
    ring: "ring-[#38BDF8]/35",
    color: "#38BDF8",
    si: siCaddy,
  },
  tomcat: {
    label: "Tc",
    bg: "bg-[#F8DC75]/15",
    ring: "ring-[#F8DC75]/35",
    color: "#F8DC75",
    si: siApachetomcat,
  },
  http_server: {
    label: "H",
    bg: "bg-zinc-500/15",
    ring: "ring-zinc-400/30",
    color: "#E4E4E7",
    icon: <Globe className="h-[58%] w-[58%]" />,
  },
  postgres: {
    label: "PG",
    bg: "bg-[#4169E1]/18",
    ring: "ring-[#60A5FA]/35",
    color: "#6A95FF",
    si: siPostgresql,
  },
  mysql: {
    label: "My",
    bg: "bg-[#4479A1]/18",
    ring: "ring-[#F29111]/35",
    color: "#4FA4D8",
    si: siMysql,
  },
  mariadb: {
    label: "Ma",
    bg: "bg-[#003545]/40",
    ring: "ring-teal-400/35",
    color: "#5EEAD4",
    si: siMariadb,
  },
  mongodb: {
    label: "Mg",
    bg: "bg-[#47A248]/15",
    ring: "ring-[#47A248]/35",
    color: "#4ADE80",
    si: siMongodb,
  },
  redis: {
    label: "Rd",
    bg: "bg-[#FF4438]/15",
    ring: "ring-[#FF4438]/35",
    color: "#FF5A4E",
    si: siRedis,
  },
  memcached: {
    label: "Mc",
    bg: "bg-teal-500/15",
    ring: "ring-teal-400/35",
    color: "#5EEAD4",
  },
  rabbitmq: {
    label: "MQ",
    bg: "bg-[#FF6600]/15",
    ring: "ring-[#FF6600]/35",
    color: "#FF7A1F",
    si: siRabbitmq,
  },
  mailpit: {
    label: "Mp",
    bg: "bg-violet-500/15",
    ring: "ring-violet-400/35",
    color: "#C4B5FD",
    icon: <Mail className="h-[58%] w-[58%]" />,
  },
  mkcert: {
    label: "CA",
    bg: "bg-emerald-500/15",
    ring: "ring-emerald-400/35",
    color: "#6EE7B7",
    icon: <ShieldCheck className="h-[58%] w-[58%]" />,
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
  variant = "boxed",
}: {
  id: string;
  size?: keyof typeof SIZE_CLASSES;
  variant?: "boxed" | "plain";
}) {
  const meta = BRAND_MAP[id] ?? {
    label: id.slice(0, 2).toUpperCase(),
    bg: "bg-zinc-800",
    ring: "ring-zinc-700",
    color: "#D4D4D8",
  };
  if (variant === "plain") {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center font-bold tracking-tight ${SIZE_CLASSES[size]}`}
        style={{ color: meta.color }}
        aria-hidden="true"
      >
        {meta.si ? (
          <svg
            viewBox="0 0 24 24"
            className="h-[88%] w-[88%]"
            fill="currentColor"
            role="img"
            aria-label={meta.si.title}
          >
            <path d={meta.si.path} />
          </svg>
        ) : (
          (meta.icon ?? meta.label)
        )}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center font-bold tracking-tight ring-1 ${SIZE_CLASSES[size]} ${meta.bg} ${meta.ring}`}
      style={{ color: meta.color }}
      aria-hidden="true"
    >
      {meta.si ? (
        <svg
          viewBox="0 0 24 24"
          className="h-[62%] w-[62%]"
          fill="currentColor"
          role="img"
          aria-label={meta.si.title}
        >
          <path d={meta.si.path} />
        </svg>
      ) : (
        (meta.icon ?? meta.label)
      )}
    </span>
  );
}
