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

/** The hint sheets behind the leading icons of the organization setup form. */
export const SETUP_HINTS = {
  logo: {
    title: 'HINT FOR CANTEEN LOGO',
    points: [
      'A square image, png or jpg',
      'Up to 2 MB',
      'Shown in the sidebar at 80px by 80px',
      'When empty the canteen name’s first letter is drawn',
    ],
  },
  name: {
    title: 'HINT FOR CANTEEN NAME',
    points: [
      'The name this canteen was created with',
      'It is the tenant name and stays fixed',
      'Up to 120 characters',
    ],
  },
  slogan: {
    title: 'HINT FOR SLOGAN',
    points: ['A short tagline for this canteen', 'Up to 120 characters', 'Printed under the name in the sidebar'],
  },
  email: {
    title: 'HINT FOR EMAIL',
    points: ['The canteen’s contact mailbox', 'A whole address, like name@example.com', 'Up to 190 characters'],
  },
  phone: {
    title: 'HINT FOR PHONE',
    points: [
      'The number members call',
      'Digits only, with or without the country code',
      'Eleven digits for a full Bangladesh number',
      'Up to 40 characters',
    ],
  },
  division: {
    title: 'HINT FOR DIVISION',
    points: ['Pick the division the canteen sits in', 'District and thana lists follow this choice'],
  },
  district: {
    title: 'HINT FOR DISTRICT',
    points: ['Pick the district inside the chosen division', 'Choose the division first'],
  },
  thana: {
    title: 'HINT FOR THANA',
    points: ['Pick the thana or upazila inside the chosen district', 'Choose the district first'],
  },
  area: {
    title: 'HINT FOR AREA',
    points: ['Road, block, floor or a landmark', 'This is the last line of the address', 'Up to 255 characters'],
  },
};
