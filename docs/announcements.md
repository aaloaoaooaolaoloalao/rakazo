# Announcements and restrictions

An operator can put a banner on every account's home screen, or on one account's, and can block an
account until a date or until the block is lifted. Banners stay until the account dismisses them.
A blocked account sees a full-screen notice with its reason and one appeal.

Apps learn of a change over the live stream (`notifications.subscribe`) and read it again, so a new
banner or a block shows up in seconds without polling.

## Operator routes

Set `ANNOUNCEMENTS_ADMIN_TOKEN` on the API. Without it these routes do not exist. Every call sends
`Authorization: Bearer $ANNOUNCEMENTS_ADMIN_TOKEN` and a JSON body. Texts are written per language
(`he`, `en`); write at least one and apps fall back to the other. `user` is an account id or email.

| Route | Body | Result |
|-------|------|--------|
| `POST /api/admin/announcements/send` | `title`, `body`, optional `user`, optional `endsAt` | `201 { id }`. Everyone when `user` is absent. |
| `GET /api/admin/announcements/active` | none | Banners and restrictions in force. |
| `POST /api/admin/announcements/revoke` | `id` | Removes a banner. |
| `POST /api/admin/announcements/restrict` | `user`, `reason`, optional `expiresAt` | `201 { id }`. Replaces any block already in force. |
| `POST /api/admin/announcements/lift` | `user` | `{ lifted }`: how many blocks it ended. |

In agent terms: `send_announcement`, `list_active_announcements`, `restrict_user`,
`lift_restriction`, plus `revoke_announcement`.

```bash
curl -X POST "$API/api/admin/announcements/send" \
  -H "Authorization: Bearer $ANNOUNCEMENTS_ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"title":{"en":"Maintenance","he":"תחזוקה"},"body":{"en":"Back in an hour.","he":"נחזור בעוד שעה."}}'

curl -X POST "$API/api/admin/announcements/restrict" \
  -H "Authorization: Bearer $ANNOUNCEMENTS_ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"user":"person@example.com","reason":{"en":"Breach of the terms of use."}}'
```

Errors answer `{ "error": code, "message": text }`: `INVALID_INPUT` (400), `unauthorized` (401),
account not found (404).

## What a block does

- Every request from the account is refused with `403 ACCOUNT_RESTRICTED`, except reading the
  announcements, sending the appeal and the live stream, which the block screen needs.
- The account's agents stop: a run of a blocked account is cancelled instead of taking its next
  turn. Routines keep their schedule, so they resume once the block is lifted.
- A block ends at `expiresAt` by itself, or when lifted.
- Not covered yet: a few non-RPC routes (voice, calendar, audit export) and the web app, which has
  no block screen. A blocked web user sees errors until one is added.

## Appeals

A blocked account can send one appeal from the block screen. It is kept on the restriction, logged,
and emailed to the server admins (`RAKAZO_ADMIN_EMAILS`) when email is configured.
