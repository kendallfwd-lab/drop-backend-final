export function hasRole(user,roles){return Array.isArray(roles)&&roles.includes(user?.role)}
