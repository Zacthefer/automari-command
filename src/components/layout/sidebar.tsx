"use client";

import { useRef, useState, type ComponentType, type SVGProps } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Receipt,
  ShieldCheck,
  Building2,
  LogOut,
  TrendingUp,
  UserPlus,
  FlaskConical,
  Wallet,
  CreditCard,
  Cable,
  MapPin,
  CalendarRange,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { openCarrierBillingPortal } from "@/lib/billing";
import { warmPage } from "@/lib/page-data";
import { isTestSectionEnabled } from "@/lib/test-section";
import { canSeeIntegrations } from "@/lib/integrations-access";
import { BrandMark } from "@/components/layout/brand-mark";
import { TruckMark } from "@/components/icons/brand-marks";
import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

type NavItem = { label: string; href: string; icon: LucideIcon | ComponentType<SVGProps<SVGSVGElement>> };
type NavGroup = { label: string; items: NavItem[] };

// Long enough to skip links the mouse only passes over
const HOVER_MS = 80;

// Decorative in the nav: the link text already says "Loads"
function LoadsIcon(props: SVGProps<SVGSVGElement>) {
  return <TruckMark title="" {...props} />;
}

const operations: NavGroup = {
  label: "Operations",
  items: [
    { label: "Dispatch", href: "/dispatch", icon: CalendarRange },
    { label: "Loads", href: "/loads", icon: LoadsIcon },
    { label: "BOLs", href: "/bols", icon: FileText },
    { label: "Compliance", href: "/compliance", icon: ShieldCheck },
    { label: "Recruiting", href: "/recruiting", icon: UserPlus },
  ],
};

const finance: NavGroup = {
  label: "Finance",
  items: [
    { label: "Invoices", href: "/invoices", icon: Receipt },
    { label: "Money", href: "/payments", icon: Wallet },
    { label: "Cost Per Mile", href: "/cost-per-mile", icon: TrendingUp },
  ],
};

const testItems: NavItem[] = isTestSectionEnabled()
  ? [{ label: "Test Section", href: "/admin/test", icon: FlaskConical }]
  : [];

const integrations: NavItem = { label: "Integrations", href: "/integrations", icon: Cable };
// Fed by the ELD integrations, so it opens to the same people
const trucksLive: NavItem = { label: "Trucks Live", href: "/trucks-live", icon: MapPin };

function carrierNav(showIntegrations: boolean): NavGroup[] {
  return [
    { label: "Overview", items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }] },
    showIntegrations ? { ...operations, items: [trucksLive, ...operations.items] } : operations,
    finance,
    ...(showIntegrations ? [{ label: "Setup", items: [integrations] }] : []),
    ...(testItems.length ? [{ label: "Dev", items: testItems }] : []),
  ];
}

function adminNav(showIntegrations: boolean): NavGroup[] {
  return [
    {
      label: "Admin",
      items: [
        { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
        { label: "Clients", href: "/admin/clients", icon: Building2 },
        ...(showIntegrations ? [integrations] : []),
        ...testItems,
      ],
    },
    operations,
    finance,
  ];
}

export function Sidebar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { isMobile, setOpenMobile } = useSidebar();
  const [billingError, setBillingError] = useState<string | null>(null);
  const [billingLoading, setBillingLoading] = useState(false);

  const isAdmin = user?.role === "admin";
  const showIntegrations = canSeeIntegrations(user);
  const groups = isAdmin ? adminNav(showIntegrations) : carrierNav(showIntegrations);

  // Start a page's data early: after a short hover, or as soon as a finger touches the link
  const hoverTimer = useRef<number | undefined>(undefined);
  const stopHover = () => window.clearTimeout(hoverTimer.current);
  const startHover = (href: string) => {
    stopHover();
    if (href !== pathname) hoverTimer.current = window.setTimeout(() => warmPage(href, isAdmin), HOVER_MS);
  };
  const startTouch = (href: string) => {
    stopHover();
    if (href !== pathname) warmPage(href, isAdmin);
  };

  async function handleBilling() {
    setBillingError(null);
    setBillingLoading(true);
    setBillingError(await openCarrierBillingPortal());
    setBillingLoading(false);
  }

  // The mobile drawer stays open after a link is tapped unless we close it
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <SidebarRoot collapsible="icon">
      <SidebarHeader className="h-[4.25rem] justify-center border-b border-sidebar-border px-3 group-data-[collapsible=icon]:px-2">
        <Link href="/dashboard" onClick={closeMobile} className="flex items-center">
          <BrandMark size="sm" textClassName="text-white group-data-[collapsible=icon]:hidden" />
        </Link>
      </SidebarHeader>

      <SidebarContent className="py-2">
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel className="uppercase tracking-[0.12em] text-[var(--sidebar-muted)]">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    (item.href !== "/dashboard" && pathname.startsWith(item.href));
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={isActive}
                        tooltip={item.label}
                        render={
                          <Link
                            href={item.href}
                            onClick={closeMobile}
                            onPointerEnter={() => startHover(item.href)}
                            onPointerLeave={stopHover}
                            onPointerDown={() => startTouch(item.href)}
                          />
                        }
                        className="h-9 text-[var(--sidebar-subtle)] hover:text-white data-active:sidebar-item-active data-active:bg-transparent data-active:text-white [&[data-active]>svg]:text-[var(--brand-cyan)]"
                      >
                        <item.icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <div className="min-w-0 px-2 pt-1 group-data-[collapsible=icon]:hidden">
          <p className="truncate text-sm font-medium text-white">{user?.name}</p>
          <p className="truncate text-xs text-[var(--sidebar-muted)]">{user?.email}</p>
        </div>
        {billingError ? (
          <p role="alert" className="px-2 text-xs text-amber-300 group-data-[collapsible=icon]:hidden">
            {billingError}
          </p>
        ) : null}
        <SidebarMenu>
          {!isAdmin ? (
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Billing"
                onClick={handleBilling}
                disabled={billingLoading}
                className="text-[var(--sidebar-subtle)] hover:text-[var(--brand-cyan)]"
              >
                <CreditCard />
                <span>{billingLoading ? "Opening…" : "Billing"}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Sign out"
              onClick={logout}
              className="text-[var(--sidebar-subtle)] hover:text-[var(--brand-cyan)]"
            >
              <LogOut />
              <span>Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </SidebarRoot>
  );
}
