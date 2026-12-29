/**
 * Who a notice is from, as the board shows it: the poster's role in capitals (ORG ADMIN, MANAGER,
 * SUPER ADMIN), never a login name. A platform notice always comes from the Super Admin.
 */
export function noticeFrom(notice) {
  if (notice?.scope && notice.scope !== 'CANTEEN_INTERNAL') return 'SUPER ADMIN';
  const role = notice?.poster_role;
  if (typeof role === 'string' && role !== '') return role.replace(/_/g, ' ').toUpperCase();
  return 'MANAGER';
}
