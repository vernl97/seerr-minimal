import PlexLoginButton from '@app/components/Login/PlexLoginButton';
import { useUser } from '@app/hooks/useUser';
import defineMessages from '@app/utils/defineMessages';
import axios from 'axios';
import { useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';

const messages = defineMessages('components.Setup', {
  signin: 'Sign in to your account',
  signinWithPlex: 'Sign in with the Plex account that owns your server',
});

interface SetupLoginProps {
  onComplete: () => void;
}

const SetupLogin = ({ onComplete }: SetupLoginProps) => {
  const [authToken, setAuthToken] = useState<string | undefined>(undefined);
  const { user, revalidate } = useUser();

  // Effect that is triggered when the `authToken` comes back from the Plex OAuth
  // We take the token and attempt to login. If we get a success message, we will
  // ask swr to revalidate the user which _should_ come back with a valid user.
  useEffect(() => {
    const login = async () => {
      try {
        const response = await axios.post('/api/v1/auth/plex', {
          authToken: authToken,
        });

        if (response.data?.id) {
          const { data: user } = await axios.get('/api/v1/auth/me');
          revalidate(user, false);
        }
      } catch {
        // auth failed silently and user can attempt again
      }
    };
    if (authToken) {
      login();
    }
  }, [authToken, revalidate]);

  useEffect(() => {
    if (user) {
      onComplete();
    }
  }, [user, onComplete]);

  return (
    <div className="p-4">
      <div className="mb-2 flex justify-center text-xl font-bold">
        <FormattedMessage {...messages.signin} />
      </div>
      <div className="mb-2 flex justify-center pb-6 text-sm">
        <FormattedMessage {...messages.signinWithPlex} />
      </div>
      <div className="flex justify-center bg-black/30 px-10 py-8">
        <PlexLoginButton large onAuthToken={setAuthToken} />
      </div>
    </div>
  );
};

export default SetupLogin;
