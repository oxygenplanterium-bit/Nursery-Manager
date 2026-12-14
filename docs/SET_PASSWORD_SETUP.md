# Set New Password for logins (one-time setup)

Team tab > Logins > "Set New Password" lets the owner choose a new password for any login. It needs one small function in Supabase.

1. Supabase dashboard > Edge Functions > Create a new function > "Via Editor". Name it `set-password`.
2. Paste the whole content of `supabase/functions/set-password/index.ts` and Deploy.
3. Leave "Verify JWT" ON (the default). Only the owner's account can use it.
4. No secrets are needed. Optional: add a secret `OWNER_EMAIL` if the owner email ever changes.
