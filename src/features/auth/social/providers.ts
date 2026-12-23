/**
 * The ids Google and Apple know Dallty by. They are public: every visitor's browser sends them.
 *
 * Both sign people in on dallty.com itself, in a small window. The provider hands the browser a
 * signed token, and Supabase checks it. So there is no secret key here or in Supabase, nothing to
 * renew, and people see "dallty.com" instead of a Supabase address.
 */
export const GOOGLE_CLIENT_ID =
  "888090718431-jovldeasl9ur687nmr8a46293kc8jjck.apps.googleusercontent.com";

/** The Services ID from Apple. The Apple button stays hidden while this is empty. */
export const APPLE_SERVICES_ID: string = "com.dallty.web";
