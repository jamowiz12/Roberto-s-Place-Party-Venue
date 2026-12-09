
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { normalizeRole, roleWorkspace } from "@/lib/auth/roles";

const links = [
  { href: "/", label: "Home" },
  { href: "/#events", label: "Events" },
  { href: "/packages", label: "Catering Packages" },
  { href: "/menu", label: "Menu" },
] as const;

export default function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [accountHref, setAccountHref] = useState("/login");

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    const updateAccountLink = async (userId: string | null) => {
      if (!userId) {
        if (active) setAccountHref("/login");
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .single();

      const role = normalizeRole(profile?.role);

      if (!active) return;

      if (role === "client") {
        setAccountHref("/client/profile");
      } else if (role) {
        setAccountHref(roleWorkspace(role));
      } else {
        setAccountHref("/login");
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      updateAccountLink(data.session?.user.id ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      updateAccountLink(session?.user.id ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link
          href="/"
          className="brand"
          onClick={() => setOpen(false)}
        >
          <strong>ROBERTO&apos;S PLACE</strong>
          <span>PARTY VENUE &amp; CATERING</span>
        </Link>

        <button
          className="menu-toggle"
          onClick={() => setOpen(!open)}
          aria-label="Toggle navigation"
          aria-expanded={open}
        >
          {open ? "\u00D7" : "\u2630"}
        </button>

        <nav
          className={open ? "nav open" : "nav"}
          aria-label="Main navigation"
        >
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={
                pathname === href ||
                (href === "/#events" && pathname === "/")
                  ? "nav-link active"
                  : "nav-link"
              }
            >
              {label}
            </Link>
          ))}

          <Link
            href="/booking"
            onClick={() => setOpen(false)}
            className="nav-inquiry"
          >
            Book Now
          </Link>

          <Link
            href={accountHref}
            onClick={() => setOpen(false)}
            className={
              pathname === accountHref ? "nav-link active" : "nav-link"
            }
          >
            My Account
          </Link>
        </nav>
      </div>
    </header>
  );
}
