import Alert from '@app/components/Common/Alert';
import Button from '@app/components/Common/Button';
import LoadingSpinner from '@app/components/Common/LoadingSpinner';
import PageTitle from '@app/components/Common/PageTitle';
import useToasts from '@app/hooks/useToasts';
import globalMessages from '@app/i18n/globalMessages';
import { ArrowDownOnSquareIcon } from '@heroicons/react/24/outline';
import { ArrowPathIcon } from '@heroicons/react/24/solid';
import type { PlexServer } from '@server/interfaces/api/plexInterfaces';
import type { PlexSettings } from '@server/lib/settings';
import axios from 'axios';
import { Field, Formik } from 'formik';
import useSWR from 'swr';

const messages = {
  plex: 'Plex',
  plexsettings: 'Plex Settings',
  plexsettingsDescription:
    'Choose your Plex server. Only Plex users who have access to it can sign in.',
  server: 'Server',
  serversLoading: 'Retrieving servers…',
  serverSelect: 'Select a server',
  noServers: 'No Plex servers owned by your Plex account were found.',
  serversFailed: 'Failed to retrieve the server list from plex.tv.',
  toastPlexSaved: 'Plex server saved!',
  toastPlexSaveFailure: 'Failed to save the Plex server.',
};

const SettingsPlex = () => {
  const {
    data,
    error,
    mutate: revalidate,
  } = useSWR<PlexSettings>('/api/v1/settings/plex');
  const {
    data: servers,
    error: serversError,
    isValidating: serversLoading,
    mutate: refreshServers,
  } = useSWR<PlexServer[]>('/api/v1/settings/plex/servers', {
    revalidateOnFocus: false,
  });
  const { addToast } = useToasts();

  if (!data && !error) {
    return <LoadingSpinner />;
  }
  return (
    <>
      <PageTitle title={[messages.plex, globalMessages.settings]} />
      <div className="mb-6">
        <h3 className="heading">{messages.plexsettings}</h3>
        <p className="description">{messages.plexsettingsDescription}</p>
      </div>
      {serversError && <Alert title={messages.serversFailed} type="error" />}
      {servers && !servers.length && (
        <Alert title={messages.noServers} type="warning" />
      )}
      <Formik
        initialValues={{ machineId: data?.machineId ?? '' }}
        enableReinitialize
        onSubmit={async (values) => {
          try {
            await axios.post('/api/v1/settings/plex', values);
            revalidate();
            addToast(messages.toastPlexSaved, {
              autoDismiss: true,
              appearance: 'success',
            });
          } catch {
            addToast(messages.toastPlexSaveFailure, {
              autoDismiss: true,
              appearance: 'error',
            });
          }
        }}
      >
        {({ values, handleSubmit, isSubmitting }) => (
          <form className="section" onSubmit={handleSubmit}>
            <div className="form-row">
              <label htmlFor="machineId" className="text-label">
                {messages.server}
              </label>
              <div className="form-input-area">
                <div className="form-input-field">
                  <Field
                    as="select"
                    id="machineId"
                    name="machineId"
                    disabled={!servers || serversLoading}
                    className="rounded-l-only"
                  >
                    <option value="">
                      {serversLoading
                        ? messages.serversLoading
                        : messages.serverSelect}
                    </option>
                    {servers?.map((server) => (
                      <option key={server.machineId} value={server.machineId}>
                        {server.name}
                      </option>
                    ))}
                  </Field>
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      refreshServers();
                    }}
                    className="input-action"
                  >
                    <ArrowPathIcon
                      className={serversLoading ? 'animate-spin' : ''}
                      style={{ animationDirection: 'reverse' }}
                    />
                  </button>
                </div>
              </div>
            </div>
            <div className="actions">
              <div className="flex justify-end">
                <span className="ml-3 inline-flex rounded-md shadow-sm">
                  <Button
                    buttonType="primary"
                    type="submit"
                    disabled={isSubmitting || !values.machineId}
                  >
                    <ArrowDownOnSquareIcon />
                    <span>
                      {isSubmitting
                        ? globalMessages.saving
                        : globalMessages.save}
                    </span>
                  </Button>
                </span>
              </div>
            </div>
          </form>
        )}
      </Formik>
    </>
  );
};

export default SettingsPlex;
