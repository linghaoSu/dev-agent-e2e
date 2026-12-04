"""Read public OCI manifests and the fixed Dev Agent release image contract."""

import hashlib
import json
import os
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

GHCR = "https://ghcr.io"
PROJECT = "https://github.com/linghaoSu/dev-agent"
SHA = r"[0-9a-f]{40}"
DIGEST = r"sha256:[0-9a-f]{64}"
TAG = r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}"
MAX_BYTES = 1_048_576
MANIFEST_ACCEPT = ", ".join((
    "application/vnd.oci.image.index.v1+json",
    "application/vnd.oci.image.manifest.v1+json",
    "application/vnd.docker.distribution.manifest.list.v2+json",
    "application/vnd.docker.distribution.manifest.v2+json",
))
ROLES = ("server", "web", "runner", "postgres")


def read_bounded(response):
    data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("Registry metadata exceeds one MiB")
    return data


def read_manifest(repository, reference):
    url = f"{GHCR}/v2/{repository}/manifests/{reference}"
    headers = {"Accept": MANIFEST_ACCEPT}
    try:
        response = urlopen(Request(url, headers=headers), timeout=15)
    except HTTPError as error:
        challenge = error.headers.get("WWW-Authenticate", "")
        if error.code != 401 or 'realm="https://ghcr.io/token"' not in challenge:
            raise
        token_url = f"{GHCR}/token?service=ghcr.io&scope=repository:{repository}:pull"
        with urlopen(token_url, timeout=15) as issuer:
            token = json.loads(read_bounded(issuer))["token"]
        headers["Authorization"] = f"Bearer {token}"
        response = urlopen(Request(url, headers=headers), timeout=15)
    with response:
        body = read_bounded(response)
        digest = "sha256:" + hashlib.sha256(body).hexdigest()
        if response.headers.get("Docker-Content-Digest") != digest:
            raise ValueError(f"Manifest header and content digest differ for {repository}")
        return digest


def verify_release():
    tag = os.environ["RELEASE_TAG"]
    sha = os.environ["SOURCE_SHA"]
    if not re.fullmatch(TAG, tag) or not re.fullmatch(SHA, sha):
        raise ValueError("Provide a release tag and its full lowercase source SHA")
    with urlopen(f"{PROJECT}/releases/download/{tag}/deployment-manifest.json", timeout=20) as asset:
        record = json.loads(read_bounded(asset))
    if (record.get("version"), record.get("repository"), record.get("tag"), record.get("commit")) != (
        1, "linghaoSu/dev-agent", tag, sha
    ) or not isinstance(record.get("images"), dict):
        raise ValueError("Release manifest does not match the requested project, tag and source")
    values = {"source_sha": sha}
    for role in ROLES:
        repository = f"linghaosu/dev-agent-{role}"
        image = record["images"].get(role, "")
        pattern = rf"ghcr\.io/{repository}@({DIGEST})"
        match = re.fullmatch(pattern, image) if isinstance(image, str) else None
        if not match or read_manifest(repository, match[1]) != match[1]:
            raise ValueError(f"Invalid {role} image reference or manifest")
        values[f"{role}_image"] = image
        print(f"{role}: {image}")
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="ascii") as output:
        for key, value in sorted(values.items()):
            print(f"{key}={value}", file=output)


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["probe"]:
            repository = "aquasecurity/trivy-db"
            print(f"ghcr.io/{repository}:2 -> {read_manifest(repository, '2')}")
        elif sys.argv[1:] == ["release"]:
            verify_release()
        else:
            raise ValueError("Use probe or release")
    except (KeyError, ValueError, URLError) as error:
        sys.exit(str(error))
