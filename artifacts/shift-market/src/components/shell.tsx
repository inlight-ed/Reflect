import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, BellDot, ClipboardList, Database, Eye, FileBarChart, FileText, LayoutDashboard, LogOut, Megaphone, Menu, MessageSquareText, Package, Radio, RefreshCw, Settings2, Users, X, type LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { getGetBrandSignalsQueryKey, useGetAttention, useGetBrandSignals, useHealthCheck } from '@workspace/api-client-react';
import { fill, localeOptions, useI18n, type Locale } from '@/lib/i18n';
import { useIsBrand, useSession } from '@/lib/session';
import { Button, IconButton, Select, useFocusTrap } from '@/components/ui';
import { WorkspaceSwitcher } from '@/components/workspace';

type NavItem = { href: string; label: string; icon: LucideIcon };

/** Work sections, in the order they have always had. */
export const nav: NavItem[] = [
  { href: '/overview', label: 'Обзор', icon: LayoutDashboard },
  { href: '/attention', label: 'nav.attention', icon: BellDot },
  { href: '/advertising', label: 'Реклама', icon: Megaphone },
  { href: '/products', label: 'Товары', icon: Package },
  { href: '/media-plans', label: 'nav.media', icon: ClipboardList },
  { href: '/external-media', label: 'Внешние медиа', icon: Radio },
  { href: '/competitors', label: 'Конкуренты', icon: Users },
  { href: '/content', label: 'Контент', icon: FileText },
  { href: '/assistant', label: 'Спросить Reflect', icon: MessageSquareText },
];

const settingsItem: NavItem = { href: '/settings', label: 'Настройки', icon: Settings2 };
const dataItem: NavItem = { href: '/data', label: 'nav.data', icon: Database };
const reportItem: NavItem = { href: '/report', label: 'nav.report', icon: FileBarChart };
/** The first four sections sit in the phone's bottom bar; everything is in the menu. */

const pageNames: Record<string, string> = Object.fromEntries([...nav, settingsItem, dataItem, reportItem].map((item) => [item.href, item.label]));

// Test ids are derived from the Russian label, as before (link-nav-обзор, mobile-nav-реклама…).
const testId = (label: string) => label.toLowerCase().replace(/\s/g, '-');
const systemTestId = (href: string) => (href === '/settings' ? 'link-nav-settings' : href === '/report' ? 'link-nav-report' : 'link-nav-data');

/** Both language pickers keep their names for screen readers; one shows from tablet up, the other on a phone. */
function LanguageSelect({ id, className, label, hideLabel, testIdValue }: { id?: string; className?: string; label: string; hideLabel?: boolean; testIdValue: string }) {
  const { locale, setLocale } = useI18n();
  return <Select id={id} className={className} label={label} hideLabel={hideLabel} size="sm" options={localeOptions} value={locale} onChange={(event) => setLocale(event.target.value as Locale)} data-testid={testIdValue} />;
}

/** Count of serious items on "Needs attention", with a spoken name ("6 urgent"), not just a number. */
function UrgentBadge({ count, testIdValue }: { count: number; testIdValue?: string }) {
  const { t } = useI18n();
  if (count <= 0) return null;
  const label = fill(t('nav.urgent'), { count });
  return <span className="rf-nav-badge" data-testid={testIdValue} aria-label={label} title={label}>{count}</span>;
}

type NavListProps = { items: NavItem[]; isActive: (href: string) => boolean; urgent: number; variant: 'sidebar' | 'drawer'; testIdFor: (item: NavItem) => string };

/** In a brand, the sellers of its cards are its sales network, not competitors. Test ids keep the original label. */
const labelFor = (href: string, label: string, brand: boolean) => (brand && href === '/competitors' ? 'nav.sellersKaspi' : label);

