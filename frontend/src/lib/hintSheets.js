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

export const MESSAGE_HINTS = {
  subject: {
    title: 'HINT FOR SUBJECT',
    points: ['A few words that say what it is about', 'The manager sees it first in the message box', 'Up to 160 characters'],
  },
  body: {
    title: 'HINT FOR YOUR MESSAGE',
    points: ['What you want the manager to know', 'Only the manager reads it', 'The answer comes back as a notice to you only', 'Up to 2000 characters'],
  },
};

export const REPLY_HINTS = {
  title: {
    title: 'HINT FOR REPLY TITLE',
    points: ['A few words that say what the answer is about', 'Shown first on the member’s board', 'Up to 160 characters'],
  },
  body: {
    title: 'HINT FOR REPLY MESSAGE',
    points: ['Your answer to the member', 'It reaches this member only, as a personal notice', 'A message is answered once', 'Up to 5000 characters'],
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

/** What the info icon beside the member's photo explains, the way the canteen logo's does. */
export const PHOTO_HINT = {
  title: 'HINT FOR YOUR PHOTO',
  points: [
    'A clear photo of your face, png or jpg',
    'Required before you can save',
    'Up to 2 MB',
    'The camera uploads it the moment you pick it',
    'When empty the first letter of your name is drawn',
  ],
};

/** The hint sheets behind the leading icons of the member's Account Settings form. */
export const ACCOUNT_HINTS = {
  name: {
    title: 'HINT FOR NAME',
    points: [
      'Entered by your Org Admin',
      { text: 'You cannot change it here', allowed: false },
      'Ask your Org Admin if it is wrong',
    ],
  },
  login_id: {
    title: 'HINT FOR USER ID',
    points: [
      'The user id you sign in with',
      { text: 'You cannot change it here', allowed: false },
    ],
  },
  nid: {
    title: 'HINT FOR NID',
    points: [
      'Your national id number, entered by your Org Admin',
      { text: 'You cannot change it here', allowed: false },
      'Ask your Org Admin if it is wrong',
    ],
  },
  role: {
    title: 'HINT FOR ROLE',
    points: [
      'General Member or Manager',
      { text: 'Only your Org Admin can change it', allowed: false },
    ],
  },
  phone: {
    title: 'HINT FOR PHONE',
    points: [
      { text: 'Digits only, 10 to 15 of them', allowed: true },
      { text: 'A leading + for the country code is fine', allowed: true },
      { text: 'Letters are not allowed', allowed: false },
      { text: 'Required', allowed: true },
    ],
  },
  email: {
    title: 'HINT FOR EMAIL',
    points: [
      'Entered by your Org Admin',
      { text: 'You cannot change it here', allowed: false },
      'Ask your Org Admin if it is wrong',
    ],
  },
  short_address: {
    title: 'HINT FOR SHORT ADDRESS',
    points: [
      'Entered by your Org Admin',
      { text: 'You cannot change it here', allowed: false },
      'Ask your Org Admin if it is wrong',
    ],
  },
  date_of_birth: {
    title: 'HINT FOR DATE OF BIRTH',
    points: [
      { text: 'Pick the day from the calendar', allowed: true },
      { text: 'A day in the future is not allowed', allowed: false },
      { text: 'Required', allowed: true },
    ],
  },
  blood_group: {
    title: 'HINT FOR BLOOD GROUP',
    points: [
      { text: 'One of A+, A-, B+, B-, AB+, AB-, O+, O-', allowed: true },
      { text: 'Used only in an emergency', allowed: true },
      { text: 'Required', allowed: true },
    ],
  },
  profession: {
    title: 'HINT FOR PROFESSION',
    points: [
      { text: 'Your job, or where you study', allowed: true },
      { text: 'e.g. Student, Dhaka University', allowed: true },
      { text: 'Optional', allowed: true },
    ],
  },
  room_no: {
    title: 'HINT FOR ROOM / SEAT',
    points: [
      { text: 'Where you stay in the mess, like B-12', allowed: true },
      { text: 'Optional', allowed: true },
    ],
  },
  emergency_contact_name: {
    title: 'HINT FOR EMERGENCY CONTACT',
    points: [
      { text: 'Someone to call if you fall ill', allowed: true },
      { text: 'Their full name', allowed: true },
      { text: 'Required', allowed: true },
    ],
  },
  emergency_contact_phone: {
    title: 'HINT FOR CONTACT PHONE',
    points: [
      { text: 'Digits only, 10 to 15 of them', allowed: true },
      { text: 'A leading + for the country code is fine', allowed: true },
      { text: 'Letters are not allowed', allowed: false },
      { text: 'Required', allowed: true },
    ],
  },
  emergency_contact_relation: {
    title: 'HINT FOR RELATION',
    points: [
      { text: 'How they are related to you', allowed: true },
      { text: 'e.g. Father, Mother, Brother', allowed: true },
      { text: 'Required', allowed: true },
    ],
  },
};

/** The hint sheets behind the leading icons of the member's change-password form. */
export const PASSWORD_CHANGE_HINTS = {
  current_password: {
    title: 'HINT FOR CURRENT PASSWORD',
    points: [
      { text: 'The password you sign in with now', allowed: true },
      { text: 'Required, so nobody else can change it', allowed: true },
    ],
  },
  password: PASSWORD_HINT,
  password_confirmation: {
    title: 'HINT FOR REPEAT PASSWORD',
    points: [
      { text: 'Type the new password once more', allowed: true },
      { text: 'It must match the new password exactly', allowed: true },
    ],
  },
};

export const BOOKING_HINTS = {
  date: {
    title: 'HINT FOR MEAL DATE',
    points: ['The day you will eat these meals', 'Today or a day ahead, within the booking window', 'Past days stay locked'],
  },
  breakfast: {
    title: 'HINT FOR BREAKFAST',
    points: ['How many breakfasts you want that day', 'Up to the most the canteen allows', 'Book before its cut-off time'],
  },
  lunch: {
    title: 'HINT FOR LUNCH',
    points: ['How many lunches you want that day', 'Up to the most the canteen allows', 'Book before its cut-off time'],
  },
  dinner: {
    title: 'HINT FOR DINNER',
    points: ['How many dinners you want that day', 'Up to the most the canteen allows', 'Book before its cut-off time'],
  },
};

export const DEPOSIT_HINTS = {
  amount: {
    title: 'HINT FOR DEPOSIT AMOUNT',
    points: ['How much you pay into your canteen account', 'In taka, more than nothing', 'It goes into your ledger at once'],
  },
  reference: {
    title: 'HINT FOR TRANSACTION ID',
    points: ['The bKash or Nagad transaction id of this payment', 'Optional, but it helps the manager match it', 'Up to 120 characters'],
  },
};
