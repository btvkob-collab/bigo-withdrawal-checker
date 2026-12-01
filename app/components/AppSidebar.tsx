'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Upload,
  ArrowLeftRight,
  Wallet,
  Landmark,
  FileText,
  Menu,
  X,
  ChevronRight,
} from 'lucide-react';

const menuItems = [
  {
    label: 'Dashboard',
    href: '/',
    icon: LayoutDashboard,
  },
  {
    label: 'อัปโหลด / ตรวจสลิป',
    href: '/upload',
    icon: Upload,
  },
  {
    label: 'อัตราแลกเปลี่ยน',
    href: '/rates',
    icon: ArrowLeftRight,
  },
  {
    label: 'รายการจ่ายเงิน',
    href: '/payouts',
    icon: Wallet,
  },
  {
    label: 'บัญชีธนาคาร',
    href: '/payout-accounts',
    icon: Landmark,
  },
  {
    label: 'Reports / รายงาน',
    href: '/reports',
    icon: FileText,
  },
];

export default function AppSidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      <header className="mobile-menu-bar">
        <button
          type="button"
          className="mobile-menu-toggle"
          onClick={() => setMobileOpen(true)}
          aria-label="เปิดเมนู"
          aria-expanded={mobileOpen}
        >
          <Menu size={23} />
        </button>

        <div className="mobile-brand">
          <span className="sidebar-brand-icon">B</span>
          <span>BIGO Withdrawal Checker</span>
        </div>
      </header>

      {mobileOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          onClick={() => setMobileOpen(false)}
          aria-label="ปิดเมนู"
        />
      )}

      <aside className={`app-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="sidebar-brand-icon">B</span>

            <div>
              <strong>BIGO CHECKER</strong>
              <span>Withdrawal Management</span>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-close-button"
            onClick={() => setMobileOpen(false)}
            aria-label="ปิดเมนู"
          >
            <X size={21} />
          </button>
        </div>

        <div className="sidebar-section-label">MAIN MENU</div>

        <nav className="sidebar-navigation" aria-label="เมนูหลัก">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebar-link ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setMobileOpen(false)}
              >
                <Icon size={19} />
                <span>{item.label}</span>
                {active && <ChevronRight size={16} className="active-arrow" />}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-footer-line" />
          <strong>BIGO Withdrawal Checker</strong>
          <span>Admin Management System</span>
        </div>
      </aside>
    </>
  );
}
