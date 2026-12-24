import Link from "next/link";
import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  inverted?: boolean;
  href?: string;
}

export function Logo({ className, inverted = false, href = "/" }: LogoProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <span
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105",
          inverted ? "bg-white text-slate-950" : "bg-slate-950 text-white"
        )}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 6.5H6.5L8.2 15.2C8.4 16.2 9.2 16.9 10.2 16.9H17.4C18.3 16.9 19.1 16.3 19.3 15.4L20.8 9.2H7.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="10.5" cy="20" r="1.5" fill="currentColor" />
          <circle cx="17.2" cy="20" r="1.5" fill="currentColor" />
          <path
            d="M12.2 12.2L13.7 13.7L16.4 11"
            stroke={inverted ? "#1D4ED8" : "#60A5FA"}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span
        className={cn(
          "text-xl font-bold tracking-tight",
          inverted ? "text-white" : "text-slate-950"
        )}
      >
        Cartivo<span className="text-blue-600">.</span>
      </span>
    </span>
  );

  if (!href) return content;
  return (
    <Link href={href} className="group inline-flex items-center focus:outline-none">
      {content}
    </Link>
  );
}
