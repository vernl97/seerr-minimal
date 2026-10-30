import Alert from '@app/components/Common/Alert';
import Button from '@app/components/Common/Button';
import PageTitle from '@app/components/Common/PageTitle';
import SensitiveInput from '@app/components/Common/SensitiveInput';
import useSettings from '@app/hooks/useSettings';
import useToasts from '@app/hooks/useToasts';
import { Permission, useUser } from '@app/hooks/useUser';
import globalMessages from '@app/i18n/globalMessages';
import { formatMessage } from '@app/utils/formatMessage';
import { ArrowDownOnSquareIcon } from '@heroicons/react/24/outline';
import axios from 'axios';
import { Form, Formik } from 'formik';
import { useRouter } from 'next/router';
import * as Yup from 'yup';

const messages = {
  localPasswordDescription:
    'Set the password this user signs in with on the {applicationTitle} local login form. It is separate from their Plex password.',
  password: 'Password',
  newpassword: 'New Password',
  confirmpassword: 'Confirm Password',
  toastSettingsSuccess: 'Password saved successfully!',
  toastSettingsFailure: 'Something went wrong while saving the password.',
  validationNewPassword: 'You must provide a new password',
  validationNewPasswordLength:
    'Password is too short; should be a minimum of 8 characters',
  validationConfirmPassword: 'You must confirm the new password',
  validationConfirmPasswordSame: 'Passwords must match',
  nopermissionDescription:
    "You do not have permission to modify this user's password.",
};

const UserPasswordChange = () => {
  const settings = useSettings();
  const { addToast } = useToasts();
  const router = useRouter();
  const { user: currentUser } = useUser();
  const { user, hasPermission } = useUser({ id: Number(router.query.userId) });

  const PasswordChangeSchema = Yup.object().shape({
    newPassword: Yup.string()
      .required(messages.validationNewPassword)
      .min(8, messages.validationNewPasswordLength),
    confirmPassword: Yup.string()
      .required(messages.validationConfirmPassword)
      .oneOf(
        [Yup.ref('newPassword'), ''],
        messages.validationConfirmPasswordSame
      ),
  });

  // Matches the server: never your own or the owner's password, and only
  // the owner sets other admins' passwords
  if (
    currentUser?.id === user?.id ||
    user?.id === 1 ||
    (hasPermission(Permission.ADMIN) && currentUser?.id !== 1)
  ) {
    return (
      <>
        <div className="mb-6">
          <h3 className="heading">{messages.password}</h3>
        </div>
        <Alert title={messages.nopermissionDescription} type="error" />
      </>
    );
  }

  return (
    <>
      <PageTitle
        title={[
          messages.password,
          globalMessages.usersettings,
          user?.displayName,
        ]}
      />
      <div className="mb-6">
        <h3 className="heading">{messages.password}</h3>
        <p className="mt-1 text-sm text-gray-400">
          {formatMessage(messages.localPasswordDescription, {
            applicationTitle: settings.currentSettings.applicationTitle,
          })}
        </p>
      </div>
      <Formik
        initialValues={{
          newPassword: '',
          confirmPassword: '',
        }}
        validationSchema={PasswordChangeSchema}
        enableReinitialize
        onSubmit={async (values, { resetForm }) => {
          try {
            await axios.post(`/api/v1/user/${user?.id}/settings/password`, {
              newPassword: values.newPassword,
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
            resetForm();
          }
        }}
      >
        {({ errors, touched, isSubmitting, isValid }) => {
          return (
            <Form className="section">
              <div className="form-row">
                <label htmlFor="newPassword" className="text-label">
                  {messages.newpassword}
                </label>
                <div className="form-input-area">
                  <div className="form-input-field">
                    <SensitiveInput
                      as="field"
                      id="newPassword"
                      name="newPassword"
                      type="password"
                      autoComplete="new-password"
                    />
                  </div>
                  {errors.newPassword &&
                    touched.newPassword &&
                    typeof errors.newPassword === 'string' && (
                      <div className="error">{errors.newPassword}</div>
                    )}
                </div>
              </div>
              <div className="form-row">
                <label htmlFor="confirmPassword" className="text-label">
                  {messages.confirmpassword}
                </label>
                <div className="form-input-area">
                  <div className="form-input-field">
                    <SensitiveInput
                      as="field"
                      id="confirmPassword"
                      name="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                    />
                  </div>
                  {errors.confirmPassword &&
                    touched.confirmPassword &&
                    typeof errors.confirmPassword === 'string' && (
                      <div className="error">{errors.confirmPassword}</div>
                    )}
                </div>
              </div>
              <div className="actions">
                <div className="flex justify-end">
                  <span className="ml-3 inline-flex rounded-md shadow-sm">
                    <Button
                      buttonType="primary"
                      type="submit"
                      disabled={isSubmitting || !isValid}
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

export default UserPasswordChange;
