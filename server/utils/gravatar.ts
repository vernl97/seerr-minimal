import { createHash } from 'crypto';

export const gravatarUrl = (email: string): string =>
  `https://gravatar.com/avatar/${createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex')}?default=mm&size=200`;
