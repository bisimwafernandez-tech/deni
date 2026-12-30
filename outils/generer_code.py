"""Génère un code d'activation (30 jours) pour UN téléphone précis.

Usage :
    python3 generer_code.py ABCD-EFGH 1

- ABCD-EFGH : l'identifiant affiché dans l'application, écran « Abonnement ».
- 1 : le numéro du code pour ce téléphone (1 pour le 1er mois payé, 2 pour le 2e, etc.).
  Chaque numéro ne s'utilise qu'une fois par téléphone.

Le secret est lu dans app/src/main/assets/www/config.js pour rester identique à l'application.
"""
import hashlib
import re
import sys
from pathlib import Path

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # même alphabet que licence.js
CONFIG = Path(__file__).resolve().parent.parent / "app/src/main/assets/www/config.js"


def lire_secret():
    texte = CONFIG.read_text(encoding="utf-8")
    trouve = re.search(r"SECRET_LICENCE:\s*'([^']+)'", texte)
    if not trouve:
        raise SystemExit("Secret introuvable dans config.js")
    secret = trouve.group(1)
    if secret.startswith("REMPLACE-MOI"):
        raise SystemExit("Change d'abord SECRET_LICENCE dans config.js (il est encore par défaut).")
    return secret


def generer_code(secret, id_appareil, numero):
    empreinte = hashlib.sha256(f"{secret}|{id_appareil}|{numero}".encode("utf-8")).digest()
    code = "".join(ALPHABET[octet % len(ALPHABET)] for octet in empreinte[:10])
    return f"{code[:5]}-{code[5:]}"


def principal():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    id_appareil = sys.argv[1].strip().upper()
    if not re.fullmatch(r"[A-Z2-9]{4}-[A-Z2-9]{4}", id_appareil):
        raise SystemExit("Identifiant invalide : il ressemble à ABCD-EFGH.")
    if not sys.argv[2].isdigit() or not 1 <= int(sys.argv[2]) <= 120:
        raise SystemExit("Le numéro doit être un entier entre 1 et 120.")
    print(generer_code(lire_secret(), id_appareil, int(sys.argv[2])))


if __name__ == "__main__":
    principal()
