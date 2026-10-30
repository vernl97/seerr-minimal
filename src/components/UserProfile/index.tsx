import LoadingSpinner from '@app/components/Common/LoadingSpinner';
import PageTitle from '@app/components/Common/PageTitle';
import ProfileHeader from '@app/components/UserProfile/ProfileHeader';
import { Permission, useUser } from '@app/hooks/useUser';
import ErrorPage from '@app/pages/_error';
import { formatNumber } from '@app/utils/formatMessage';
import Link from 'next/link';
import { useRouter } from 'next/router';

const messages = {
  totalrequests: 'Requests',
};

// Another user's profile, for admins. Your own profile is /profile/settings.
const UserProfile = () => {
  const router = useRouter();
  const { user, error } = useUser({
    id: Number(router.query.userId),
  });
  const { hasPermission } = useUser();

  if (!user && !error) {
    return <LoadingSpinner />;
  }

  if (!user) {
    return <ErrorPage statusCode={404} />;
  }

  const canViewRequests = hasPermission(
    [Permission.MANAGE_REQUESTS, Permission.REQUEST_VIEW],
    { type: 'or' }
  );

  return (
    <>
      <PageTitle title={user.displayName} />
      <ProfileHeader user={user} />
      {canViewRequests && (
        <dl className="mt-5">
          <Link
            href={`/users/${user.id}/requests`}
            className="block overflow-hidden rounded-xl bg-gray-800/50 px-4 py-5 ring-1 ring-gray-700 transition duration-150 hover:ring-gray-500 sm:p-6"
          >
            <dt className="truncate text-sm font-bold text-gray-300">
              {messages.totalrequests}
            </dt>
            <dd className="mt-1 font-serif text-3xl font-medium text-gray-200">
              {formatNumber(user.requestCount)}
            </dd>
          </Link>
        </dl>
      )}
    </>
  );
};

export default UserProfile;
