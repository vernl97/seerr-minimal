import Alert from '@app/components/Common/Alert';
import Button from '@app/components/Common/Button';
import LoadingSpinner from '@app/components/Common/LoadingSpinner';
import PageTitle from '@app/components/Common/PageTitle';
import useToasts from '@app/hooks/useToasts';
import { useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import ErrorPage from '@app/pages/_error';
import { ArrowDownOnSquareIcon } from '@heroicons/react/24/outline';
import { Permission } from '@server/lib/permissions';
import axios from 'axios';
import { Field, Form, Formik } from 'formik';
import { useRouter } from 'next/router';
import useSWR from 'swr';

const messages = {
  toastSettingsSuccess: 'Permissions saved successfully!',
  toastSettingsFailure: 'Something went wrong while saving settings.',
  permissions: 'Permissions',
  admin: 'Admin',
  adminTip:
    'Can manage users, all requests and settings. Everyone else can request movies and see their own requests.',
  ownerOnly:
    'Only the owner can change who is an admin, and the owner always stays one.',
};

const UserPermissions = () => {
  const { addToast } = useToasts();
  const router = useRouter();
  const { user: currentUser } = useUser();
  const { user, revalidate: revalidateUser } = useUser({
    id: Number(router.query.userId),
  });
  const {
    data,
    error,
    mutate: revalidate,
  } = useSWR<{ permissions?: number }>(
    user ? `/api/v1/user/${user?.id}/settings/permissions` : null
  );

  if (!data && !error) {
    return <LoadingSpinner />;
  }

  if (!data) {
    return <ErrorPage statusCode={500} />;
  }

  if (currentUser?.id !== 1 || user?.id === 1) {
    return (
      <>
        <div className="mb-6">
          <h3 className="heading">{messages.permissions}</h3>
        </div>
        <Alert title={messages.ownerOnly} type="info" />
      </>
    );
  }

  return (
    <>
      <PageTitle
        title={[
          messages.permissions,
          globalMessages.usersettings,
          user?.displayName,
        ]}
      />
      <div className="mb-6">
        <h3 className="heading">{messages.permissions}</h3>
      </div>
      <Formik
        initialValues={{
          isAdmin: !!((data?.permissions ?? 0) & Permission.ADMIN),
        }}
        enableReinitialize
        onSubmit={async (values) => {
          try {
            await axios.post(`/api/v1/user/${user?.id}/settings/permissions`, {
              permissions: values.isAdmin
                ? Permission.ADMIN
                : Permission.REQUEST,
            });

            addToast(messages.toastSettingsSuccess, {
              autoDismiss: true,
              appearance: 'success',
            });
          } catch {
            addToast(messages.toastSettingsFailure, {
              autoDismiss: true,
              appearance: 'error',
            });
          } finally {
            revalidate();
            revalidateUser();
          }
        }}
      >
        {({ isSubmitting, setFieldValue, values }) => {
          return (
            <Form className="section">
              <div className="form-row">
                <label htmlFor="isAdmin" className="checkbox-label">
                  {messages.admin}
                  <span className="label-tip">{messages.adminTip}</span>
                </label>
                <div className="form-input-area">
                  <Field
                    type="checkbox"
                    id="isAdmin"
                    name="isAdmin"
                    onChange={() => setFieldValue('isAdmin', !values.isAdmin)}
                  />
                </div>
              </div>
              <div className="actions">
                <div className="flex justify-end">
                  <span className="ml-3 inline-flex rounded-md shadow-sm">
                    <Button
                      buttonType="primary"
                      type="submit"
                      disabled={isSubmitting}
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
            </Form>
          );
        }}
      </Formik>
    </>
  );
};

export default UserPermissions;
