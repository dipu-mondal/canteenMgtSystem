/**
 * What a result sheet says. The one word at the top of the body is the same in every sheet —
 * SUCCESS ! or FAILED ! — and the line under the icon belongs to the work that just finished:
 * creating a canteen says one thing, saving a booking another, recording a deposit another
 * again. Every page names its work, so no page writes copy of its own.
 */

export const RESULT_LEADS = {
  success: 'SUCCESS !',
  failure: 'FAILED !',
};

export const RESULT_MESSAGES = {
  createCanteen: {
    success: 'Canteen created successfully. Please sign in to continue.',
    failure: 'Canteen creation failed. Please try again.',
  },
  login: {
    success: 'You are signed in. Taking you to your module.',
    failure: 'Sign in failed. Check your login id and password.',
  },
  accountSettings: {
    success: 'Your account settings are saved.',
    failure: 'Your account settings could not be saved. Please try again.',
  },
  passwordChange: {
    success: 'Your password is changed. Sign in with it next time.',
    failure: 'Your password could not be changed. Please try again.',
  },
  memberPhoto: {
    success: 'Your photo is saved.',
    failure: 'Your photo could not be uploaded. Please try again.',
  },
  generalSetup: {
    success: 'Your canteen setup is saved.',
    failure: 'Your canteen setup could not be saved. Please try again.',
  },
  tenantLogo: {
    success: 'The canteen logo is saved.',
    failure: 'The canteen logo could not be uploaded. Please try again.',
  },
  saveBookingWindow: {
    success: 'The booking window is saved. Members book under it from now on.',
    failure: 'The booking window could not be saved. Please try again.',
  },
  saveMealSlots: {
    success: 'The meal slots are saved. Members book under them from now on.',
    failure: 'The meal slots could not be saved. Please try again.',
  },
  bookMeals: {
    success: 'Your booking is saved. The ledger already shows the charge.',
    failure: 'The booking could not be saved. Please try again.',
  },
  cancelBooking: {
    success: 'The booking is cancelled. The credit is carried over.',
    failure: 'Your own booking could not be cancelled. Please try again.',
  },
  topUp: {
    success: 'Your deposit is recorded. It shows in the ledger at once.',
    failure: 'Your payment could not be posted. Please try again.',
  },
  depositRecord: {
    success: 'The cash deposit is recorded.',
    failure: 'The deposit could not be recorded. Please try again.',
  },
  bazarExpense: {
    success: 'The bazar expense is recorded.',
    failure: 'The expense could not be recorded. Please try again.',
  },
  bazarRemove: {
    success: 'The bazar expense is removed.',
    failure: 'The expense could not be removed. Please try again.',
  },
  bazarItemAdd: {
    success: 'The item is on the bazar list.',
    failure: 'The item could not be added. Please try again.',
  },
  bazarItemEdit: {
    success: 'The item is updated.',
    failure: 'The item could not be updated. Please try again.',
  },
  bazarItemRemove: {
    success: 'The item is off the bazar list.',
    failure: 'The item could not be removed. Please try again.',
  },
  staffCreate: {
    success: 'The staff member is added.',
    failure: 'The staff member could not be added. Please try again.',
  },
  staffUpdate: {
    success: 'The staff details are updated.',
    failure: 'The staff details could not be updated. Please try again.',
  },
  staffSalary: {
    success: 'The salary is saved.',
    failure: 'The salary could not be saved. Please try again.',
  },
  bazarUnitAdd: {
    success: 'The unit is on the unit list.',
    failure: 'The unit could not be added. Please try again.',
  },
  bazarUnitEdit: {
    success: 'The unit is updated.',
    failure: 'The unit could not be updated. Please try again.',
  },
  bazarUnitRemove: {
    success: 'The unit is off the unit list.',
    failure: 'The unit could not be removed. Please try again.',
  },
  bazarCategoryAdd: {
    success: 'The category is on the category list.',
    failure: 'The category could not be added. Please try again.',
  },
  bazarCategoryEdit: {
    success: 'The category is updated.',
    failure: 'The category could not be updated. Please try again.',
  },
  bazarCategoryRemove: {
    success: 'The category is off the category list.',
    failure: 'The category could not be removed. Please try again.',
  },
  fixedCostAdd: {
    success: 'The fixed cost is added to this session.',
    failure: 'The fixed cost could not be added. Please try again.',
  },
  fixedCostRemove: {
    success: 'The fixed cost is removed.',
    failure: 'The fixed cost could not be removed. Please try again.',
  },
  memberCreate: {
    success: 'The account is created.',
    failure: 'The account could not be created. Please try again.',
  },
  memberStatus: {
    success: 'The account is updated.',
    failure: 'The account could not be updated. Please try again.',
  },
  memberUpdate: {
    success: 'The member details are updated.',
    failure: 'The member details could not be updated. Please try again.',
  },
  roleDelegate: {
    success: 'The manager is changed.',
    failure: 'The manager could not be changed. Please try again.',
  },
  memberReset: {
    success: 'The password is reset.',
    failure: 'The password could not be reset. Please try again.',
  },
  noticePublish: {
    success: 'The notice is published.',
    failure: 'The notice could not be published. Please try again.',
  },
  messageSend: {
    success: 'Your message is sent to the manager.',
    failure: 'Your message could not be sent. Please try again.',
  },
  messageReply: {
    success: 'Your reply is sent to the member as a personal notice.',
    failure: 'Your reply could not be sent. Please try again.',
  },
  noticeRemove: {
    success: 'The notice is removed.',
    failure: 'The notice could not be removed. Please try again.',
  },
  adPublish: {
    success: 'The pop-up is published.',
    failure: 'The pop-up could not be published. Please try again.',
  },
  adToggle: {
    success: 'The pop-up is updated.',
    failure: 'The pop-up could not be updated. Please try again.',
  },
  adUpload: {
    success: 'The ad is uploaded and showing now.',
    failure: 'The ad could not be uploaded. Please try again.',
  },
  adActivate: {
    success: 'The ad is showing now.',
    failure: 'The ad could not be switched on. Please try again.',
  },
  adDeactivate: {
    success: 'The ad is switched off.',
    failure: 'The ad could not be switched off. Please try again.',
  },
  adRemove: {
    success: 'The pop-up is deleted.',
    failure: 'The pop-up could not be deleted. Please try again.',
  },
  sessionOpen: {
    success: 'The monthly session is open.',
    failure: 'The session could not be opened. Please try again.',
  },
  sessionClose: {
    success: 'The session is closed. The statement is ready.',
    failure: 'The session could not be closed. Please try again.',
  },
  billingPay: {
    success: 'The payment is confirmed. The coverage is extended.',
    failure: 'The payment could not be confirmed. Please try again.',
  },
  orgCreate: {
    success: 'The organization is created. It starts inside the free year.',
    failure: 'The organization could not be created. Please try again.',
  },
  cashSettlement: {
    success: 'The cash settlement is recorded.',
    failure: 'The settlement could not be recorded. Please try again.',
  },
  lifecycleOverride: {
    success: 'The lifecycle dates are overridden.',
    failure: 'The dates could not be overridden. Please try again.',
  },
  mealAccept: {
    success: 'Every pending booking is accepted.',
    failure: 'The bookings could not be accepted. Please try again.',
  },
  mealCancel: {
    success: 'The booking is cancelled. It is carried over to the ledger.',
    failure: 'The booking could not be cancelled. Please try again.',
  },
};