function NavList({ items, isActive, urgent, variant, testIdFor }: NavListProps) {
  const { t } = useI18n();
  const brand = useIsBrand();
  return (
    <ul className="rf-nav-list">
      {items.map((item) => {
        const { href, label, icon: Icon } = item;
        const active = isActive(href);
        const name = t(labelFor(href, label, brand));
        return (
          <li key={href}>
            <Link href={href} className={`rf-nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} title={variant === 'sidebar' ? name : undefined} data-testid={testIdFor(item)}>
              <Icon aria-hidden />
              <span className="rf-nav-label">{name}</span>
              {href === '/attention' && <UrgentBadge count={urgent} testIdValue={variant === 'sidebar' ? 'attention-badge' : undefined} />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [location, navigate] = useLocation();
  const health = useHealthCheck();
  const queryClient = useQueryClient();
  const fetching = useIsFetching() > 0;
  const [menuOpen, setMenuOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const { t } = useI18n();
  const { signedIn, demo, demoKind, session, signOut, leaveDemo, workspace, reportOnly } = useSession();
  // Someone limited to some clients of an agency works in media plans only; the rest is workspace-wide data.
  const limited = Boolean(workspace?.restricted);
  // The agency's client (a viewer) sees the report and nothing else; the API closes the rest too.
  const navItems = reportOnly ? [reportItem] : limited ? nav.filter((item) => item.href === '/media-plans') : nav;
  const bottomItems = navItems.slice(0, 4);
  const systemItems = reportOnly ? [] : signedIn && !limited ? [reportItem, dataItem, settingsItem] : [reportItem, settingsItem];
  // Serious items for the badge on "Needs attention"; refreshed with the rest of the app.
  const brand = useIsBrand();
  const attention = useGetAttention(undefined, { query: { staleTime: 60_000, enabled: !limited && !brand && !reportOnly } as never });
  // A brand's serious items are its cards where a seller undercuts or nobody sells.
  const brandSignals = useGetBrandSignals({ query: { queryKey: getGetBrandSignalsQueryKey(), staleTime: 60_000, enabled: brand && !reportOnly } });
  const urgent = brand
    ? (brandSignals.data?.cards ?? []).filter((card) => card.status === 'UNDERCUT' || card.status === 'NO_SELLERS').length
    : attention.data?.high ?? 0;
  const currentName = t(labelFor(location, pageNames[location] || (location.startsWith('/media-plans/') ? 'nav.media' : 'Страница не найдена'), brand));
  const workspaceName = workspace?.name ?? (demo ? t(demoKind === 'brand' ? 'nav.demoBrand' : 'nav.demoWorkspace') : t('Workspace'));
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => { document.title = `${currentName} · Reflect`; }, [currentName]);
  // Any other address (an old bookmark, the post-invite landing) opens the report for a viewer.
  useEffect(() => { if (reportOnly && location !== '/report') navigate('/report', { replace: true }); }, [reportOnly, location, navigate]);
  // Going to another page closes the menu.
  const [menuLocation, setMenuLocation] = useState(location);
  if (menuLocation !== location) { setMenuLocation(location); setMenuOpen(false); }
  // Shared with Dialog: focus moves in, Tab wraps, Escape closes, focus returns to the menu button, page scroll is locked.
  const onDrawerKeyDown = useFocusTrap({ open: menuOpen, container: drawer, onEscape: closeMenu });

  const isActive = (href: string) => location === href || (href === '/media-plans' && location.startsWith('/media-plans/'));
  const moreActive = menuOpen || !bottomItems.some((item) => isActive(item.href));

  const account = signedIn ? (
    <div className="rf-account" data-testid="account-mini">
      <span className="rf-account-name" title={session?.user?.email}>{session?.user?.name || session?.user?.email}</span>
      <IconButton label={t('auth.logout')} icon={<LogOut />} size="sm" onClick={() => { void signOut().then(() => navigate('/')); }} data-testid="button-sidebar-logout" />
    </div>
  ) : null;
  const sourceMini = <div className={`rf-source-mini${health.isError ? ' rf-source-mini--offline' : ''}`}><span className="rf-source-dot" aria-hidden /><span>{t('Source mode')}</span><strong>{health.isError ? t('OFFLINE') : t('DEMO DATA')}</strong></div>;

  return <div className="rf-shell">
    <a className="rf-skip-link" href="#main-content">{t('nav.skip')}</a>

    {/* One header for every width (DESIGN.md, Layout): brand and controls on top, sections below. Under 1051px the sections
        move to the menu and the phone keeps its bottom bar. */}
    <header className="rf-appbar">
      <div className="rf-appbar-row">
        <IconButton className="rf-menu-toggle" label={t('Открыть навигацию')} icon={<Menu />} onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-controls="mobile-menu" data-testid="button-open-navigation" />
        <Link href="/overview" className="rf-brand" data-testid="link-brand" aria-label="Reflect">
          <span className="rf-brand-mark" aria-hidden><ArrowUpRight size={15} /></span><span className="rf-brand-name">Reflect</span>
        </Link>
        <div className="rf-crumb">
          <span className="rf-crumb-workspace" title={workspaceName}>{workspaceName}</span>
          <span className="rf-crumb-sep" aria-hidden>/</span>
          <span className="rf-crumb-page" aria-current="page">{currentName}</span>
        </div>
        <div className="rf-appbar-actions">
          {signedIn ? <div className="rf-appbar-workspace"><WorkspaceSwitcher /></div> : sourceMini}
          <LanguageSelect id="sidebar-language" className="rf-language" label={t('Язык')} hideLabel testIdValue="select-language" />
          <LanguageSelect className="rf-topbar-language" label={t('Язык интерфейса')} hideLabel testIdValue="select-language-mobile" />
          {/* While anything is loading, a second press would only queue the same requests again. */}
          <IconButton label={t('Обновить данные')} icon={<RefreshCw className={fetching ? 'rf-refreshing-icon' : undefined} />} pending={false} aria-busy={fetching || undefined} aria-disabled={fetching || undefined} onClick={() => { if (!fetching) void queryClient.invalidateQueries(); }} data-testid="button-refresh-workspace" />
          {signedIn && <div className="rf-appbar-account">{account}</div>}
        </div>
      </div>
      <div className="rf-appnav">
        <nav className="rf-nav-group" aria-labelledby="nav-group-work">
          <span className="rf-nav-heading" id="nav-group-work">{t('nav.group.work')}</span>
          <NavList items={navItems} isActive={isActive} urgent={urgent} variant="sidebar" testIdFor={(item) => `link-nav-${testId(item.label)}`} />
        </nav>
        {systemItems.length > 0 && <nav className="rf-nav-group" aria-labelledby="nav-group-manage">
          <span className="rf-nav-heading" id="nav-group-manage">{t('nav.group.manage')}</span>
          <NavList items={systemItems} isActive={isActive} urgent={0} variant="sidebar" testIdFor={(item) => systemTestId(item.href)} />
        </nav>}
      </div>
    </header>

    {workspace?.role === 'VIEWER' && (
      <div className="rf-banner rf-banner--viewer" role="note" data-testid="viewer-banner">
        <Eye className="rf-banner-icon" aria-hidden /><span>{t('workspace.viewer.banner')}</span>
      </div>
    )}
    {demo && (
      <div className="rf-banner rf-banner--demo" role="note" data-testid="demo-banner">
        <span className="rf-banner-text">{t(demoKind === 'brand' ? 'demo.banner.brand' : 'demo.banner')}</span>
        <div className="rf-banner-actions">
          <Link href="/register" className="rf-button rf-button--primary rf-button--sm">{t('demo.banner.cta')}</Link>
          <Button variant="secondary" size="sm" onClick={() => { leaveDemo(); navigate('/'); }}>{t('demo.exit')}</Button>
        </div>
      </div>
    )}
    <div className="rf-workspace" id="main-content" tabIndex={-1}>{children}</div>

    {menuOpen && <div className="rf-drawer-backdrop" onClick={closeMenu} data-testid="menu-backdrop" />}
    {menuOpen && (
      <div className="rf-drawer" id="mobile-menu" ref={drawer} role="dialog" aria-modal="true" aria-label={t('nav.main')} onKeyDown={onDrawerKeyDown}>
        <div className="rf-drawer-head">
          <span className="rf-brand-name">Reflect</span>
          <IconButton label={t('Закрыть меню')} icon={<X />} onClick={closeMenu} className="rf-drawer-close" />
        </div>
        {signedIn && <WorkspaceSwitcher />}
        <nav className="rf-nav-group" aria-labelledby="drawer-group-work">
          <span className="rf-nav-heading" id="drawer-group-work">{t('nav.group.work')}</span>
          <NavList items={navItems} isActive={isActive} urgent={urgent} variant="drawer" testIdFor={(item) => `mobile-link-${testId(item.label)}`} />
        </nav>
        {systemItems.length > 0 && <nav className="rf-nav-group" aria-labelledby="drawer-group-manage">
          <span className="rf-nav-heading" id="drawer-group-manage">{t('nav.group.manage')}</span>
          <NavList items={systemItems} isActive={isActive} urgent={0} variant="drawer" testIdFor={(item) => `mobile-link-${testId(item.label)}`} />
        </nav>}
        <div className="rf-drawer-foot">{account ?? sourceMini}<div className="rf-version">Reflect v0.14.0</div></div>
      </div>
    )}

    <nav className="rf-bottom-nav" aria-label={t('nav.bottom')}>
      {bottomItems.map(({ href, label, icon: Icon }) => (
        <Link href={href} className={`rf-bottom-item ${isActive(href) ? 'active' : ''}`} aria-current={isActive(href) ? 'page' : undefined} key={href} data-testid={`mobile-nav-${testId(label)}`}>
          <span className="rf-bottom-icon"><Icon aria-hidden />{href === '/attention' && <UrgentBadge count={urgent} />}</span>
          <span className="rf-bottom-label">{t(label)}</span>
        </Link>
      ))}
      <button type="button" className={`rf-bottom-item ${moreActive ? 'active' : ''}`} onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-controls="mobile-menu" data-testid="mobile-nav-more">
        <span className="rf-bottom-icon"><Menu aria-hidden /></span><span className="rf-bottom-label">{t('Ещё')}</span>
      </button>
    </nav>
  </div>;
}
