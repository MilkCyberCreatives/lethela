export type AppRole =
  | "OWNER"
  | "ADMIN"
  | "OPERATIONS_MANAGER"
  | "SUPPORT_AGENT"
  | "FINANCE"
  | "CUSTOMER"
  | "VENDOR"
  | "RIDER";

export const STAFF_ROLE_VALUES: readonly AppRole[] = [
  "OWNER",
  "ADMIN",
  "OPERATIONS_MANAGER",
  "SUPPORT_AGENT",
  "FINANCE",
];

const STAFF_ROLES = new Set<AppRole>(STAFF_ROLE_VALUES);

export function normalizeAppRole(value: unknown): AppRole {
  const role = String(value || "")
    .trim()
    .toUpperCase();
  if (role === "USER") return "CUSTOMER";
  if (
    role === "OWNER" ||
    role === "ADMIN" ||
    role === "OPERATIONS_MANAGER" ||
    role === "SUPPORT_AGENT" ||
    role === "FINANCE" ||
    role === "CUSTOMER" ||
    role === "VENDOR" ||
    role === "RIDER"
  ) {
    return role;
  }
  return "CUSTOMER";
}

export function isAdminRole(value: unknown) {
  return STAFF_ROLES.has(normalizeAppRole(value));
}

/** Owning a store never takes a Lethela admin's or the owner's own access away. */
export function storeOwnerRole(currentRole: unknown): AppRole {
  return isAdminRole(currentRole) ? normalizeAppRole(currentRole) : "VENDOR";
}

export function safePostLoginPath(role: AppRole, requestedPath?: string | null) {
  const requested = String(requestedPath || "").trim();
  // Browsers read "/\evil.example" and "/<tab>/evil.example" as another website, so only plain
  // same-site paths are kept.
  const safeRequested =
    requested.startsWith("/") &&
    !requested.startsWith("//") &&
    !/[\\\s\u0000-\u001f]/.test(requested)
      ? requested
      : "";

  if (STAFF_ROLES.has(role)) {
    return safeRequested.startsWith("/admin") ? safeRequested : "/owner-access";
  }
  if (role === "VENDOR") return "/vendors/dashboard";
  if (role === "RIDER") {
    return safeRequested.startsWith("/rider/dashboard") ? safeRequested : "/rider/dashboard";
  }
  return safeRequested || "/";
}
