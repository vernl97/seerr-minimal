import MobileMenu from '@app/components/Layout/MobileMenu';
import NavLinks from '@app/components/Layout/NavLinks';
import PullToRefresh from '@app/components/Layout/PullToRefresh';
import SearchInput from '@app/components/Layout/SearchInput';
import ThemeToggle from '@app/components/Layout/ThemeToggle';
import UserDropdown from '@app/components/Layout/UserDropdown';
import UserWarnings from '@app/components/Layout/UserWarnings';
import useLocale from '@app/hooks/useLocale';
import useSettings from '@app/hooks/useSettings';
import { useUser } from '@app/hooks/useUser';
import { ArrowLeftIcon } from '@heroicons/react/24/solid';
import type { AvailableLocale } from '@server/types/languages';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import useSWR from 'swr';

type LayoutProps = {
  children: React.ReactNode;
};

const Layout = ({ children }: LayoutProps) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const { user } = useUser();
  const router = useRouter();
  const { currentSettings } = useSettings();
  const { setLocale } = useLocale();
  const { data: requestResponse, mutate: revalidateRequestsCount } = useSWR(
    '/api/v1/request/count',
    {
      revalidateOnMount: true,
    }
  );

  useEffect(() => {
    if (setLocale && user) {
      setLocale(
        (user?.settings?.locale
          ? user.settings.locale
          : currentSettings.locale) as AvailableLocale
      );
    }
  }, [setLocale, currentSettings.locale, user]);

  useEffect(() => {
    const updateScrolled = () => {
      if (window.pageYOffset > 20) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }
    };

    window.addEventListener('scroll', updateScrolled, { passive: true });

    return () => {
      window.removeEventListener('scroll', updateScrolled);
    };
  }, []);

  return (
    <div className="flex min-h-full min-w-0 flex-col bg-gray-900">
      <div className="pwa-only fixed inset-0 z-20 h-1 w-full border-gray-700 md:border-t" />
      <div className="sm:hidden">
        <MobileMenu
          pendingRequestsCount={requestResponse?.pending ?? 0}
          revalidateRequestsCount={() => revalidateRequestsCount()}
        />
      </div>

      <PullToRefresh />
      <header
        className={`searchbar sticky top-0 z-30 flex flex-shrink-0 border-b transition duration-300 ${
          isScrolled
            ? 'border-gray-800 bg-gray-900/90'
            : 'border-transparent bg-gray-900'
        }`}
        style={{
          backdropFilter: isScrolled ? 'blur(8px)' : undefined,
          WebkitBackdropFilter: isScrolled ? 'blur(8px)' : undefined,
        }}
      >
        <div className="mx-auto flex w-full max-w-screen-2xl items-center gap-4 px-4 sm:px-8">
          <button
            className="pwa-only text-gray-400 transition duration-300 hover:text-gray-100 focus:outline-none"
            onClick={() => router.back()}
          >
            <ArrowLeftIcon className="w-6" />
          </button>
          <Link
            href="/"
            className={`${
              router.pathname === '/' ? 'block' : 'hidden sm:block'
            } shrink-0 font-serif text-2xl font-medium text-gray-200`}
            style={{ fontVariationSettings: "'SOFT' 50" }}
          >
            {currentSettings.applicationTitle}
          </Link>
          <div className="hidden lg:block">
            <NavLinks pendingRequestsCount={requestResponse?.pending ?? 0} />
          </div>
          {/* Home has its own big search box */}
          <div
            className={`mx-auto w-full max-w-xl ${
              router.pathname === '/' ? 'invisible' : ''
            }`}
          >
            <SearchInput />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <UserDropdown />
          </div>
        </div>
      </header>
      <div className="mx-auto hidden w-full max-w-screen-2xl px-4 sm:block sm:px-8 lg:hidden">
        <NavLinks pendingRequestsCount={requestResponse?.pending ?? 0} />
      </div>

      <main
        className="relative z-0 mb-24 flex-1 focus:outline-none sm:mb-12"
        tabIndex={0}
      >
        <div className="mx-auto w-full max-w-screen-2xl px-4 sm:px-8">
          <UserWarnings />
          {children}
        </div>
      </main>
    </div>
  );
};

export default Layout;
