import defineMessages from '@app/utils/defineMessages';
import { MoonIcon, SunIcon } from '@heroicons/react/24/outline';
import { useEffect, useState } from 'react';
import { useIntl } from 'react-intl';

const messages = defineMessages('components.Layout.ThemeToggle', {
  toggle: 'Toggle dark / light mode',
});

export const THEME_STORAGE_KEY = 'theme';

const isDarkNow = () => {
  const forced = document.documentElement.dataset.theme;
  if (forced === 'dark' || forced === 'light') {
    return forced === 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

// Like the server starter: follows the system until clicked, then remembers
const ThemeToggle = () => {
  const intl = useIntl();
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    setDark(isDarkNow());

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setDark(isDarkNow());
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const toggle = () => {
    const next = isDarkNow() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Private mode: the choice just won't survive a reload
    }
    setDark(next === 'dark');
  };

  return (
    <button
      type="button"
      onClick={toggle}
      title={intl.formatMessage(messages.toggle)}
      aria-label={intl.formatMessage(messages.toggle)}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 transition duration-150 hover:bg-gray-800 hover:text-gray-100"
    >
      {dark ? (
        <SunIcon className="h-5 w-5" />
      ) : (
        <MoonIcon className="h-5 w-5" />
      )}
    </button>
  );
};

export default ThemeToggle;
