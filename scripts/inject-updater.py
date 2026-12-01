"""Writes the OTA trust into an nsh.json copy: feed URL, manifest public key, package root (never the secrets)."""
import json
import os
import sys

path, url, update_pub, root, allow_http = sys.argv[1:]
# The root is a .pub file (your own root) or the key itself (a root a hosting service gives).
root = open(root).read().strip() if os.path.isfile(root) else root.strip()
app = json.load(open(path))
updater = {
    "url": url,
    "publicKey": open(update_pub).read().strip(),
    "packages": {"roots": [root]},
}
if allow_http == "1":
    updater["allowHttp"] = True  # a plain-HTTP feed on a private network, for tests only
app["updater"] = updater
json.dump(app, open(path, "w"), ensure_ascii=False, indent=2)
