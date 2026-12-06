"""One-time local interactive helper to generate a Telethon StringSession.

Run locally on your PC (NEVER commit the printed string):
    python scripts/telegram_session.py

Then copy the printed session string into GitHub Actions Secrets:
    Settings -> Secrets and variables -> Actions -> TELEGRAM_SESSION
alongside TELEGRAM_API_ID and TELEGRAM_API_HASH (from https://my.telegram.org).
"""
from __future__ import annotations

import getpass


def main() -> None:
    try:
        from telethon.sync import TelegramClient
        from telethon.sessions import StringSession
    except ImportError as exc:
        raise SystemExit("Install telethon first: pip install telethon") from exc

    api_id_raw = input("Enter TELEGRAM_API_ID (integer from my.telegram.org): ").strip()
    api_hash = getpass.getpass("Enter TELEGRAM_API_HASH (hidden): ").strip()

    if not api_id_raw.isdigit() or not api_hash:
        raise SystemExit("Invalid API ID or API hash.")

    with TelegramClient(StringSession(), int(api_id_raw), api_hash) as client:
        session_str = client.session.save()
        print("\n=== Copy TELEGRAM_SESSION below into GitHub Actions Secrets ===")
        print(session_str)
        print("==============================================================\n")


if __name__ == "__main__":
    main()
