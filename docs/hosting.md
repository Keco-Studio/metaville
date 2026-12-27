# Putting a town on the internet

Nothing here happens by itself. Until you do it, a town can only be reached from the computer it runs on.

## What you need

- **A server** that is always on, with Docker, 1 GB of memory and 10 GB of disk. The town itself used 2% of one processor
  and 111 MB with 200 people watching.
- **A domain**, such as `town.example`, that points to that server.
- **An email provider** that gives you an SMTP address, a name and a password, and lets you send from your domain. Set up
  the records it asks for (SPF and DKIM), or the links people sign in with end up in their spam.
- **A DeepSeek key** for the residents and the world mind. People who send someone in pay with their own.

## Settings

Put these in a file such as `/etc/metaville.env` that only you can read (`chmod 600`). In public mode the
town does not start if one of the five after `METAVILLE_MODE` is missing, and says which. That is so even with sign-ups closed.

| Setting | |
|---|---|
| `METAVILLE_MODE=public` | Without it the town is `local`, and only people at that computer can sign in |
| `METAVILLE_PUBLIC_URL` | `https://town.example`. It must be https |
| `METAVILLE_SMTP_URL` | `smtps://name:password@mail.example`. Letters such as `@` or `/` in the password are written as `%40` and `%2F` |
| `METAVILLE_MAIL_FROM` | `town@town.example` |
| `METAVILLE_MASTER_KEY` | Locks the DeepSeek keys people add. Make one with `openssl rand -base64 32` and never change it |
| `METAVILLE_ADMIN_PASSWORD` | At least 12 letters, for `https://town.example/admin.html` |
| `METAVILLE_TRUST_PROXY=1` | Believe what the proxy says about where visitors come from. See below |
| `METAVILLE_SIGNUPS` | `closed` unless you set `open`. When closed, those who are in already can still sign in and send someone |
| `DEEPSEEK_API_KEY`, `METAVILLE_DAILY_CAP` | The town's own key, and the most dollars it may spend a day. The cap is 10 unless you set it |

**Keep the master key somewhere else as well**, such as a password manager, and never beside the backups. Without it no
key that people added can be read, and all of them have to add theirs again. Whoever has both the key and a backup can
read them all.

## Start it

```
docker build -t metaville .
docker run -d --name metaville --restart unless-stopped --stop-timeout 30 \
  --env-file /etc/metaville.env -v metaville:/data -p 127.0.0.1:8797:8797 metaville
```

The town speaks plain http, so it needs a proxy in front that does https. With [Caddy](https://caddyserver.com) on the
same server this is all of `/etc/caddy/Caddyfile`:

```
town.example {
	reverse_proxy 127.0.0.1:8797
}
```

`127.0.0.1` in both places matters. With `METAVILLE_TRUST_PROXY=1`, anyone who could reach the town past the proxy could
claim to come from anywhere. Without the setting, all visitors look like one, so only 20 can watch and one person's wrong
passwords lock you out for a minute. If there is a second proxy in front of yours, such as Cloudflare, visitors look
like that one instead, unless yours is told to pass on the real address as the last in `X-Forwarded-For`.

`https://town.example/health` answers 200 while the world moves or you have paused it, and 503 if it has stood still for
ten seconds. Docker asks it too. To have a town that stands still started again, or to be told of it, use a service that
watches that address: Docker alone only marks it as unhealthy. If the program itself stops, Docker starts it again.

Set a limit on mails a day at your email provider. In an hour the town sends one visitor at most
three links to one mailbox and ten in all, and one mailbox at most twelve. Someone with many addresses could still have
it write to many strangers, or use up the twelve of one mailbox.

Before you open sign-ups, sign in yourself, and send in someone of your own.

## Backups

Every day, with the town running:

```
0 4 * * *  docker exec metaville node --import tsx packages/server/scripts/backup.ts --to /data/backups
```

This copies the world, with everyone's accounts, and what was spent. Each copy is opened and checked before it counts, and
copies older than 14 days are then removed. **Send them on to another machine**, because a lost disk takes these with it:
`docker cp metaville:/data/backups .` brings them out. Copies you make elsewhere are yours to remove after 14 days. They
hold email addresses and private wishes, and people have been told that what they delete is gone from them by then.

Going back in time on the owner's page and `npm run recover` each leave a `world.db.….backup` beside the world. Those hold no
accounts, and stay until you delete them.

## If something went wrong

**The world took a bad turn.** Use "go back in time" on the owner's page. It takes only the world back. Accounts, keys,
gifts and suspensions stay as they are. Never put back a backup for this: people who left or deleted their account would
be back, and gifts could be given twice.

**The town stops again and again.** `docker stop metaville`, then the same `docker run` with
`node --import tsx packages/server/src/recover.ts` at the end, and without `-d`, `--name` and `--restart`. That goes back to before the
last new law. Then `docker start metaville`.

**The world's file is lost or damaged.** Only then:

1. `docker stop metaville`
2. Move `world.db`, `world.db-wal` and `world.db-shm` out of the volume, if they are there. Keep them.
3. Run the backup script as in the case above, with `--restore /data/backups/world-….db` and the newest copy. It refuses
   if there still is a world.
4. Leave `billing.db` alone if it is still there, because it is newer than the copy. If it is lost, copy
   `billing-….db` to `/data/billing.db`. Too little is then counted as spent today, so look at your DeepSeek account.
5. `docker start metaville`, with the same master key.

Everyone has to sign in again. What happened after the copy is gone, and that includes accounts deleted, people suspended
and gifts given in that time. Look through the reports again, and tell people, so that whoever deleted an account can do
it once more.

## What is kept about people

| | How long |
|---|---|
| Email address, encrypted key, private wishes, limit | Until they delete the account |
| Links to sign in | 15 minutes, for one use |
| Signed in | 30 days |
| Where a gift was asked for from, as a code | One day |
| That someone had their gift, as a code made from their address | 30 days after they delete the account |
| Requests to send someone in | 30 days |
| All of the above, in backups | 14 days more |
| What characters said and did | For good, as part of the town's history |

## A town at home

`METAVILLE_SIGNUPS=open npm run dev` needs none of this. Links appear in the terminal, a master key is made in
`data/master.key`, and the town refuses to start if it could be reached from elsewhere. Keep a copy of that file apart from
your backups too.
