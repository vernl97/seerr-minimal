import { Permission, useUser } from '@app/hooks/useUser';
import defineMessages from '@app/utils/defineMessages';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useIntl } from 'react-intl';

export const menuMessages = defineMessages('components.Layout.NavLinks', {
  dashboard: 'Home',
  requests: 'Requests',
  users: 'Users',
  settings: 'Settings',
});

interface NavLink {
  href: string;
  messagesKey: keyof typeof menuMessages;
  activeRegExp: RegExp;
  requiredPermission?: Permission;
  dataTestId?: string;
}

const navLinks: NavLink[] = [
  { href: '/', messagesKey: 'dashboard', activeRegExp: /^\/$/ },
  { href: '/requests', messagesKey: 'requests', activeRegExp: /^\/requests/ },
  {
    href: '/users',
    messagesKey: 'users',
    activeRegExp: /^\/users/,
    requiredPermission: Permission.MANAGE_USERS,
    dataTestId: 'sidebar-menu-users',
  },
  {
    href: '/settings',
    messagesKey: 'settings',
    activeRegExp: /^\/settings/,
    requiredPermission: Permission.ADMIN,
    dataTestId: 'sidebar-menu-settings',
  },
];

const NavLinks = () => {
  const intl = useIntl();
  const router = useRouter();
  const { hasPermission } = useUser();

  return (
    <nav className="flex items-center gap-1">
      {navLinks
        .filter(
          (link) =>
            !link.requiredPermission || hasPermission(link.requiredPermission)
        )
        .map((link) => {
          const isActive = !!router.pathname.match(link.activeRegExp);

          return (
            <Link
              key={link.href}
              href={link.href}
              data-testid={link.dataTestId}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition duration-150 ${
                isActive
                  ? 'bg-gray-800 text-gray-100'
                  : 'text-gray-400 hover:bg-gray-800 hover:text-gray-100'
              }`}
            >
              {intl.formatMessage(menuMessages[link.messagesKey])}
            </Link>
          );
        })}
    </nav>
  );
};

export default NavLinks;
