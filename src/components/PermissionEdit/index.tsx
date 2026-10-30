import type { PermissionItem } from '@app/components/PermissionOption';
import PermissionOption from '@app/components/PermissionOption';
import type { User } from '@app/hooks/useUser';
import { Permission } from '@app/hooks/useUser';

export const messages = {
  admin: 'Admin',
  adminDescription:
    'Full administrator access. Bypasses all other permission checks.',
  users: 'Manage Users',
  usersDescription:
    'Grant permission to manage users. Users with this permission cannot modify users with or grant the Admin privilege.',
  managerequests: 'Manage Requests',
  managerequestsDescription: 'Grant permission to manage media requests.',
  request: 'Request',
  requestDescription: 'Grant permission to request movies.',
  viewrequests: 'View Requests',
  viewrequestsDescription:
    'Grant permission to view media requests submitted by other users.',
};

interface PermissionEditProps {
  actingUser?: User;
  currentUser?: User;
  currentPermission: number;
  onUpdate: (newPermissions: number) => void;
}

export const PermissionEdit = ({
  actingUser,
  currentUser,
  currentPermission,
  onUpdate,
}: PermissionEditProps) => {
  // REQUEST_MOVIE (stored on older users) means the same as REQUEST in a
  // movies-only app, so show it as REQUEST and clear both together
  const shownPermission =
    currentPermission & Permission.REQUEST_MOVIE
      ? currentPermission | Permission.REQUEST
      : currentPermission;
  const update = (newPermission: number) =>
    onUpdate(
      newPermission & Permission.REQUEST
        ? newPermission
        : newPermission & ~Permission.REQUEST_MOVIE
    );

  const permissionList: PermissionItem[] = [
    {
      id: 'admin',
      name: messages.admin,
      description: messages.adminDescription,
      permission: Permission.ADMIN,
    },
    {
      id: 'users',
      name: messages.users,
      description: messages.usersDescription,
      permission: Permission.MANAGE_USERS,
    },
    {
      id: 'managerequest',
      name: messages.managerequests,
      description: messages.managerequestsDescription,
      permission: Permission.MANAGE_REQUESTS,
      children: [
        {
          id: 'viewrequests',
          name: messages.viewrequests,
          description: messages.viewrequestsDescription,
          permission: Permission.REQUEST_VIEW,
        },
      ],
    },
    {
      id: 'request',
      name: messages.request,
      description: messages.requestDescription,
      permission: Permission.REQUEST,
    },
  ];

  return (
    <>
      {permissionList.map((permissionItem) => (
        <PermissionOption
          key={`permission-option-${permissionItem.id}`}
          option={permissionItem}
          actingUser={actingUser}
          currentUser={currentUser}
          currentPermission={shownPermission}
          onUpdate={update}
        />
      ))}
    </>
  );
};

export default PermissionEdit;
