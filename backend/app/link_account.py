"""Point an existing profile at your sign-in email, so you can sign in as it.

Profiles are linked to Firebase accounts by email. The sample data's users
have made-up emails, so to sign in as the sample student (user 1) and see
their applications, give them the email of your Firebase account:

    uv run python -m app.link_account you@gmail.com            # user 1
    uv run python -m app.link_account you@gmail.com --user 7

Run it again after `app.seed --reset`, which recreates user 1.
"""

import argparse
import sys

from app.db import engine, fetch_one


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.link_account", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("email", help="the email you sign in with")
    parser.add_argument("--user", type=int, default=1, help="user_id to link (default: 1, the sample student)")
    args = parser.parse_args(argv)
    email = args.email.strip().lower()

    with engine.begin() as conn:
        user = fetch_one(conn, "SELECT user_id, first_name, last_name, email FROM `User` WHERE user_id = :id",
                         id=args.user)
        if not user:
            print(f"No user with id {args.user}.", file=sys.stderr)
            return 1
        other = fetch_one(conn, "SELECT user_id FROM `User` WHERE email = :e AND user_id <> :id",
                          e=email, id=args.user)
        if other:
            print(f"{email} already belongs to user {other['user_id']}. Delete or relink that profile first.",
                  file=sys.stderr)
            return 1
        conn.exec_driver_sql("UPDATE `User` SET email = %s WHERE user_id = %s", (email, args.user))
    print(f"User {args.user} ({user['first_name']} {user['last_name']}) now signs in as {email} "
          f"(was {user['email']}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
