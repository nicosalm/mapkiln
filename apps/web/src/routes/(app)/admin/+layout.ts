// The admin area renders on the server, so a request that is not an admin's is answered as a
// page that does not exist, as any other (PLAN D45); the rest of the app renders on the client.
export const ssr = true;
