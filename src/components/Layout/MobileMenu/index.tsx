import { menuMessages } from '@app/components/Layout/NavLinks';
import { Permission, useUser } from '@app/hooks/useUser';
import {
  ArrowDownTrayIcon,
  ClockIcon,
  CogIcon,
  HomeIcon,
  UsersIcon,
} from '@heroicons/react/24/outline';
import {
  ArrowDownTrayIcon as FilledArrowDownTrayIcon,
  ClockIcon as FilledClockIcon,
  CogIcon as FilledCogIcon,
  HomeIcon as FilledHomeIcon,
  UsersIcon as FilledUsersIcon,
} from '@heroicons/react/24/solid';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { type JSX } from 'react';

interface MenuLink {
  href: string;
  svgIcon: JSX.Element;
  svgIconSelected: JSX.Element;
  content: React.ReactNode;
  activeRegExp: RegExp;
  requiredPermission?: Permission;
  dataTestId?: string;
}

const menuLinks: MenuLink[] = [
  {
    href: '/',
    content: menuMessages.dashboard,
    svgIcon: <HomeIcon className="h-6 w-6" />,
    svgIconSelected: <FilledHomeIcon className="h-6 w-6" />,
    activeRegExp: /^\/$/,
  },
  {
    href: '/requests',
    content: menuMessages.requests,
    svgIcon: <ClockIcon className="h-6 w-6" />,
    svgIconSelected: <FilledClockIcon className="h-6 w-6" />,
    activeRegExp: /^\/requests/,
  },
  {
    href: '/import',
    content: menuMessages.import,
    svgIcon: <ArrowDownTrayIcon className="h-6 w-6" />,
    svgIconSelected: <FilledArrowDownTrayIcon className="h-6 w-6" />,
    activeRegExp: /^\/import/,
    requiredPermission: Permission.REQUEST,
  },
  {
    href: '/users',
    content: menuMessages.users,
    svgIcon: <UsersIcon className="h-6 w-6" />,
    svgIconSelected: <FilledUsersIcon className="h-6 w-6" />,
    activeRegExp: /^\/users/,
    requiredPermission: Permission.MANAGE_USERS,
    dataTestId: 'sidebar-menu-users',
  },
  {
    href: '/settings',
    content: menuMessages.settings,
    svgIcon: <CogIcon className="h-6 w-6" />,
    svgIconSelected: <FilledCogIcon className="h-6 w-6" />,
    activeRegExp: /^\/settings/,
    requiredPermission: Permission.ADMIN,
    dataTestId: 'sidebar-menu-settings',
  },
];

// Bottom tab bar on phones: the same links as the header, with labels
const MobileMenu = () => {
  const { hasPermission } = useUser();
  const router = useRouter();

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50">
      <nav className="padding-bottom-safe border-t border-gray-600 bg-gray-800/90 backdrop-blur">
        <div className="flex h-full items-center justify-around px-6 py-2 text-gray-100">
          {menuLinks
            .filter(
              (link) =>
                !link.requiredPermission ||
                hasPermission(link.requiredPermission)
            )
            .map((link) => {
              const isActive = !!router.pathname.match(link.activeRegExp);
              return (
                <Link
                  key={`mobile-menu-link-${link.href}`}
                  href={link.href}
                  data-testid={link.dataTestId}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
                    isActive ? 'text-indigo-400' : 'text-gray-400'
                  }`}
                >
                  {isActive ? link.svgIconSelected : link.svgIcon}
                  <span>{link.content}</span>
                </Link>
              );
            })}
        </div>
      </nav>
    </div>
  );
};

export default MobileMenu;
