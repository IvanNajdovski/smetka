/** the avatar's letter: the email's first letter or digit, upper case */
export const avatarInitial = (email: string) => (email.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
