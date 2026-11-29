/**
 * A draft link: a build of a spec version that was not approved when it was made. It lets the
 * client see the site early, in the call-draft-meeting part of the work, and comment on it. It is
 * never for approval or publishing: those need a build made after the version was approved, which
 * the delivery track, the client portal and publishing already require.
 */
export function isDraftBuild(build: { createdAt: string }, spec: { approvedAt: string | null }): boolean {
  if (!spec.approvedAt) return true;
  return Date.parse(build.createdAt) < Date.parse(spec.approvedAt);
}
