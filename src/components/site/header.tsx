import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { LogoMark } from "./logo";
import { ThemeToggle } from "./theme-toggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex items-center gap-2 rounded-md font-semibold tracking-tight focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <LogoMark />
          <span>{siteConfig.name}</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          <span className="hidden sm:contents">
            <Link href="/how-it-works" className={buttonVariants({ variant: "ghost" })}>
              How it works
            </Link>
          </span>
          <ThemeToggle />
          <Link href="/check" className={buttonVariants({ size: "lg", className: "px-3.5" })}>
            Check my home
          </Link>
        </nav>
      </div>
    </header>
  );
}
