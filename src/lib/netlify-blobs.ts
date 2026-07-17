/**
 * Open a site-wide Netlify Blobs store with read-after-write consistency.
 *
 * The application redirects to newly-created records and files immediately
 * after writing them, so the SDK's default eventual consistency can surface
 * stale data as a 404 (and can make a later database write overwrite the new
 * record). Site-wide stores keep the data available across deployments.
 */
export async function getNetlifyStore(name: string) {
  const { getStore } = await import("@netlify/blobs");
  return getStore({ name, consistency: "strong" });
}
