/**
 * Users with fewer rights, for the automatic tests only (decision 94: no demo data in the app). A test acts as one of
 * them by writing the email to sessionStorage "sap.actAs" (local mode only).
 */
export const LOCAL_ADMIN = {
  email: "local.admin@example.invalid",
  name: "Local Admin",
  roles: ["Admin"],
  active: true,
};
export const TEST_USERS = [
  LOCAL_ADMIN,
  { email: "key.user@example.invalid", name: "Test Key User", roles: ["Key user"], active: true },
  { email: "manager@example.invalid", name: "Test Manager", roles: ["Manager"], active: true },
  { email: "requester@example.invalid", name: "Test Requester", roles: ["Requester"], active: true },
];
