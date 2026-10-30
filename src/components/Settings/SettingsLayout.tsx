import PageTitle from '@app/components/Common/PageTitle';
import type { SettingsRoute } from '@app/components/Common/SettingsTabs';
import SettingsTabs from '@app/components/Common/SettingsTabs';
import globalMessages from '@app/i18n/globalMessages';

const messages = {
  menuGeneralSettings: 'General',
  menuUsers: 'Users',
  menuPlexSettings: 'Plex',
  menuServices: 'Services',
};

type SettingsLayoutProps = {
  children: React.ReactNode;
};

const SettingsLayout = ({ children }: SettingsLayoutProps) => {
  const settingsRoutes: SettingsRoute[] = [
    {
      text: messages.menuGeneralSettings,
      route: '/settings',
      regex: /^\/settings$/,
    },
    {
      text: messages.menuUsers,
      route: '/settings/users',
      regex: /^\/settings\/users/,
    },
    {
      text: messages.menuPlexSettings,
      route: '/settings/plex',
      regex: /^\/settings\/plex/,
    },
    {
      text: messages.menuServices,
      route: '/settings/services',
      regex: /^\/settings\/services/,
    },
  ];

  return (
    <>
      <PageTitle title={globalMessages.settings} />
      <div className="mt-6">
        <SettingsTabs settingsRoutes={settingsRoutes} />
      </div>
      <div className="mt-10 text-white">{children}</div>
    </>
  );
};

export default SettingsLayout;
