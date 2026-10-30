import Alert from '@app/components/Common/Alert';
import LoadingSpinner from '@app/components/Common/LoadingSpinner';
import PageTitle from '@app/components/Common/PageTitle';
import type { SettingsRoute } from '@app/components/Common/SettingsTabs';
import SettingsTabs from '@app/components/Common/SettingsTabs';
import ProfileHeader from '@app/components/UserProfile/ProfileHeader';
import { useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import ErrorPage from '@app/pages/_error';
import { useRouter } from 'next/router';

const messages = {
  menuChangePass: 'Password',
  menuPermissions: 'Permissions',
  unauthorizedDescription:
    "You do not have permission to modify this user's settings.",
};

type UserSettingsProps = {
  children: React.ReactNode;
};

const UserSettings = ({ children }: UserSettingsProps) => {
  const router = useRouter();
  const { user: currentUser } = useUser();
  const { user, error } = useUser({ id: Number(router.query.userId) });

  if (!user && !error) {
    return <LoadingSpinner />;
  }

  if (!user) {
    return <ErrorPage statusCode={500} />;
  }

  const settingsRoutes: SettingsRoute[] = [
    {
      text: messages.menuChangePass,
      route: `/users/${user.id}/settings`,
      regex: /\/settings$/,
    },
    {
      text: messages.menuPermissions,
      route: `/users/${user.id}/settings/permissions`,
      regex: /\/settings\/permissions/,
      hidden: currentUser?.id !== 1 || user.id === 1,
    },
  ];

  if (currentUser?.id !== 1 && user.id === 1) {
    return (
      <>
        <PageTitle title={[globalMessages.usersettings, user.displayName]} />
        <ProfileHeader user={user} isSettingsPage />
        <div className="mt-6">
          <Alert title={messages.unauthorizedDescription} type="error" />
        </div>
      </>
    );
  }

  return (
    <>
      <PageTitle title={[globalMessages.usersettings, user.displayName]} />
      <ProfileHeader user={user} isSettingsPage />
      <div className="mt-6">
        <SettingsTabs settingsRoutes={settingsRoutes} />
      </div>
      <div className="mt-10 text-white">{children}</div>
    </>
  );
};

export default UserSettings;
