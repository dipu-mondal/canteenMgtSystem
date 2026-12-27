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

/** The hint sheets behind the leading icons of the add-member form. */
export const MEMBER_HINTS = {
  first_name: {
    title: 'HINT FOR FIRST NAME',
    points: [
      'The member’s given name',
      'Fixed once the account is created',
      'Up to 60 characters',
    ],
  },
  last_name: {
    title: 'HINT FOR LAST NAME',
    points: [
      'The member’s family name',
      'Fixed once the account is created',
      'Up to 60 characters',
    ],
  },
  phone: {
    title: 'HINT FOR PHONE',
    points: [
      'The number the member is reached at',
      'Digits only, with or without the country code',
      'Required for every member',
    ],
  },
  short_address: {
    title: 'HINT FOR SHORT ADDRESS',
    points: [
      'House, road, block or a landmark',
      'One short line, not the full address',
      'Required for every member',
    ],
  },
  email: {
    title: 'HINT FOR EMAIL',
    points: [
      'Optional, the member’s own mailbox',
      'A whole address, like name@example.com',
      'One account per address',
    ],
  },
  nid: {
    title: 'HINT FOR NID',
    points: [
      'Optional, the national id number',
      'Fixed once the account is created',
      'Digits only',
    ],
  },
  role: {
    title: 'HINT FOR ROLE',
    points: [
      'Member opens with the plain member role',
      'Manager carries the daily operations of the canteen',
      'Only one manager to a roster: picking Manager here turns every other manager into a member',
      'A new account always joins as a member: the role is picked on the update sheet',
    ],
  },
  login_id: LOGIN_ID_HINT,
  password: PASSWORD_HINT,
  status: {
    title: 'HINT FOR STATUS',
    points: [
      'Active lets the account sign in and share the session cost',
      'Disable bars the sign-in and keeps the account off the roster',
      'Active is chosen for every new account',
    ],
  },
};

/**
 * The hint sheets behind the leading icons of the Staff Management sheets. The Org Admin adds the
 * staff; the manager works with them day to day, so the money side is not asked for here.
 */
export const STAFF_HINTS = {
  first_name: {
    title: 'HINT FOR FIRST NAME',
    points: ['The staff member’s given name', 'Fixed once the staff member is added', 'Up to 80 characters'],
  },
  last_name: {
    title: 'HINT FOR LAST NAME',
    points: ['The staff member’s family name', 'Fixed once the staff member is added', 'Up to 80 characters'],
  },
  job: {
    title: 'HINT FOR JOB',
    points: [
      'Main chef, helper chef, bazarkari or cleaner',
      'Pick Other for any other job, then write its name',
      'The job can change later on the update sheet',
    ],
  },
  job_title: {
    title: 'HINT FOR JOB NAME',
    points: ['Only asked for when the job is Other', 'One or two words, like Guard or Driver', 'Up to 60 characters'],
  },
  phone: {
    title: 'HINT FOR PHONE',
    points: ['The number the staff member is reached at', 'Digits only, with or without the country code', 'Required for every staff member'],
  },
  short_address: {
    title: 'HINT FOR SHORT ADDRESS',
    points: ['House, road, block or a landmark', 'One short line, not the full address', 'Required for every staff member'],
  },
  nid: {
    title: 'HINT FOR NID',
    points: ['Optional, the national id number', 'Fixed once the staff member is added', 'Digits only'],
  },
  joined_on: {
    title: 'HINT FOR JOINED ON',
    points: ['The day the staff member was added', 'Set on its own when the staff member is added', 'It does not change'],
  },
  monthly_salary: {
    title: 'HINT FOR SALARY',
    points: ['The monthly pay in taka', 'Leave it empty if it is not settled yet', 'Set by the manager; the Org Admin adds the staff'],
  },
  status: {
    title: 'HINT FOR STATUS',
    points: [
      'Active keeps the staff member on the working staff',
      'Inactive takes them off and records the day',
      'Every new staff member joins active',
    ],
  },
};

/**
 * The hint sheets behind the leading icons of the Bazar Management forms. The Org Admin writes the
 * lists; the manager picks from them when writing up the bazar.
 */
export const BAZAR_HINTS = {
  items: {
    title: 'HINT FOR ITEM NAME',
    points: ['One thing bought at the bazar, like Rice or Eggs', 'Each name only once on the list', 'Up to 60 characters'],
  },
  item_category: {
    title: 'HINT FOR ITEM CATEGORY',
    points: ['The group the item belongs to, like Grocery or Fish', 'Picked from the category list: add a category first', 'It stays picked for the next item'],
  },
  categories: {
    title: 'HINT FOR CATEGORY NAME',
    points: ['A group of bazar items, like Vegetables or Fish', 'Each name only once on the list', 'Up to 60 characters'],
  },
  units: {
    title: 'HINT FOR UNIT NAME',
    points: ['How an item is measured, like kg, litre or hali', 'Each name only once on the list', 'Up to 60 characters'],
  },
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

/** The Org Admin's notice sheet: who the notice goes to, its title and its message. */
export const NOTICE_HINTS = {
  recipient: {
    title: 'HINT FOR SEND TO',
    points: ['Everyone puts it on every board in the canteen', 'A name puts it on that one board only', 'Only active members and the manager are listed'],
  },
  title: {
    title: 'HINT FOR NOTICE TITLE',
    points: ['A few words that say what it is about', 'Shown first on the board', 'Up to 160 characters'],
  },
  body: {
    title: 'HINT FOR NOTICE MESSAGE',
    points: ['What the members need to know or do', 'Plain words, short lines', 'Up to 5000 characters'],
  },
};

export const AD_HINTS = {
  title: {
    title: 'HINT FOR AD TITLE',
    points: ['A short name for this ad', 'Shown in the list, not on the ad', 'Up to 160 characters'],
  },
  image: {
    title: 'HINT FOR AD IMAGE',
    points: ['A square picture shows best', 'It pops up at 500 × 500 on every dashboard', 'PNG, JPG, WEBP or GIF, up to 500 KB'],
  },
};

/** The hint sheets behind the leading icons of the Org Admin's payment sheet. */
export const PAY_HINTS = {
  amount: {
    title: 'HINT FOR PAYMENT AMOUNT',
    points: ['What you pay the software company now', 'Paid from the subscription fund', 'Never more than the fund balance'],
  },
  months: {
    title: 'HINT FOR MONTHS COVERED',
    points: ['How many months this payment covers', 'Counted on from the current cover date', '1 to 36 months'],
  },
  reference: {
    title: 'HINT FOR GATEWAY REFERENCE',
    points: ['The bKash or Nagad transaction id', 'Optional', 'Up to 120 characters'],
  },
};
