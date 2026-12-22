// The hint sheet behind the leading icon of a field. The sign-in page and the create-canteen
// page show the same sheet for the same rule, so the lines live once here.
// `allowed: true` lines print with a check mark, `allowed: false` lines with a cross; a plain
// string line prints with a check mark, the way the password sheet has always read.

/** What a login id may hold: letters, numbers, dot, underscore and dash, four or more; never an email. */
export const LOGIN_ID_HINT = {
  title: 'HINT FOR USER ID',
  points: [
    { text: 'Alphanumeric value is acceptable', allowed: true },
    { text: 'Dot, underscore and dash signs are acceptable', allowed: true },
    { text: 'At least 4 characters', allowed: true },
    { text: 'Space are not allowed', allowed: false },
    { text: 'Email is not allowed', allowed: false },
    { text: 'Any other special chars are forbidden', allowed: false },
  ],
};

/** BR-25: the password rules both pages and the api keep. */
export const PASSWORD_HINT = {
  title: 'HINTS FOR PASSWORD',
  points: [
    'At least one alpha letter',
    'At least one numeric value',
    'At least one uppercase',
    'At least one lowercase',
    'At least one special char',
    'Password length 8 to 15 chars',
  ],
};
